'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { BrowserWindow } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function poll(win, expr, tries = 24) {
  let last = null;
  for (let i = 0; i < tries; i += 1) {
    await sleep(500);
    try { last = await win.webContents.executeJavaScript(expr); } catch { last = null; }
    if (last && last.ready) return last;
  }
  return last || {};
}

async function runSelfTest({ licensing, manifest, payloadDir }) {
  let pass = 0;
  let fail = 0;
  const ok = (name, cond) => {
    if (cond) pass += 1; else fail += 1;
    console.log((cond ? '  OK   ' : '  FAIL ') + name);
  };
  console.log('== AUTO-TEST COQUILLE ==');

  const factors = await licensing.machine();
  ok('identite machine lisible', Boolean(factors && factors.code));
  console.log('  machine : ' + (factors ? factors.code : '?'));

  let key = null;
  try {
    const ledger = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'vendor', 'licences.json'), 'utf8'));
    const row = ledger.licences.find((l) => (l.bindings || []).some((b) => String(b.machine).toUpperCase() === factors.code));
    key = row && row.history && row.history[0] && row.history[0].key;
  } catch { /* pas de ledger */ }
  ok('cle de demo disponible pour cette machine', Boolean(key));

  const gate = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'index.js'), contextIsolation: true, sandbox: true }
  });
  gate.webContents.on('did-fail-load', (_e, code, desc) => console.log('  [gate] load fail ' + code + ' ' + desc));
  await gate.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  const gateInfo = await poll(gate, `({
    ready: Boolean(document.querySelector('#btn-activate')),
    code: (document.querySelector('#mcode') || {}).textContent || '',
    boot: (document.querySelector('#boot') || {}).textContent || '',
    hasSass: typeof window.sass !== 'undefined',
    kicker: (document.querySelector('#gate-kicker') || {}).textContent || ''
  })`);
  console.log('  [gate] etat: ' + JSON.stringify(gateInfo));
  ok('ecran de licence affiche', Boolean(gateInfo.ready));
  ok('code machine affiche dans le gate', gateInfo.code === factors.code);
  gate.destroy();

  const act = await licensing.activate(key);
  ok('activation reussie', act.ok);
  const st = await licensing.status();
  ok('licence valide apres activation', st.valid);

  const appWin = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true } });
  await appWin.loadFile(path.join(payloadDir, manifest.entry || 'index.html'));
  const probe = await poll(appWin, `(() => {
    let ls = false;
    try { localStorage.setItem('__probe', '1'); ls = localStorage.getItem('__probe') === '1'; localStorage.removeItem('__probe'); } catch (e) {}
    return {
      ready: Boolean(document.body && document.body.children.length),
      title: document.title,
      bodyLen: (document.body.innerText || '').length,
      interactive: Boolean(document.querySelector('button, input, form, a, [id]')),
      localStorage: ls,
      noNode: typeof require === 'undefined' && typeof process === 'undefined'
    };
  })()`);
  ok('app chargee (titre present)', Boolean(probe.title));
  ok('contenu rendu dans la fenetre', probe.bodyLen > 0);
  ok('elements interactifs presents', Boolean(probe.interactive));
  ok('localStorage fonctionne (hors-ligne)', Boolean(probe.localStorage));
  ok('app sans acces Node (sandbox)', Boolean(probe.noNode));
  appWin.destroy();

  licensing.deactivate();
  ok('desactivation nettoie la licence', !fs.existsSync(licensing.licFile));

  console.log('== RESULTAT : ' + pass + ' OK / ' + fail + ' FAIL ==');
  return fail === 0 ? 0 : 1;
}

module.exports = { runSelfTest };
