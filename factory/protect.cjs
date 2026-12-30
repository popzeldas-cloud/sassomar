'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { minify: minifyJs } = require('terser');
const JavaScriptObfuscator = require('javascript-obfuscator');
const CleanCSS = require('clean-css');
const { minify: minifyHtml } = require('html-minifier-terser');

const OBFUSCATOR_PRESET = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.4,
  deadCodeInjection: false,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.6,
  rotateStringArray: true,
  selfDefending: false,
  transformObjectKeys: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  unicodeEscapeSequence: false,
  target: 'browser'
};

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else out.push({ full, rel: path.relative(base, full) });
  }
  return out;
}

function isModule(code) {
  return /^\s*(import|export)\s/m.test(code) || /\bexport\s+(default|const|let|var|function|class|async)\b/.test(code);
}

async function protectJs(code, obfuscate = true) {
  const module = isModule(code);
  const min = await minifyJs(code, { module, compress: true, mangle: true, format: { comments: false } });
  if (min.error) throw min.error;
  // Les modules ES sont minifies mais pas obfusques : l'obfuscateur casse les import/export.
  if (!obfuscate || module) return min.code;
  const obf = JavaScriptObfuscator.obfuscate(min.code, OBFUSCATOR_PRESET);
  return obf.getObfuscatedCode();
}

function protectCss(code) {
  const res = new CleanCSS({ level: 2 }).minify(code);
  if (res.errors && res.errors.length) throw new Error(res.errors.join(' '));
  return res.styles;
}

async function protectHtml(code, obfuscate = true) {
  // Obfuscite les scripts inline (sans src) avant la minification HTML.
  const withScripts = await replaceAsync(code, /<script\b([^>]*)>([\s\S]*?)<\/script>/gi, async (m, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs) || !body.trim()) return m;
    const obf = await protectJs(body, obfuscate);
    return `<script${attrs}>${obf}</script>`;
  });
  return minifyHtml(withScripts, {
    collapseWhitespace: true,
    conservativeCollapse: true,
    removeComments: true,
    minifyCSS: true,
    minifyJS: false,
    keepClosingSlash: true
  });
}

async function replaceAsync(str, regex, fn) {
  const matches = [...str.matchAll(regex)];
  let out = '';
  let last = 0;
  for (const m of matches) {
    out += str.slice(last, m.index);
    out += await fn(m[0], m[1], m[2]);
    last = m.index + m[0].length;
  }
  return out + str.slice(last);
}

function scanExternal(text, rel, warnings) {
  const re = /(https?:\/\/[^\s"'<>)]+)|(?:src|href)\s*=\s*["']\/\/[^\s"'<>)]+/gi;
  let m;
  while ((m = re.exec(text))) {
    const url = m[0];
    if (/w3\.org|schema\.org|example\.|localhost|127\.0\.0\.1/.test(url)) continue;
    warnings.push(rel + ' : reference externe ' + url.slice(0, 80));
  }
}

async function protectPayload({ inputDir, outDir, manifest, obfuscate = true }) {
  if (!fs.existsSync(inputDir)) throw new Error('Dossier source introuvable : ' + inputDir);
  const files = walk(inputDir);
  if (!files.length) throw new Error('Dossier source vide : ' + inputDir);
  fs.mkdirSync(outDir, { recursive: true });
  const warnings = [];
  const stats = { js: 0, css: 0, html: 0, copied: 0, bytesIn: 0, bytesOut: 0 };

  for (const { full, rel } of files) {
    const ext = path.extname(rel).toLowerCase();
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const raw = fs.readFileSync(full);
    stats.bytesIn += raw.length;
    let output;
    const relNorm = rel.split(path.sep).join('/');
    const isVendor = relNorm.startsWith('vendor/') || relNorm.endsWith('.min.js');
    if (isVendor) {
      // Librairies deja minifiees / vendorees : copiees telles quelles (pas de re-obfuscation).
      output = raw;
      stats.copied += 1;
    } else if (['.js', '.mjs', '.cjs'].includes(ext)) {
      const text = raw.toString('utf8');
      scanExternal(text, rel, warnings);
      output = await protectJs(text, obfuscate);
      stats.js += 1;
    } else if (ext === '.css') {
      const text = raw.toString('utf8');
      scanExternal(text, rel, warnings);
      output = protectCss(text);
      stats.css += 1;
    } else if (['.html', '.htm'].includes(ext)) {
      const text = raw.toString('utf8');
      scanExternal(text, rel, warnings);
      output = await protectHtml(text, obfuscate);
      stats.html += 1;
    } else {
      output = raw;
      stats.copied += 1;
    }
    const buf = Buffer.isBuffer(output) ? output : Buffer.from(output, 'utf8');
    fs.writeFileSync(dest, buf);
    stats.bytesOut += buf.length;
  }

  const entry = manifest.entry || 'index.html';
  if (!fs.existsSync(path.join(outDir, entry))) {
    throw new Error("Point d'entree absent du dossier source : " + entry);
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return { files: files.length, warnings, stats };
}

module.exports = { protectPayload, protectJs, OBFUSCATOR_PRESET };
