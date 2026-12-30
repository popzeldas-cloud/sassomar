'use strict';
const { ipcMain, dialog, shell, app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { makeFactory } = require('./factory');
const { makeKeygen } = require('./keygen');

function registerIpc({ licensing, store, getState, setState }) {
  const factory = makeFactory({ store });
  const keygen = makeKeygen();
  const requireLicence = () => {
    const s = getState();
    if (!s.valid) {
      throw new Error(s.errors[0] || 'Licence invalide : l\'application est verrouillee.');
    }
    return s;
  };

  const handle = (channel, fn, guarded = true) => {
    ipcMain.handle(channel, async (event, input) => {
      try {
        if (guarded) requireLicence();
        return { ok: true, data: await fn(input) };
      } catch (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      }
    });
  };

  handle('licence:status', () => licensing.status(), false);
  handle('licence:activate', async (key) => {
    const res = await licensing.activate(key);
    if (res.ok) {
      const s = await licensing.status();
      setState(s);
      store.logAccess({ result: 'activation', reason: s.licence ? s.licence.lid : '' });
      return { ...res, status: s };
    }
    return res;
  }, false);
  handle('licence:deactivate', () => {
    const res = licensing.deactivate();
    setState({ valid: false, activated: false, errors: [], warnings: [] });
    return res;
  }, false);
  handle('licence:refresh', async () => {
    const s = await licensing.status();
    setState(s);
    return s;
  }, false);
  handle('app:info', () => ({
    version: app.getVersion(),
    releaseName: licensing.mode,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR)
  }), false);
  handle('app:openDir', () => {
    shell.openPath(licensing.dir);
    return true;
  }, false);

  handle('store:stats', () => ({ stats: store.stats(), limits: (getState().licence || {}).limits || {} }));
  handle('store:clients', (q) => store.listClients(q));
  handle('store:saveClient', (input) => {
    const state = getState();
    const limit = Number(((state.licence || {}).limits || {}).clients);
    if (limit > 0 && !input.id && store.clientCount() >= limit) {
      throw new Error('Limite de ' + limit + ' clients atteinte pour la formule ' + state.licence.plan + '.');
    }
    return store.saveClient(input);
  });
  handle('store:deleteClient', (id) => store.deleteClient(id));
  handle('store:devices', (clientId) => store.listDevices(clientId));
  handle('store:addDevice', (input) => store.addDevice(input));
  handle('store:updateDevice', (input) => store.updateDevice(input));
  handle('store:deviceStatus', (input) => store.setDeviceStatus(input.id, input.status, input.clientId, input.code));
  handle('store:deleteDevice', (input) => store.deleteDevice(input.id, input.clientId, input.code));
  handle('store:logs', (limit) => store.logs(limit));
  handle('store:setting', (key) => store.getSetting(key));
  handle('store:setSetting', ({ key, value }) => store.setSetting(key, value));
  handle('store:export', async ({ kind }) => {
    const name = kind === 'clients' ? 'sassomar-clients.csv' : 'sassomar-appareils.csv';
    const win = require('electron').BrowserWindow.getFocusedWindow();
    const res = await dialog.showSaveDialog(win, {
      title: 'Exporter',
      defaultPath: path.join(app.getPath('documents'), name),
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, store.csv(kind), 'utf8');
    return { saved: true, file: res.filePath };
  });

  /* ---------- Usine : compiler un SaaS en .exe ---------- */
  handle('factory:status', () => factory.status(), false);
  handle('factory:pickInput', () => factory.pickInput());
  handle('factory:pickRoot', () => factory.pickRoot());
  handle('factory:openDist', (dir) => factory.openDist(dir));
  handle('factory:cancel', () => factory.cancel());
  ipcMain.handle('factory:build', async (event, input) => {
    try {
      requireLicence();
      return { ok: true, data: factory.build(input || {}, event.sender) };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  /* ---------- Emission : generer les cles client ---------- */
  handle('keygen:status', () => keygen.status(), false);
  handle('keygen:list', () => keygen.list());
  handle('keygen:create', (opts) => keygen.create(opts));
  handle('keygen:bind', (input) => keygen.bind(input));
  handle('keygen:revoke', (lid) => keygen.revoke(lid));
  handle('keygen:delete', (lid) => keygen.remove(lid));
  handle('keygen:saveKey', (input) => keygen.saveKey(input));
}

module.exports = { registerIpc };
