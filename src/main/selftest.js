'use strict';
const lic = require('../shared/license');
const vendor = require('../shared/vendor');

let pass = 0;
let fail = 0;

function check(name, ok, detail) {
  if (ok) { pass += 1; console.log('  OK   ' + name); }
  else { fail += 1; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
  return ok;
}

async function runSelfTest({ licensing, store }) {
  console.log('== AUTO-TEST SASOMAR ==');
  const factors = await licensing.machine();
  if (!factors) {
    console.log('  FAIL lecture de l identite machine');
    return 1;
  }
  console.log('  machine : ' + factors.code + ' (' + factors.host + ')');
  check('cle publique fabricant chargee', Boolean(licensing.publicKey), String(licensing.publicKey));

  let row;
  let key;
  try {
    row = vendor.create({ name: 'Auto-Test', plan: 'Pro', slots: 2, months: 0, features: 'console,export' });
    const res = vendor.bind(row.lid, factors.code, 'PC de test');
    key = res.key;
    check('emission + signature de cle', typeof key === 'string' && key.startsWith('SASSO1.'));
    check('machine comptee', res.row.bindings.length === 1);
  } catch (e) {
    check('emission de cle (need npm run keys:init ?)', false, e.message);
    return 1;
  }

  const verified = lic.verifyKey(key, licensing.publicKey.pem);
  check('verification signature', verified.ok, verified.message);

  const forged = key.slice(0, key.length - 6) + 'AAAAAA';
  check('cle falsifiee rejetee', !lic.verifyKey(forged, licensing.publicKey.pem).ok);
  const parts = key.split('.');
  const tamperedPayload = JSON.parse(lic.unb64u(parts[1]).toString('utf8'));
  tamperedPayload.slots = 99;
  check('contenu modifie rejete', !lic.verifyKey([parts[0], lic.b64u(Buffer.from(lic.canonical(tamperedPayload))), parts[2]].join('.'), licensing.publicKey.pem).ok);
  check('format invalide rejete', !lic.verifyKey('SASSO1.abc.def', licensing.publicKey.pem).ok);

  const other = { guid: 'DEADBEEF0000', bios: 'OTHERBIOS1', board: 'B', cpu: 'C', disk: 'D', code: 'AAAA-BBBB-CCCC-DDDD' };
  const sealedElsewhere = lic.seal({ lid: 'X' }, other);
  check('scellement d une autre machine illisible', !lic.unseal(sealedElsewhere, factors).ok);
  const sealedHere = lic.seal({ lid: 'X', v: 1 }, factors);
  check('scellement local relisible', Boolean(lic.unseal(sealedHere, factors).ok));

  const act = await licensing.activate(key);
  check('activation sur cette machine', act.ok, act.message);
  licensing.payload = null;
  const status = await licensing.status();
  check('relecture du fichier scelle', status.activated && status.valid, JSON.stringify(status.errors));
  check('identites affichees', status.licence.customer.name === 'Auto-Test' && status.licence.plan === 'Pro');
  check('machine reconnue comme "ici"', (status.licence.bindings || []).some((b) => b.machine === status.machineCode));

  const expired = JSON.parse(JSON.stringify(row));
  expired.expires = Date.now() - 86400000;
  expired.bindings = [{ machine: factors.code, label: 'x', at: Date.now() }];
  const expiredKey = vendor.issue(expired);
  const actExpired = await licensing.activate(expiredKey);
  check('cle expiree refusee', !actExpired.ok, actExpired.message);

  try {
    vendor.bind(row.lid, 'ZZZZ-ZZZZ-ZZZZ-ZZZZ', 'autre');
    vendor.bind(row.lid, 'YYYY-YYYY-YYYY-YYYY', 'encore');
    check('quota de machines applique', false, 'troisieme machine acceptee');
  } catch (e) {
    check('quota de machines applique', /deja utilise/.test(e.message), e.message);
  }

  const before = store.clientCount();
  const devicesBefore = store.stats().devices;
  const client = store.saveClient({ name: 'Client test', phone: '+213600000000', city: 'Aflou', plan: 'Pro' });
  const dev = store.addDevice({ clientId: client.id, code: 'ABCD-EFGH-IJKL-MNOP', label: 'POSTE 1' });
  const dev2 = store.addDevice({ clientId: client.id, code: 'ABCD-EFGH-IJKL-MNOP', label: 'POSTE 1 bis' });
  store.logAccess({ clientId: client.id, code: dev.code, result: 'acces', reason: 'test' });
  const stats = store.stats();
  check('creation client', client.id > 0 && client.name === 'Client test');
  check('machine ajoutee une seule fois', stats.devices === devicesBefore + 1 && dev.id === dev2.id, stats.devices + ' vs ' + devicesBefore);
  check('journal ecrit', stats.recent >= 1);
  check('csv genere', store.csv('clients').includes('Client test'));
  store.deleteClient(client.id);
  check('suppression en cascade', store.clientCount() === before && store.stats().devices === devicesBefore);

  licensing.deactivate();
  check('desactivation nettoie la licence', !require('node:fs').existsSync(licensing.licFile));
  const db = vendor.loadDb();
  db.licences = db.licences.filter((l) => l.lid !== row.lid && l.lid !== expired.lid);
  vendor.saveDb(db);
  console.log('  (licences de test retirees du poste vendeur)');

  console.log('== RESULTAT : ' + pass + ' OK / ' + fail + ' FAIL ==');
  return fail ? 1 : 0;
}

module.exports = { runSelfTest };
