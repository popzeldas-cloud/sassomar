'use strict';
const { ipcMain, app } = require('electron');

function registerIpc({ licensing, getState, setState, onEnter, manifest }) {
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (event, input) => {
      try {
        return { ok: true, data: await fn(input) };
      } catch (e) {
        return { ok: false, error: String(e && e.message ? e.message : e) };
      }
    });
  };

  handle('licence:status', () => licensing.status());
  handle('licence:activate', async (key) => {
    const res = await licensing.activate(key);
    if (res.ok) {
      const s = await licensing.status();
      setState(s);
      return { ...res, status: s };
    }
    return res;
  });
  handle('app:info', () => ({
    version: app.getVersion(),
    releaseName: licensing.mode,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
    product: manifest.name || 'Application',
    mark: manifest.mark || 'A'
  }));
  handle('app:enter', () => onEnter());
}

module.exports = { registerIpc };
