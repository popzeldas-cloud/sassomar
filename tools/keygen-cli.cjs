'use strict';
const vendor = require('../src/shared/vendor');

const argv = process.argv.slice(2);
const cmd = (argv[0] || 'help').toLowerCase();
const flags = {};
const rest = [];
for (let i = 1; i < argv.length; i += 1) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const key = a.slice(2);
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) { flags[key] = argv[i + 1]; i += 1; } else flags[key] = true;
  } else rest.push(a);
}

function wrapKey(key) {
  const lines = [];
  for (let i = 0; i < key.length; i += 96) lines.push(key.slice(i, i + 96));
  return lines.join('\n');
}

function printKey(row, key) {
  console.log('');
  console.log('Licence   : ' + row.lid + ' — ' + row.customer.name + ' (' + row.plan + ', ' + row.bindings.length + '/' + row.slots + ' machine(s))');
  if (row.expires) console.log('Expire le  : ' + new Date(row.expires).toLocaleDateString('fr-FR'));
  console.log('--- CLE A ENVOYER AU CLIENT (a copier en entier, sans saut de ligne) ---');
  console.log(wrapKey(key));
  console.log('--- fin ---');
  console.log('Longueur  : ' + key.length + ' caracteres');
}

function table(list) {
  if (!list.length) return 'Aucune licence.';
  const head = ['Licence', 'Client', 'Formule', 'Machines', 'Expiration', 'Statut'];
  const rows = list.map((s) => [s.lid, s.name, s.plan, s.used + '/' + s.slots, s.expires, s.revoked ? 'REVOQUEE' : s.trial ? 'evaluation' : 'active']);
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(w[i])).join('  ');
  return [line(head), line(w.map((n) => '-'.repeat(n))), ...rows.map(line)].join('\n');
}

try {
  if (cmd === 'list') {
    const db = vendor.loadDb();
    console.log(table(db.licences.map(vendor.summary)));
  } else if (cmd === 'show') {
    const db = vendor.loadDb();
    const row = db.licences.find((l) => l.lid.toUpperCase() === String(rest[0] || '').toUpperCase());
    if (!row) throw new Error('Licence introuvable : ' + rest[0]);
    const s = vendor.summary(row);
    console.log(JSON.stringify(s, null, 2));
  } else if (cmd === 'new') {
    const row = vendor.create({
      name: flags.name, phone: flags.phone, city: flags.city, plan: flags.plan || 'Standard',
      slots: flags.slots, months: flags.months, features: flags.features, note: flags.note,
      clientRef: flags.ref
    });
    console.log('Licence creee : ' + row.lid + '. Aucune machine attachee pour l\'instant.');
    console.log('Etape suivante : node tools/keygen-cli.cjs bind ' + row.lid + ' <CODE-MACHINE>');
  } else if (cmd === 'bind') {
    const { row, key } = vendor.bind(rest[0], rest[1], flags.label);
    printKey(row, key);
  } else if (cmd === 'unbind') {
    const { row, key } = vendor.unbind(rest[0], rest[1]);
    printKey(row, key);
    console.log('La machine ' + rest[1].toUpperCase() + ' est liberee. La cle ci-dessus remplace la precedente.');
  } else if (cmd === 'slots') {
    const { row, key } = vendor.setSlots(rest[0], rest[1]);
    printKey(row, key);
  } else if (cmd === 'revoke') {
    const res = vendor.revoke(rest[0]);
    console.log('Marquee revoquee : ' + res.row.lid);
    console.log(res.note);
  } else if (cmd === 'trial') {
    const days = Number(flags.days || 7);
    const created = vendor.create({
      name: flags.name || 'Evaluation', plan: flags.plan || 'Pro', slots: 1,
      months: 0, features: flags.features || 'console,export', note: 'Evaluation ' + days + 'j'
    });
    const db = vendor.loadDb();
    const row = db.licences.find((l) => l.lid === created.lid);
    row.expires = Date.now() + days * 86400000;
    row.bindings.push({ machine: '*', label: 'evaluation', at: Date.now() });
    const key = vendor.issue(row);
    vendor.saveDb(db);
    printKey(row, key);
    console.log("Cle d'evaluation : accepte n'importe quelle machine pendant " + days + ' jours.');
  } else {
    console.log(`SassOmar — emission de licences (outils vendeur)

  node tools/keygen-cli.cjs new --name "Client" --phone +213... --plan Pro [--slots 2] [--months 12]
  node tools/keygen-cli.cjs bind SO-XXXX-XXXX-XXXX ABCD-EFGH-IJKL-MNOP [--label "PC bureau"]
  node tools/keygen-cli.cjs unbind SO-XXXX-XXXX-XXXX ABCD-EFGH-IJKL-MNOP
  node tools/keygen-cli.cjs slots   SO-XXXX-XXXX-XXXX 3
  node tools/keygen-cli.cjs revoke  SO-XXXX-XXXX-XXXX
  node tools/keygen-cli.cjs trial   [--days 7] [--name "Demo"]
  node tools/keygen-cli.cjs list | show SO-XXXX-XXXX-XXXX

Interface graphique : Console SassOmar, onglet Emission`);
  }
} catch (e) {
  console.error('ERREUR : ' + e.message);
  process.exit(1);
}
