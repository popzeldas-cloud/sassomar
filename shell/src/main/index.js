'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow, session, Menu, shell } = require('electron');

const RECHECK_MS = 6 * 60 * 60 * 1000;
const SELFTEST = process.argv.includes('--selftest');
const SELFTEST_ROOT = SELFTEST ? path.join(os.tmpdir(), 'sassomar-shell-selftest-' + process.pid) : null;

// L'auto-test utilise une licence jetable : la licence reelle de la coquille reste intacte.
if (SELFTEST) {
  fs.rmSync(SELFTEST_ROOT, { recursive: true, force: true });
  fs.mkdirSync(SELFTEST_ROOT, { recursive: true });
  process.env.SASSOMAR_LICENCE_DIR = path.join(SELFTEST_ROOT, 'licence');
}

const { LicenseManager } = require('./license-manager');
const { registerIpc } = require('./ipc');

function payloadDir() {
  // Le payload vit a cote du code (shell/payload en dev, app.asar/payload une fois emballe).
  // L'usine y depose l'app du client protegee avant l'empaquetage.
  const override = process.argv.find((a) => a.startsWith('--payload='));
  if (override && !app.isPackaged) return path.resolve(override.slice('--payload='.length));
  return path.join(__dirname, '..', '..', 'payload');
}

function readManifest(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  } catch {
    return { name: 'Application', mark: 'A', dataDir: 'SassOmarShell', entry: 'index.html', version: '1.0.0' };
  }
}

const PAYLOAD_DIR = payloadDir();
const MANIFEST = readManifest(PAYLOAD_DIR);
const APP_NAME = MANIFEST.name || 'Application';

if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const cache = path.join(process.env.PORTABLE_EXECUTABLE_DIR, (MANIFEST.dataDir || 'SassOmarShell') + '-Data', '.cache');
  fs.mkdirSync(cache, { recursive: true });
  app.setPath('userData', cache);
}
app.setName(APP_NAME);

const gotLock = app.requestSingleInstanceLock({ ts: Date.now() });
if (!gotLock) {
  app.quit();
} else {
  let gateWin = null;
  let appWin = null;
  let licensing = null;
  let state = { valid: false, activated: false, errors: [], warnings: [] };

  const createGateWindow = () => {
    gateWin = new BrowserWindow({
      width: 720,
      height: 800,
      minWidth: 560,
      minHeight: 620,
      title: APP_NAME + ' — Activation',
      backgroundColor: '#14201a',
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    });
    gateWin.once('ready-to-show', () => gateWin.show());
    gateWin.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    gateWin.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith('file:')) e.preventDefault();
    });
    gateWin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    gateWin.on('closed', () => { gateWin = null; });
  };

  const licenceSummary = () => {
    const l = state.licence || {};
    const machines = (l.bindings || [])
      .filter((b) => b.machine !== '*')
      .map((b) => ({ code: b.machine, label: b.label || '' }));
    const trial = (l.bindings || []).some((b) => b.machine === '*');
    const slots = Number(l.slots) || 0;
    const used = machines.length;
    return {
      valid: Boolean(state.valid),
      lid: l.lid || '',
      plan: l.plan || '',
      customer: (l.customer && l.customer.name) || '',
      expires: l.expires || '',
      daysLeft: state.daysLeft === undefined ? null : state.daysLeft,
      slots,
      used,
      remaining: Math.max(0, slots - used),
      trial,
      machines
    };
  };

  const pushLicenceToApp = () => {
    if (!appWin || appWin.isDestroyed()) return;
    const js = 'window.__sassLicence=' + JSON.stringify(licenceSummary())
      + ';try{window.dispatchEvent(new Event("sass:licence"));}catch(e){}';
    appWin.webContents.executeJavaScript(js).catch(() => {});
  };

  const openAppWindow = () => {
    if (!state.valid) return;
    if (appWin && !appWin.isDestroyed()) { appWin.focus(); return; }
    appWin = new BrowserWindow({
      width: 1280,
      height: 860,
      minWidth: 900,
      minHeight: 600,
      title: APP_NAME,
      backgroundColor: '#ffffff',
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false
      }
    });
    appWin.once('ready-to-show', () => appWin.show());
    appWin.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    appWin.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith('file:')) e.preventDefault();
    });
    appWin.webContents.on('did-finish-load', () => pushLicenceToApp());
    const entry = path.join(PAYLOAD_DIR, MANIFEST.entry || 'index.html');
    appWin.loadFile(entry);
    appWin.on('closed', () => {
      appWin = null;
      if (state.valid) app.quit();
    });
  };

  const enterApp = async () => {
    state = await licensing.status();
    if (!state.valid) return { ok: false, error: (state.errors || [])[0] || 'Licence invalide.' };
    openAppWindow();
    if (gateWin && !gateWin.isDestroyed()) gateWin.close();
    return { ok: true };
  };

  const scheduleCheck = async () => {
    if (!licensing || !licensing.payload) return;
    state.nextCheck = Date.now() + 10 * 60 * 1000;
    try {
      state = await licensing.status();
      if (!state.valid) {
        if (appWin && !appWin.isDestroyed()) appWin.close();
        if (!gateWin || gateWin.isDestroyed()) createGateWindow();
        else gateWin.webContents.send('licence:changed', state);
      } else {
        if (gateWin && !gateWin.isDestroyed()) gateWin.webContents.send('licence:changed', state);
        pushLicenceToApp();
      }
    } catch {
      /* erreur de lecture : on garde le dernier etat connu */
    }
  };

  app.on('second-instance', () => {
    const w = appWin || gateWin;
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(false));
    licensing = new LicenseManager(MANIFEST);
    await licensing.load();
    state = await licensing.status();
    registerIpc({
      licensing,
      getState: () => state,
      setState: (s) => { state = s; },
      onEnter: enterApp,
      manifest: MANIFEST
    });

    if (SELFTEST) {
      const { runSelfTest } = require('./selftest');
      let code = 1;
      try {
        code = await runSelfTest({ licensing, manifest: MANIFEST, payloadDir: PAYLOAD_DIR });
      } finally {
        fs.rmSync(SELFTEST_ROOT, { recursive: true, force: true });
      }
      app.exit(code);
      return;
    }

    const activateArg = process.argv.find((a) => a.startsWith('--activate='));
    if (activateArg) {
      const res = await licensing.activate(activateArg.slice('--activate='.length));
      console.log('ACTIVATE ' + (res.ok ? 'OK' : 'ECHEC') + ' : ' + (res.message || ''));
      state = await licensing.status();
      if (!app.isPackaged) {
        app.exit(res.ok ? 0 : 1);
        return;
      }
    }

    if (state.valid) {
      openAppWindow();
    } else {
      createGateWindow();
    }
    setInterval(scheduleCheck, RECHECK_MS).unref();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (state.valid) openAppWindow();
        else createGateWindow();
      }
    });
  });

  app.on('window-all-closed', () => { if (!SELFTEST) app.quit(); });
  app.on('before-quit', () => {
    try { licensing && licensing.writeState(); } catch { /* ignore */ }
  });
}
