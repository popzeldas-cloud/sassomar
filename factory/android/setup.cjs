'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { toolchainPaths, toolchainReady } = require('./build-apk.cjs');

const ROOT = path.join(__dirname, '..', '..');
const DL = [
  { name: 'JDK 17 (Temurin)', url: 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse', zip: 'jdk17.zip', dir: 'jdk' },
  { name: 'Android build-tools 34', url: 'https://dl.google.com/android/repository/build-tools_r34-windows.zip', zip: 'build-tools.zip', dir: 'build-tools' },
  { name: 'Android platform 35', url: 'https://dl.google.com/android/repository/platform-35_r02.zip', zip: 'platform-35.zip', dir: 'platform' }
];

function download(url, dest) {
  const res = spawnSync('curl.exe', ['-L', '-sS', '--fail', '-o', dest, url], { encoding: 'utf8', windowsHide: true });
  if (res.status !== 0) {
    const res2 = spawnSync('curl', ['-L', '-sS', '--fail', '-o', dest, url], { encoding: 'utf8', windowsHide: true });
    if (res2.status !== 0) throw new Error('Telechargement impossible : ' + url + ' (' + ((res2.stderr || res.stderr || '').trim()) + ')');
  }
}

async function main() {
  const t = toolchainPaths();
  if (toolchainReady(t)) {
    console.log('Chaine Android deja prete : ' + t.base);
    return;
  }
  const extract = require(path.join(ROOT, 'node_modules', 'extract-zip'));
  fs.mkdirSync(t.base, { recursive: true });
  const dlDir = path.join(t.base, '.dl');
  fs.mkdirSync(dlDir, { recursive: true });
  for (const item of DL) {
    const zip = path.join(dlDir, item.zip);
    console.log('== Telechargement ' + item.name + '...');
    download(item.url, zip);
    const tmp = path.join(dlDir, 'x-' + item.dir);
    fs.rmSync(tmp, { recursive: true, force: true });
    await extract(zip, { dir: tmp });
    const entries = fs.readdirSync(tmp);
    const inner = entries.length === 1 && fs.statSync(path.join(tmp, entries[0])).isDirectory() ? path.join(tmp, entries[0]) : tmp;
    const target = path.join(t.base, item.dir);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(inner, target);
    fs.rmSync(zip, { force: true });
  }
  fs.rmSync(dlDir, { recursive: true, force: true });
  if (!toolchainReady(toolchainPaths())) throw new Error('Installation incomplete : verifiez ' + t.base);
  console.log('Chaine Android prete : ' + t.base);
}

main().catch((e) => {
  console.error('ECHEC : ' + e.message);
  process.exit(1);
});
