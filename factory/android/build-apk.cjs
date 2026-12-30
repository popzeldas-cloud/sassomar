'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const ANDROID_SRC = __dirname;
const VENDOR = process.env.SASSOMAR_VENDOR_DIR || path.join(ROOT, 'vendor');

function toolchainRoot() {
  return process.env.SASSOMAR_ANDROID_HOME || path.join(ROOT, 'tools', 'android');
}

function toolchainPaths() {
  const base = toolchainRoot();
  return {
    base,
    java: path.join(base, 'jdk', 'bin', 'java.exe'),
    javac: path.join(base, 'jdk', 'bin', 'javac.exe'),
    keytool: path.join(base, 'jdk', 'bin', 'keytool.exe'),
    aapt2: path.join(base, 'build-tools', 'aapt2.exe'),
    d8: path.join(base, 'build-tools', 'd8.bat'),
    zipalign: path.join(base, 'build-tools', 'zipalign.exe'),
    apksigner: path.join(base, 'build-tools', 'apksigner.bat'),
    androidJar: path.join(base, 'platform', 'android.jar')
  };
}

function toolchainReady(t) {
  return ['java', 'javac', 'keytool', 'aapt2', 'd8', 'zipalign', 'apksigner', 'androidJar']
    .every((k) => fs.existsSync(t[k]));
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function cmdQuote(s) {
  const str = String(s);
  return /[\s"&|<>^()]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
}

function run(cmd, args, opts) {
  const jdkBin = path.join(toolchainRoot(), 'jdk', 'bin');
  const env = Object.assign({}, process.env);
  env.JAVA_HOME = path.join(toolchainRoot(), 'jdk');
  const basePath = process.env.Path || process.env.PATH || '';
  env.Path = jdkBin + ';' + basePath;
  let res;
  if (/\.(bat|cmd)$/i.test(cmd)) {
    const line = [cmd, ...args].map(cmdQuote).join(' ');
    res = spawnSync('cmd.exe', ['/d', '/s', '/c', '"' + line + '"'], { cwd: opts.cwd, env, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24, windowsVerbatimArguments: true });
  } else {
    res = spawnSync(cmd, args, { cwd: opts.cwd, env, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24 });
  }
  const out = ((res.stdout || '') + (res.stderr || '')).trim();
  if (res.error || res.status !== 0) {
    throw new Error('Echec ' + path.basename(cmd) + ' (code ' + res.status + ') : ' + (out.split('\n').slice(-8).join('\n') || String(res.error || '')));
  }
  return out;
}

function ensureKeystore(t, log) {
  const ks = path.join(VENDOR, 'android-keystore.jks');
  const meta = path.join(VENDOR, 'android-keystore.json');
  if (fs.existsSync(ks) && fs.existsSync(meta)) {
    return Object.assign({ ks }, JSON.parse(fs.readFileSync(meta, 'utf8')));
  }
  log('  Cles de signature Android : generation (une seule fois)...');
  fs.mkdirSync(VENDOR, { recursive: true });
  const password = crypto.randomBytes(18).toString('hex');
  const alias = 'sassomar';
  run(t.keytool, [
    '-genkeypair', '-keystore', ks, '-alias', alias, '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '10000', '-storepass', password, '-keypass', password,
    '-dname', 'CN=SassOmar, O=SassOmar, C=DZ'
  ], { cwd: VENDOR });
  fs.writeFileSync(meta, JSON.stringify({ alias, storePassword: password, createdAt: Date.now() }, null, 2));
  return { ks, alias, storePassword: password };
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP invalide.');
  const total = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < total; n += 1) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('Repertoire central ZIP invalide.');
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const lho = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    const lNameLen = buf.readUInt16LE(lho + 26);
    const lExtraLen = buf.readUInt16LE(lho + 28);
    const dataStart = lho + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(comp) : zlib.inflateRawSync(comp);
    entries.push({ name: name.replace(/\\/g, '/'), data });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function writeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const crc = zlib.crc32(e.data) >>> 0;
    const store = e.name === 'resources.arsc';
    const comp = store ? e.data : zlib.deflateRawSync(e.data, { level: 9 });
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(store ? 0 : 8, 8); lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(store ? 0 : 8, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    chunks.push(lh, name, comp);
    central.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cd, end]);
}

function normalizeApk(apk, dexFile) {
  const entries = readZip(fs.readFileSync(apk)).filter((e) => e.name !== 'classes.dex');
  if (dexFile) entries.push({ name: 'classes.dex', data: fs.readFileSync(dexFile) });
  fs.writeFileSync(apk, writeZip(entries));
}

function listClasses(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listClasses(full));
    else if (entry.name.endsWith('.class')) out.push(full);
  }
  return out;
}

async function buildApk({ name, slug, version, payloadDir, distDir, log }) {
  const say = log || ((m) => console.log(m));
  const t = toolchainPaths();
  if (!toolchainReady(t)) {
    throw new Error("Chaine Android introuvable dans " + t.base + ". Lancez : npm run android:setup");
  }

  const pkg = 'com.sassomar.' + (String(slug).replace(/[^a-z0-9]/g, '') || 'app').replace(/^([0-9])/, 'a$1');
  const work = path.join(__dirname, '..', '.build', 'android-' + slug);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  say('        [apk] preparation du projet ' + pkg + '...');
  const javaDir = path.join(work, 'src', ...pkg.split('.'));
  fs.mkdirSync(javaDir, { recursive: true });
  const javaSrc = fs.readFileSync(path.join(ANDROID_SRC, 'MainActivity.java'), 'utf8')
    .replace(/^package com\.sassomar\.app;/m, 'package ' + pkg + ';');
  const javaFile = path.join(javaDir, 'MainActivity.java');
  fs.writeFileSync(javaFile, javaSrc);

  fs.mkdirSync(path.join(work, 'assets'), { recursive: true });
  copyDir(payloadDir, path.join(work, 'assets', 'www'));

  const gateDir = path.join(work, 'assets', 'gate');
  fs.mkdirSync(gateDir, { recursive: true });
  for (const f of ['gate.html', 'gate.css', 'gate.js']) {
    fs.copyFileSync(path.join(ANDROID_SRC, 'gate', f), path.join(gateDir, f));
  }
  fs.copyFileSync(path.join(ANDROID_SRC, 'nacl-fast.min.js'), path.join(gateDir, 'nacl.js'));
  const pubFile = path.join(ROOT, 'shell', 'src', 'shared', 'vendor-public.json');
  const pub = JSON.parse(fs.readFileSync(pubFile, 'utf8'));
  fs.writeFileSync(path.join(gateDir, 'pub.js'),
    'window.__SASS_PUB=' + JSON.stringify({ kid: pub.kid, publicKeyPem: pub.publicKeyPem }) + ';\n');

  const resDir = path.join(work, 'res');
  copyDir(path.join(ANDROID_SRC, 'res'), resDir);
  fs.mkdirSync(path.join(resDir, 'values'), { recursive: true });
  fs.writeFileSync(path.join(resDir, 'values', 'strings.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="app_name">' + escapeXml(name) + '</string></resources>\n');

  fs.writeFileSync(path.join(work, 'AndroidManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${pkg}">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
  <application
      android:label="@string/app_name"
      android:icon="@mipmap/ic_launcher"
      android:allowBackup="false"
      android:usesCleartextTraffic="false"
      android:supportsRtl="true"
      android:theme="@android:style/Theme.Material.Light.NoActionBar">
    <activity
        android:name=".MainActivity"
        android:exported="true"
        android:configChanges="orientation|screenSize|keyboardHidden|screenLayout|smallestScreenSize|uiMode"
        android:windowSoftInputMode="adjustResize">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>
`);

  const ks = ensureKeystore(t, say);
  const versionCode = 1;

  say('        [apk] compilation des ressources (aapt2)...');
  run(t.aapt2, ['compile', '--dir', 'res', '-o', 'compiled.zip'], { cwd: work });
  run(t.aapt2, [
    'link', '-o', 'app-unsigned.apk', '-I', t.androidJar,
    '--manifest', 'AndroidManifest.xml', '-A', 'assets', 'compiled.zip',
    '--min-sdk-version', '24', '--target-sdk-version', '34',
    '--version-code', String(versionCode), '--version-name', String(version),
    '--auto-add-overlay'
  ], { cwd: work });

  say('        [apk] compilation Java (javac)...');
  fs.mkdirSync(path.join(work, 'classes'), { recursive: true });
  run(t.javac, [
    '-encoding', 'UTF-8', '-source', '8', '-target', '8', '-Xlint:-options',
    '-classpath', t.androidJar, '-d', 'classes', javaFile
  ], { cwd: work });

  say('        [apk] conversion en bytecode Android (d8)...');
  fs.mkdirSync(path.join(work, 'dexout'), { recursive: true });
  run(t.d8, ['--lib', t.androidJar, '--min-api', '24', '--output', 'dexout', ...listClasses(path.join(work, 'classes'))], { cwd: work });
  const dexFile = path.join(work, 'dexout', 'classes.dex');
  if (!fs.existsSync(dexFile)) throw new Error('d8 n\'a pas produit classes.dex.');

  normalizeApk(path.join(work, 'app-unsigned.apk'), dexFile);

  say('        [apk] alignement + signature...');
  run(t.zipalign, ['-f', '4', 'app-unsigned.apk', 'app-aligned.apk'], { cwd: work });
  const finalName = name + '-' + version + '.apk';
  const outFile = path.join(distDir, finalName);
  fs.mkdirSync(distDir, { recursive: true });
  run(t.apksigner, [
    'sign', '--ks', ks.ks, '--ks-key-alias', ks.alias,
    '--ks-pass', 'pass:' + ks.storePassword, '--key-pass', 'pass:' + ks.storePassword,
    '--out', outFile, path.join(work, 'app-aligned.apk')
  ], { cwd: work });
  run(t.apksigner, ['verify', '--min-sdk-version', '24', outFile], { cwd: work });
  return outFile;
}

module.exports = { buildApk, toolchainPaths, toolchainReady };
