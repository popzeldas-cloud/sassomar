'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const VENDOR = process.env.SASSOMAR_VENDOR_DIR || path.join(ROOT, 'vendor');
const KEYS = path.join(VENDOR, 'vendor-keys.json');
const PUB = path.join(ROOT, 'src', 'shared', 'vendor-public.json');
const PUB_SHELL = path.join(ROOT, 'shell', 'src', 'shared', 'vendor-public.json');

function fingerprint(pem) {
  return crypto.createHash('sha256').update(pem).digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join(':');
}

function init(force) {
  if (fs.existsSync(KEYS) && !force) {
    const raw = JSON.parse(fs.readFileSync(KEYS, 'utf8'));
    console.log('Une cle fabricant existe deja :', KEYS);
    console.log('KeyId :', raw.kid, '| Empreinte :', fingerprint(raw.publicKeyPem));
    console.log('Utilisez --force pour en creer une nouvelle (toutes les cles livrees seront invalidees).');
    return;
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const kid = 'SOM-' + crypto.createHash('sha256').update(publicKeyPem).digest('hex').slice(0, 4).toUpperCase();
  fs.mkdirSync(VENDOR, { recursive: true });
  fs.writeFileSync(KEYS, JSON.stringify({ kid, publicKeyPem, privateKeyPem, createdAt: Date.now() }, null, 2));
  const pubBody = JSON.stringify({ kid, publicKeyPem, createdAt: Date.now(), fingerprint: fingerprint(publicKeyPem) }, null, 2);
  fs.writeFileSync(PUB, pubBody);
  fs.writeFileSync(PUB_SHELL, pubBody);
  console.log('Cle fabricant creee :', KEYS);
  console.log('Cle publique integree a l\'application :', PUB);
  console.log('KeyId :', kid, '| Empreinte :', fingerprint(publicKeyPem));
  console.log('IMPORTANT : ne jamais envoyer vendor/vendor-keys.json a un client. Sauvegardez-le ailleurs.');
}

init(process.argv.includes('--force'));
