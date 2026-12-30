'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const dt = (ts) => (ts ? new Date(Number(ts)).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

const S = { status: null, info: null, clients: [], devices: [], logs: [], stats: null, view: 'dash', editing: null,
  deviceClient: null, devicePending: [], expandedClient: null, deviceQuery: '', editingDevice: null,
  factory: { status: null, building: false, dist: null, artifacts: [] },
  keygen: { status: null, list: [], lastKey: '', lastLid: '', clientId: null } };

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copié dans le presse-papiers');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('Copié dans le presse-papiers');
  }
}

/* ============================ ECRAN LICENCE ============================ */

function renderGate() {
  const st = S.status;
  $('#shell').classList.add('hidden');
  $('#gate').classList.remove('hidden');
  $('#gate-version').textContent = 'Version ' + (S.info ? S.info.version : '?')
    + ' — exécution ' + (S.info ? S.info.releaseName : '?')
    + (S.info && S.info.portable ? ' (sans installation)' : '');

  const code = st.machineCode || '(illisible)';
  const codeBox = `
    <p class="lbl-strong">Code machine de ce PC</p>
    <div class="code-box"><code id="mcode">${esc(code)}</code><button class="ghost" id="btn-copy">Copier</button></div>`;
  const form = `
    <label class="lbl-strong">Clé de licence reçue</label>
    <textarea class="key" id="key-input" placeholder="SASSO1.xxxxx.xxxxx"></textarea>
    <div class="form-actions mt12">
      <button class="primary" id="btn-activate">Activer la licence</button>
      <button class="ghost" id="btn-paste">Coller</button>
    </div>`;

  let body = '';
  const alerts = [...(st.errors || []), ...(st.warnings || [])];
  if (st.activated && !st.valid) {
    $('#gate-kicker').textContent = st.trial ? 'Licence d\'évaluation terminée' : 'Licence non valable sur ce poste';
    body += alerts.map((m) => `<div class="alert ${st.errors.includes(m) ? 'bad' : 'warn'}">${esc(m)}</div>`).join('');
    body += `<div class="lock"><div class="icon">🔒</div><h2>Accès suspendu</h2>
      <p class="muted">Envoyez votre code machine à votre revendeur pour recevoir une nouvelle clé.</p></div>`;
  } else if (st.loadError && !st.activated) {
    $('#gate-kicker').textContent = 'Licence non reconnue sur ce poste';
    body += `<div class="alert bad">${esc(st.loadError)}</div>`;
    if (st.foreign || st.hardware) body += `<div class="lock"><div class="icon">⛔</div><h2>Application verrouillée</h2>
      <p class="muted">Cette copie de SassOmar n'a pas de licence valide pour ce poste.</p></div>`;
  } else {
    $('#gate-kicker').textContent = 'Application sous licence — première activation';
    body += `<ol class="steps">
        <li>Copiez le <strong>code machine</strong> ci-dessous et envoyez-le à votre revendeur (WhatsApp, e-mail…).</li>
        <li>Vous recevez une <strong>clé SASSO1…</strong> valable uniquement pour ce code.</li>
        <li>Collez-la ci-dessous puis cliquez sur <strong>Activer</strong>. L'opération ne se fait qu'une fois.</li>
      </ol>`;
  }
  body += codeBox + form;
  $('#gate-body').innerHTML = body;
  $('#btn-copy').onclick = () => copy(code);
  $('#btn-activate').onclick = activate;
  $('#btn-paste').onclick = async () => {
    try { $('#key-input').value = await navigator.clipboard.readText(); } catch { toast('Utilisez Ctrl+V', 'bad'); }
  };
}

async function activate() {
  const btn = $('#btn-activate');
  btn.disabled = true;
  btn.textContent = 'Vérification…';
  try {
    const res = await window.sass.licence.activate($('#key-input').value);
    if (!res.ok) {
      toast(res.message, 'bad');
      if (res.machineCode) $('#mcode').textContent = res.machineCode;
      btn.disabled = false;
      btn.textContent = 'Activer la licence';
      return;
    }
    S.status = res.status;
    toast('Licence activée');
    await enterShell();
  } catch (e) {
    toast(e.message, 'bad');
    btn.disabled = false;
    btn.textContent = 'Activer la licence';
  }
}

/* ============================ CONSOLE ============================ */

async function enterShell() {
  await refreshAll();
  $('#gate').classList.add('hidden');
  $('#boot').classList.add('hidden');
  $('#shell').classList.remove('hidden');
  showView(S.view);
  paintChrome();
}

function paintChrome() {
  const st = S.status;
  const lic = st.licence || {};
  $('#side-plan').textContent = (lic.plan || '—') + (lic.customer ? ' · ' + lic.customer.name : '');
  $('#side-machine').textContent = 'Machine ' + (st.machineCode || '');
  const pill = $('#side-lic');
  if (!st.valid) {
    pill.className = 'lic-pill bad';
    pill.textContent = 'Licence bloquée';
  } else if (st.trial) {
    pill.className = 'lic-pill warn';
    pill.textContent = 'Évaluation' + (st.daysLeft !== null ? ' · ' + st.daysLeft + ' j' : '');
  } else if (st.daysLeft !== null && st.daysLeft <= 30) {
    pill.className = 'lic-pill warn';
    pill.textContent = 'Expire dans ' + st.daysLeft + ' j';
  } else {
    pill.className = 'lic-pill';
    pill.textContent = lic.expires === 'Duree illimitee' ? 'Licence à durée illimitée' : 'Licence valide';
  }
  const dot = $('#status-dot');
  dot.className = 'status-dot ' + (!st.valid ? 'bad' : (st.warnings || []).length ? 'warn' : '');
  const banners = [...(st.errors || []).map((m) => ['bad', m]), ...(st.warnings || []).map((m) => ['warn', m])];
  $('#banner').innerHTML = banners.map(([k, m]) => `<div class="alert ${k}">${esc(m)}</div>`).join('');
}

function showView(view) {
  if (S.view === 'devices' && view !== 'devices') {
    // Le champ de recherche ne conserve aucune saisie : on repart vierge au retour.
    const f = $('#device-filter');
    if (f) { f.value = ''; }
    S.deviceClient = null;
    S.deviceQuery = '';
    hideDeviceResults();
    syncDeviceClear();
  }
  S.view = view;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.add('hidden'));
  const map = {
    dash: ['Tableau de bord', "Vue d'ensemble de votre activité"],
    clients: ['Clients', 'Votre fichier clients, stocké sur ce PC'],
    devices: ['Appareils', 'Machines rattachées à vos clients'],
    factory: ['Usine', 'Compiler un SaaS hors-ligne en .exe ou .apk sous licence'],
    keygen: ['Émission', 'Générer les clés de licence de vos clients'],
    log: ['Journal', 'Traçabilité des accès et des décisions'],
    licence: ['Licence', 'État de la protection de cette installation'],
    settings: ['Réglages', 'Informations affichées et données locales']
  };
  $('#view-title').textContent = map[view][0];
  $('#view-sub').textContent = map[view][1];
  $('#view-' + view).classList.remove('hidden');
  if (view === 'dash') renderDash();
  if (view === 'clients') renderClients();
  if (view === 'devices') {
    renderDevices();
    window.sass.keygen.list()
      .then((list) => { S.keygen.list = list || []; if (S.view === 'devices' && !S.editingDevice) renderDevices(); })
      .catch(() => {});
  }
  if (view === 'factory') renderFactory();
  if (view === 'keygen') renderKeygen();
  if (view === 'log') renderLog();
  if (view === 'licence') renderLicence();
  if (view === 'settings') renderSettings();
}

async function refreshAll() {
  S.status = await window.sass.licence.status();
  if (!S.status.valid) { renderGate(); return false; }
  const pack = await window.sass.store.stats();
  S.stats = pack.stats;
  S.limits = pack.limits;
  S.clients = await window.sass.store.clients('');
  S.devices = await window.sass.store.devices('');
  S.logs = await window.sass.store.logs(80);
  return true;
}

function renderDash() {
  const st = S.status;
  const l = st.licence || {};
  const used = S.devices.filter((d) => d.status === 'autorise').length;
  const cards = [
    ['Clients', S.stats.clients, (S.limits.clients > 0 ? 'limite ' + S.limits.clients : 'sans limite'), ''],
    ['Appareils suivis', S.stats.devices, used + ' autorisés', ''],
    ['Blocs & alertes', S.stats.blocked, 'machines bloquées', S.stats.blocked ? 'warn' : ''],
    ['Accès (7 jours)', S.stats.recent, 'événements enregistrés', '']
  ];
  $('#stat-cards').innerHTML = cards.map(([t, v, s, k]) =>
    `<div class="card ${k === 'warn' ? 'accent' : ''}"><span>${esc(t)}</span><strong>${esc(v)}</strong><em>${esc(s)}</em></div>`).join('')
    + `<div class="card accent"><span>Formule</span><strong>${esc(l.plan || '—')}</strong><em>${esc(l.expires || '')}</em></div>`;

  $('#dash-log').innerHTML = table(
    ['Heure', 'Événement', 'Machine', 'Détail'],
    S.logs.slice(0, 8).map((r) => [dt(r.ts), `<span class="badge ${r.result === 'acces' || r.result === 'demarrage' ? 'ok' : 'neutral'}">${esc(r.result)}</span>`,
      `<span class="mono">${esc(r.code || '')}</span>`, esc(r.client_name || r.reason || '')])
  ) || '<tbody><tr><td class="mini">Aucun événement enregistré pour le moment.</td></tr></tbody>';

  const plans = S.stats.perPlan || {};
  const total = Math.max(1, S.stats.clients);
  $('#plan-bars').innerHTML = ['Standard', 'Pro', 'Business', 'Entreprise'].map((p) => {
    const n = plans[p] || 0;
    return `<div><div class="plan-row"><span>${p}</span><b>${n}</b></div><div class="bar"><span data-w="${((n / total) * 100).toFixed(1)}"></span></div></div>`;
  }).join('');
  // La CSP interdit l'attribut style dans le HTML genere : la largeur est appliquee via le DOM.
  $('#plan-bars').querySelectorAll('.bar > span').forEach((el) => { el.style.width = el.dataset.w + '%'; });

  $('#dash-lic').innerHTML = `<div class="kv">
    <b>Référence</b><span class="mono">${esc(l.lid || '—')}</span>
    <b>Client</b><span>${esc((l.customer || {}).name || '—')}</span>
    <b>Machines</b><span>${l.boundCount || 0} / ${l.slots || 0} attachées</span>
    <b>Expiration</b><span>${esc(l.expires || '—')}</span>
    <b>Contrôle</b><span>Local · à chaque démarrage et toutes les 6 h</span>
  </div>`;
}

function table(headers, rows) {
  if (!rows.length) return '';
  return '<thead><tr>' + headers.map((h) => `<th>${esc(h)}</th>`).join('') + '</tr></thead><tbody>'
    + rows.map((r) => '<tr>' + r.map((c) => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody>';
}

/* ---------- clients ---------- */

function renderClients() {
  const rows = S.clients.map((c) => {
    const devs = S.devices.filter((d) => d.client_id === c.id);
    return [
      `<b>${esc(c.name)}</b>${c.city ? `<div class="mini">${esc(c.city)}</div>` : ''}`,
      `<span class="mono">${esc(c.phone || '—')}</span>`,
      `<span class="badge gold">${esc(c.plan)}</span>`,
      devs.length ? `${devs.length} <span class="mini">(${devs.filter((d) => d.status === 'bloque').length} bloquée(s))</span>` : '<span class="mini">aucune</span>',
      c.status === 'actif' ? '<span class="badge ok">actif</span>' : '<span class="badge bad">suspendu</span>',
      `<button class="link" data-edit="${c.id}">Modifier</button>
       <button class="link del" data-del="${c.id}">Supprimer</button>`
    ];
  });
  const t = $('#clients-table');
  t.innerHTML = table(['Client', 'Téléphone', 'Formule', 'Machines', 'Statut', 'Actions'], rows);
  $('#clients-empty').classList.toggle('hidden', rows.length > 0);
  t.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openClientForm(Number(b.dataset.edit))));
  t.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => removeClient(Number(b.dataset.del))));
}

function openClientForm(id) {
  const c = id ? S.clients.find((x) => x.id === id) : null;
  S.editing = c ? c.id : null;
  $('#client-form').classList.remove('hidden');
  $('#c-name').value = c ? c.name : '';
  $('#c-phone').value = c ? c.phone : '';
  $('#c-city').value = c ? c.city : '';
  $('#c-plan').value = c ? c.plan : 'Standard';
  $('#c-status').value = c ? c.status : 'actif';
  $('#c-note').value = c ? c.note : '';
  $('#c-name').focus();
}

async function saveClient() {
  try {
    const payload = {
      id: S.editing,
      name: $('#c-name').value, phone: $('#c-phone').value, city: $('#c-city').value,
      plan: $('#c-plan').value, status: $('#c-status').value, note: $('#c-note').value
    };
    const saved = await window.sass.store.saveClient(payload);
    if (S.editing) S.clients = S.clients.map((c) => (c.id === saved.id ? saved : c));
    else S.clients.unshift(saved);
    $('#client-form').classList.add('hidden');
    toast('Fiche enregistrée');
    S.stats = (await window.sass.store.stats()).stats;
    renderClients();
    renderDash();
  } catch (e) { toast(e.message, 'bad'); }
}

async function removeClient(id) {
  const c = S.clients.find((x) => x.id === id);
  if (!confirm('Supprimer la fiche « ' + c.name + ' » et ses appareils ?')) return;
  await window.sass.store.deleteClient(id);
  S.clients = S.clients.filter((x) => x.id !== id);
  S.devices = S.devices.filter((d) => d.client_id !== id);
  if (S.deviceClient === id) { S.deviceClient = null; $('#device-filter').value = ''; syncDeviceClear(); }
  if (S.expandedClient === id) S.expandedClient = null;
  toast('Client supprimé');
  renderClients();
}

/* ---------- devices ---------- */

function normText(v) {
  return String(v === null || v === undefined ? '' : v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function clientMatches(c, q) {
  const t = normText(q).trim();
  if (!t) return true;
  const digits = t.replace(/\D+/g, '');
  const local = digits.replace(/^0+/, '');
  const phone = String(c.phone || '').replace(/\D+/g, '');
  return normText(c.name).includes(t)
    || (digits.length >= 2 && phone.includes(digits))
    || (local.length >= 2 && phone.includes(local));
}

function deviceClient() {
  return S.clients.find((c) => c.id === S.deviceClient) || null;
}

function renderDevices() {
  const picked = deviceClient();
  if (!picked) S.deviceClient = null;
  $('#device-selected').classList.toggle('hidden', !picked);
  if (picked) {
    $('#device-selected-name').textContent = picked.name;
    $('#device-selected-phone').textContent = picked.phone || 'Sans numéro';
  }
  const q = S.deviceQuery;
  const clients = S.clients.filter((c) => !q.trim() || clientMatches(c, q));
  if (S.expandedClient && !clients.some((c) => c.id === S.expandedClient)) S.expandedClient = null;
  if (!S.expandedClient) S.editingDevice = null;
  let html = '';
  if (clients.length) {
    html = '<thead><tr><th>Client</th><th>Téléphone</th><th>Machines</th></tr></thead><tbody>';
    for (const c of clients) {
      const devs = S.devices.filter((d) => d.client_id === c.id);
      const open = S.expandedClient === c.id;
      html += `<tr class="cli-row${open ? ' open' : ''}" data-client="${c.id}">`
        + `<td><span class="chev">${open ? '▾' : '▸'}</span><b>${esc(c.name)}</b>${c.city ? `<div class="mini">${esc(c.city)}</div>` : ''}</td>`
        + `<td>${esc(c.phone || '—')}</td>`
        + `<td><span class="badge ${devs.length ? 'ok' : 'neutral'}">${devs.length} machine${devs.length > 1 ? 's' : ''}</span></td></tr>`;
      if (open) html += deviceSubRow(devs);
    }
    html += '</tbody>';
  }
  const t = $('#devices-table');
  t.innerHTML = html;
  $('#devices-empty').classList.toggle('hidden', clients.length > 0);
  t.querySelectorAll('.cli-row').forEach((tr) => (tr.onclick = () => toggleClientDevices(Number(tr.dataset.client))));
  t.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    removeDevice(Number(b.dataset.rm));
  }));
  t.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    startDeviceEdit(Number(b.dataset.edit));
  }));
  t.querySelectorAll('[data-edit-cancel]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    S.editingDevice = null;
    renderDevices();
  }));
  t.querySelectorAll('[data-edit-save]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    saveDeviceEdit(Number(b.dataset.editSave));
  }));
  const editCode = $('#de-code');
  if (editCode) {
    ['#de-code', '#de-label'].forEach((sel) => {
      $(sel).onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); saveDeviceEdit(S.editingDevice); }
        if (e.key === 'Escape') { S.editingDevice = null; renderDevices(); }
      };
    });
  }
}

function platformSelect(value) {
  const opts = ['Windows', 'Android', 'macOS', 'Autre'];
  const cur = String(value || 'Windows');
  return (opts.includes(cur) ? opts : [cur, ...opts])
    .map((p) => `<option${p === cur ? ' selected' : ''}>${esc(p)}</option>`).join('');
}

function licenceForMachine(code) {
  const up = String(code || '').trim().toUpperCase();
  if (!up) return { active: false, expired: false, revoked: false };
  let expired = false;
  let revoked = false;
  for (const l of S.keygen.list || []) {
    const covered = (l.machines || []).some((m) => m && m !== '*' && String(m).toUpperCase() === up);
    if (!covered) continue;
    if (l.revoked) { revoked = true; continue; }
    const exp = l.expiresAt ? Number(l.expiresAt) : 0;
    if (exp && exp <= Date.now()) { expired = true; continue; }
    return { active: true, expired: false, revoked: false, licence: l };
  }
  return { active: false, expired, revoked };
}

function licenceBadge(code) {
  const st = licenceForMachine(code);
  if (st.active) return '<span class="badge ok" title="Licence active">activée</span>';
  const title = st.expired ? 'Licence expirée' : st.revoked ? 'Licence révoquée' : 'Aucune licence active pour cette machine';
  return `<span class="badge neutral" title="${title}">non activée</span>`;
}

function deviceSubRow(devs) {
  if (!devs.length) return '<tr class="dev-sub"><td colspan="3"><div class="sub-empty">Aucune machine rattachée à ce client.</div></td></tr>';
  const rows = devs.map((d) => {
    const editing = S.editingDevice === d.id;
    let out = '<tr>'
      + `<td><span class="mono">${esc(d.code)}</span></td>`
      + `<td>${esc(d.label || '—')}</td>`
      + `<td>${esc(d.platform || '—')}</td>`
      + `<td>${licenceBadge(d.code)}</td>`
      + `<td>${dt(d.last_seen || d.first_seen)}</td>`
      + `<td><button class="link" data-edit="${d.id}">Modifier</button>`
      + ` <button class="link del" data-rm="${d.id}">Retirer</button></td></tr>`;
    if (editing) {
      out += '<tr class="dev-edit"><td colspan="6"><div class="dev-edit-row">'
        + `<label class="dev-field">Code machine *<input id="de-code" maxlength="40" value="${esc(d.code)}"></label>`
        + `<label class="dev-field">Libellé<input id="de-label" maxlength="60" value="${esc(d.label || '')}" placeholder="PC bureau"></label>`
        + `<label class="dev-field">Système<select id="de-platform">${platformSelect(d.platform)}</select></label>`
        + `<div class="dev-edit-actions"><button type="button" class="primary" data-edit-save="${d.id}">Enregistrer</button>`
        + '<button type="button" class="ghost" data-edit-cancel>Annuler</button></div>'
        + '</div></td></tr>';
    }
    return out;
  }).join('');
  return '<tr class="dev-sub"><td colspan="3"><div class="sub-wrap"><table class="sub-table">'
    + '<thead><tr><th>Code machine</th><th>Libellé</th><th>Système</th><th>Licence</th><th>Dernière activité</th><th>Actions</th></tr></thead>'
    + `<tbody>${rows}</tbody></table></div></td></tr>`;
}

function startDeviceEdit(id) {
  const d = S.devices.find((x) => x.id === id);
  if (!d) return;
  S.editingDevice = id;
  renderDevices();
  const el = $('#de-label');
  if (el) el.focus();
}

async function saveDeviceEdit(id) {
  if (S.editingDevice !== id) return;
  const d = S.devices.find((x) => x.id === id);
  if (!d) return;
  const code = $('#de-code').value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,}$/.test(code)) {
    toast('Code machine invalide (ex : ABCD-EFGH-IJKL-MNOP)', 'bad');
    $('#de-code').focus();
    return;
  }
  try {
    const row = await window.sass.store.updateDevice({
      id, code, label: $('#de-label').value, platform: $('#de-platform').value
    });
    Object.assign(d, row);
    S.editingDevice = null;
    toast('Machine modifiée');
    S.logs = await window.sass.store.logs(80);
    renderDevices();
  } catch (e) {
    toast(e.message, 'bad');
  }
}

function toggleClientDevices(id) {
  const c = S.clients.find((x) => x.id === id);
  if (!c) return;
  S.deviceQuery = '';
  S.editingDevice = null;
  hideDeviceResults();
  if (S.deviceClient === id && S.expandedClient === id) {
    S.expandedClient = null;
    renderDevices();
    return;
  }
  S.deviceClient = id;
  $('#device-filter').value = c.name;
  syncDeviceClear();
  S.expandedClient = id;
  renderDevices();
  if (!$('#device-form').classList.contains('hidden')) paintAttachClient();
}

async function removeDevice(id) {
  const d = S.devices.find((x) => x.id === id);
  if (!confirm('Retirer la machine ' + d.code + ' ?')) return;
  await window.sass.store.deleteDevice({ id, clientId: d.client_id, code: d.code });
  S.devices = S.devices.filter((x) => x.id !== id);
  if (S.editingDevice === id) S.editingDevice = null;
  renderDevices();
}

function showDeviceResults() {
  const box = $('#device-filter-results');
  const q = $('#device-filter').value;
  const found = S.clients.filter((c) => clientMatches(c, q)).slice(0, 8);
  box.innerHTML = !S.clients.length
    ? '<div class="cs-empty">Aucun client enregistré</div>'
    : found.length
      ? found.map((c) => `<button type="button" class="cs-item" data-id="${c.id}"><span class="cs-name">${esc(c.name)}</span><span class="cs-sub">${esc(c.phone || 'Sans numéro')}</span></button>`).join('')
      : '<div class="cs-empty">Aucun client trouvé</div>';
  box.querySelectorAll('.cs-item').forEach((b) => {
    b.onmousedown = (e) => { e.preventDefault(); pickDeviceClient(Number(b.dataset.id)); };
  });
  box.classList.remove('hidden');
}

function hideDeviceResults() {
  $('#device-filter-results').classList.add('hidden');
}

function syncDeviceClear() {
  $('#btn-clear-device-filter').classList.toggle('hidden', !$('#device-filter').value);
}

function clearDeviceSearch() {
  const input = $('#device-filter');
  input.value = '';
  S.deviceClient = null;
  S.deviceQuery = '';
  syncDeviceClear();
  hideDeviceResults();
  renderDevices();
}

function pickDeviceClient(id) {
  const c = S.clients.find((x) => x.id === id);
  if (!c) return;
  S.deviceClient = id;
  S.deviceQuery = '';
  S.expandedClient = id;
  $('#device-filter').value = c.name;
  syncDeviceClear();
  hideDeviceResults();
  renderDevices();
  if (!$('#device-form').classList.contains('hidden')) paintAttachClient();
}

function paintAttachClient() {
  const c = deviceClient();
  $('#d-picked-name').textContent = c ? c.name : '—';
  $('#d-picked-phone').textContent = c ? (c.phone || 'Sans numéro') : '';
}

function paintPending() {
  const ul = $('#d-pending');
  ul.innerHTML = S.devicePending.map((m, i) => `<li><span class="mono">${esc(m.code)}</span><em>${esc([m.label, m.platform].filter(Boolean).join(' · '))}</em><button type="button" class="link del" data-rm-pending="${i}" title="Retirer">×</button></li>`).join('');
  $('#d-pending-empty').classList.toggle('hidden', S.devicePending.length > 0);
  ul.querySelectorAll('[data-rm-pending]').forEach((b) => (b.onclick = () => {
    S.devicePending.splice(Number(b.dataset.rmPending), 1);
    paintPending();
  }));
}

function showMoreMask() {
  $('#device-mask').classList.remove('hidden');
  $('#d-code').focus();
}

function addPendingMachine() {
  const code = $('#d-code').value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,}$/.test(code)) {
    toast('Code machine invalide (ex : ABCD-EFGH-IJKL-MNOP)', 'bad');
    $('#d-code').focus();
    return false;
  }
  if (S.devicePending.some((m) => m.code === code)) {
    toast('Cette machine est déjà dans la liste', 'bad');
    return false;
  }
  S.devicePending.push({
    code,
    label: $('#d-label').value.trim().slice(0, 60),
    platform: $('#d-platform').value
  });
  $('#d-code').value = '';
  $('#d-label').value = '';
  paintPending();
  $('#d-code').focus();
  return true;
}

function openDeviceForm() {
  const c = deviceClient();
  if (!c) {
    toast('Recherchez puis sélectionnez un client', 'bad');
    $('#device-filter').focus();
    showDeviceResults();
    return;
  }
  S.devicePending = [];
  paintAttachClient();
  paintPending();
  $('#d-code').value = '';
  $('#d-label').value = '';
  $('#device-form').classList.remove('hidden');
  showMoreMask();
}

async function attachDevices() {
  const c = deviceClient();
  if (!c) { toast('Sélectionnez un client', 'bad'); return; }
  if ($('#d-code').value.trim() && !addPendingMachine()) return;
  if (!S.devicePending.length) { toast('Ajoutez au moins une machine avec +', 'bad'); showMoreMask(); return; }
  let done = 0;
  try {
    for (const m of S.devicePending) {
      const row = await window.sass.store.addDevice({ clientId: c.id, code: m.code, label: m.label, platform: m.platform });
      if (!S.devices.some((d) => d.id === row.id)) S.devices.unshift(row);
      done += 1;
    }
  } catch (e) { toast(e.message, 'bad'); paintPending(); }
  if (done) {
    S.devicePending = [];
    S.expandedClient = c.id;
    $('#device-form').classList.add('hidden');
    $('#device-mask').classList.add('hidden');
    toast(done + (done > 1 ? ' machines attachées à ' : ' machine attachée à ') + c.name);
    S.stats = (await window.sass.store.stats()).stats;
  }
  renderDevices();
}

/* ---------- usine (compilation) ---------- */

async function renderFactory() {
  const st = await window.sass.factory.status();
  S.factory.status = st;
  const el = $('#fac-status');
  if (st.available) {
    el.innerHTML = 'Chaîne d\'outils prête. Dépôt : <span class="mono tiny">' + esc(st.root) + '</span>';
    $('#fac-root-row').classList.add('hidden');
  } else {
    el.innerHTML = '<span class="badge bad">indisponible</span> ' + esc(st.reason);
    $('#fac-root-row').classList.toggle('hidden', !st.packaged);
  }
  $('#btn-fac-build').disabled = !st.available || S.factory.building;
  paintFactoryArtifacts();
}

function facLog(text, cls) {
  const pre = $('#fac-log');
  if (cls) {
    const span = document.createElement('span');
    span.className = cls;
    span.textContent = text + '\n';
    pre.appendChild(span);
  } else {
    pre.appendChild(document.createTextNode(text + '\n'));
  }
  pre.scrollTop = pre.scrollHeight;
}

function paintFactoryArtifacts() {
  const box = $('#fac-artifacts');
  const arts = S.factory.artifacts || [];
  box.innerHTML = arts.map((a) => `<div class="artifact"><span>📦</span><span class="mono">${esc(a)}</span></div>`).join('');
  $('#btn-fac-open').classList.toggle('hidden', !S.factory.dist);
}

async function startBuild() {
  const input = $('#fac-input').value;
  const name = $('#fac-name').value.trim();
  if (!input) { toast('Choisissez le dossier source du SaaS', 'bad'); return; }
  if (!name) { toast('Donnez un nom au produit', 'bad'); return; }
  const targets = [];
  if ($('#fac-nsis').checked) targets.push('nsis');
  if ($('#fac-portable').checked) targets.push('portable');
  if ($('#fac-apk').checked) targets.push('apk');
  if (!targets.length) { toast('Choisissez au moins un format (Setup, Portable ou APK)', 'bad'); return; }
  const opts = {
    input, name, targets,
    mark: $('#fac-mark').value.trim(),
    entry: $('#fac-entry').value.trim() || 'index.html',
    version: $('#fac-version').value.trim() || '1.0.0',
    obfuscate: $('#fac-obf').checked
  };
  try {
    await window.sass.factory.build(opts);
    S.factory.building = true;
    S.factory.artifacts = [];
    S.factory.dist = null;
    $('#fac-log').textContent = '';
    facLog('== Compilation de « ' + name + ' » ==', 'ok');
    $('#btn-fac-build').disabled = true;
    $('#btn-fac-cancel').classList.remove('hidden');
    $('#btn-fac-open').classList.add('hidden');
    paintFactoryArtifacts();
  } catch (e) { toast(e.message, 'bad'); }
}

function onFactoryDone(res) {
  S.factory.building = false;
  $('#btn-fac-build').disabled = !(S.factory.status && S.factory.status.available);
  $('#btn-fac-cancel').classList.add('hidden');
  if (res.code === 0) {
    S.factory.dist = res.dist;
    S.factory.artifacts = res.artifacts || [];
    facLog('== Terminé : ' + (res.artifacts || []).length + ' fichier(s) produit(s) ==', 'ok');
    toast('Compilation réussie');
  } else {
    facLog('== Échec (code ' + res.code + ') ==', 'err');
    if (res.error) facLog(res.error, 'err');
    toast('Compilation échouée — voir le déroulement', 'bad');
  }
  paintFactoryArtifacts();
}

/* ---------- emission (cles client) ---------- */

async function renderKeygen() {
  const st = await window.sass.keygen.status();
  S.keygen.status = st;
  $('#kg-status').innerHTML = st.available
    ? 'Clé fabricant chargée (<span class="mono">' + esc(st.kid) + '</span>). Émission active sur ce PC.'
    : '<span class="badge bad">indisponible</span> ' + esc(st.reason);
  $('#btn-kg-create').disabled = !st.available;
  if (st.available) {
    S.clients = await window.sass.store.clients('');
    S.devices = await window.sass.store.devices('');
    S.keygen.list = await window.sass.keygen.list();
    paintKgClients();
    paintKeygenTable();
  }
}

function kgClient() {
  return S.clients.find((c) => c.id === S.keygen.clientId) || null;
}

function paintKgClients() {
  const c = kgClient();
  if (!c) S.keygen.clientId = null;
  $('#kg-client-search').value = c ? c.name : '';
  paintKgClientInfo();
  paintKgMachines();
}

function showKgClientResults() {
  const box = $('#kg-client-results');
  const q = $('#kg-client-search').value;
  const found = S.clients.filter((c) => clientMatches(c, q)).slice(0, 8);
  box.innerHTML = !S.clients.length
    ? '<div class="cs-empty">Aucun client enregistré</div>'
    : found.length
      ? found.map((c) => `<button type="button" class="cs-item" data-id="${c.id}"><span class="cs-name">${esc(c.name)}</span><span class="cs-sub">${esc(c.phone || 'Sans numéro')}</span></button>`).join('')
      : '<div class="cs-empty">Aucun client trouvé</div>';
  box.querySelectorAll('.cs-item').forEach((b) => {
    b.onmousedown = (e) => { e.preventDefault(); pickKgClient(Number(b.dataset.id)); };
  });
  box.classList.remove('hidden');
}

function hideKgClientResults() {
  $('#kg-client-results').classList.add('hidden');
}

function pickKgClient(id) {
  const c = S.clients.find((x) => x.id === id);
  if (!c) return;
  S.keygen.clientId = id;
  $('#kg-client-search').value = c.name;
  hideKgClientResults();
  paintKgClientInfo();
  paintKgMachines();
}

function paintKgClientInfo() {
  const c = kgClient();
  $('#kg-phone').value = c ? (c.phone || '') : '';
  $('#kg-city').value = c ? (c.city || '') : '';
  if (c && c.plan) {
    const plan = $('#kg-plan');
    if ([].some.call(plan.options, (o) => o.value === c.plan)) plan.value = c.plan;
  }
}

function licensedMachines() {
  const set = new Set();
  for (const l of S.keygen.list || []) {
    if (l.revoked) continue;
    for (const m of l.machines || []) {
      if (m && m !== '*') set.add(String(m).toUpperCase());
    }
  }
  return set;
}

function paintKgMachines() {
  const client = kgClient();
  const sel = $('#kg-machine');
  const prev = sel.value;
  const owned = client ? S.devices.filter((d) => d.client_id === client.id) : [];
  const licensed = licensedMachines();
  const list = owned.filter((d) => !licensed.has(String(d.code).toUpperCase()));
  sel.innerHTML = '<option value="">— Choisir la machine —</option>'
    + list.map((d) => `<option value="${esc(d.code)}">${esc(d.code)}${d.label ? ' — ' + esc(d.label) : ''}${d.platform ? ' — ' + esc(d.platform) : ''}${d.status === 'bloque' ? ' (bloquée)' : ''}</option>`).join('');
  if (prev && list.some((d) => d.code === prev)) sel.value = prev;
  else if (list.length === 1 && list[0].status !== 'bloque') sel.value = list[0].code;
  $('#kg-machine-hint').classList.toggle('hidden', !client || list.length > 0);
  if (client && !list.length) {
    $('#kg-machine-hint-text').textContent = owned.length
      ? 'Toutes les machines de ce client ont déjà une licence.'
      : "Aucune machine enregistrée pour ce client : ajoutez-la dans l'onglet";
  }
  paintKgMachineCode();
}

function paintKgMachineCode() {
  const client = kgClient();
  const code = $('#kg-machine').value;
  const dev = client ? S.devices.find((d) => d.client_id === client.id && d.code === code) : null;
  $('#kg-code').value = dev ? dev.code : '';
  $('#kg-label').value = dev ? (dev.label || '') : '';
}

function licenceClientDevices(l) {
  const byName = S.clients.find((c) => c.name === l.name && (!l.phone || !c.phone || c.phone === l.phone)) || S.clients.find((c) => c.name === l.name);
  return byName ? S.devices.filter((d) => d.client_id === byName.id) : [];
}

function paintKeygenTable() {
  const rows = S.keygen.list.map((l) => {
    const devs = licenceClientDevices(l);
    const licensed = devs.filter((d) => (l.machines || []).some((m) => String(m).toUpperCase() === String(d.code).toUpperCase())).length;
    const machinesCell = `${l.used}/${l.slots}`
      + (devs.length ? `<div class="mini" title="Appareils enregistrés pour ${esc(l.name)} : ${licensed} licencié(s) sur ${devs.length}">${devs.length} appareil${devs.length > 1 ? 's' : ''} du client — ${licensed} licencié${licensed > 1 ? 's' : ''}</div>` : '');
    return [
      `<b>${esc(l.name)}</b>${l.phone ? `<div class="mini">${esc(l.phone)}</div>` : ''}`,
      `<span class="badge gold">${esc(l.plan)}</span>`,
      machinesCell,
      esc(l.expires),
      l.revoked ? '<span class="badge bad">révoquée</span>' : l.trial ? '<span class="badge gold">évaluation</span>' : '<span class="badge ok">active</span>',
      `<button class="link" data-copykey="${esc(l.lid)}">Copier clé</button>
     <button class="link del" data-revoke="${esc(l.lid)}">Révoquer</button>
     <button class="link del" data-del="${esc(l.lid)}" title="Supprimer de la liste">✕</button>`
    ];
  });
  $('#kg-table').innerHTML = table(['Client', 'Formule', 'Machines', 'Expiration', 'Statut', 'Actions'], rows);
  $('#kg-empty').classList.toggle('hidden', rows.length > 0);
  $('#kg-table').querySelectorAll('[data-copykey]').forEach((b) => (b.onclick = () => {
    const l = S.keygen.list.find((x) => x.lid === b.dataset.copykey);
    if (l && l.lastKey) copy(l.lastKey); else toast('Aucune clé enregistrée pour cette licence', 'bad');
  }));
  $('#kg-table').querySelectorAll('[data-revoke]').forEach((b) => (b.onclick = () => revokeKey(b.dataset.revoke)));
  $('#kg-table').querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => deleteKey(b.dataset.del)));
}

function showKey(key, lid, info) {
  S.keygen.lastKey = key;
  S.keygen.lastLid = lid;
  $('#kg-key').value = key;
  $('#kg-info').innerHTML = info;
  $('#btn-kg-copy').disabled = false;
  $('#btn-kg-save').disabled = false;
}

async function createKey() {
  const client = kgClient();
  if (!client) {
    toast(S.clients.length ? 'Sélectionnez un client dans la liste' : 'Aucun client enregistré : créez-le dans l\'onglet Clients', 'bad');
    if (!S.clients.length) showView('clients');
    return;
  }
  const code = $('#kg-code').value.trim().toUpperCase();
  if (!code) { toast('Choisissez la machine du client dans la liste', 'bad'); return; }
  const btn = $('#btn-kg-create');
  btn.disabled = true;
  try {
    const months = Number($('#kg-months').value);
    const created = await window.sass.keygen.create({
      name: client.name, phone: client.phone || '', city: client.city || '',
      plan: $('#kg-plan').value, slots: Number($('#kg-slots').value) || 1,
      months: Number.isFinite(months) ? months : 12
    });
    const res = await window.sass.keygen.bind({ lid: created.lid, machine: code, label: $('#kg-label').value });
    showKey(res.key, created.lid,
      'Licence <b class="mono">' + esc(created.lid) + '</b> — ' + esc(client.name) + ' (' + esc(created.plan) + '). '
      + 'Machine <span class="mono">' + esc(code) + '</span>. Expire : ' + esc(res.licence.expires) + '.');
    toast('Clé émise pour ' + code);
    S.keygen.list = await window.sass.keygen.list();
    paintKeygenTable();
    $('#kg-machine').value = '';
    paintKgMachines();
  } catch (e) {
    toast(e.message, 'bad');
  } finally {
    btn.disabled = !(S.keygen.status && S.keygen.status.available);
  }
}

async function deleteKey(lid) {
  if (!confirm('Supprimer la licence ' + lid + ' de la liste ?\n\nC\'est définitif dans votre registre. Une clé déjà remise à un client reste valable sur son PC : pour la bloquer, utilisez plutôt « Révoquer ».')) return;
  try {
    await window.sass.keygen.remove(lid);
    toast('Licence supprimée de la liste');
    S.keygen.list = await window.sass.keygen.list();
    paintKeygenTable();
    paintKgMachines();
  } catch (e) { toast(e.message, 'bad'); }
}

async function revokeKey(lid) {
  if (!confirm('Révoquer la licence ' + lid + ' ?\n\nElle ne pourra plus être ré-émise ni rattachée à une machine.')) return;
  try {
    const res = await window.sass.keygen.revoke(lid);
    toast(res.note || 'Licence révoquée');
    S.keygen.list = await window.sass.keygen.list();
    paintKeygenTable();
    paintKgMachines();
  } catch (e) { toast(e.message, 'bad'); }
}

/* ---------- journal ---------- */

function renderLog() {
  const rows = S.logs.map((r) => [
    `<span class="mono">${dt(r.ts)}</span>`,
    `<span class="badge ${r.result === 'acces' || r.result === 'demarrage' ? 'ok' : r.result === 'bloque' ? 'bad' : 'neutral'}">${esc(r.result)}</span>`,
    `<span class="mono">${esc(r.code || '')}</span>`,
    esc(r.client_name || ''),
    esc(r.reason || '')
  ]);
  $('#log-table').innerHTML = table(['Horodatage', 'Type', 'Machine', 'Client', 'Détail'], rows)
    || '<tbody><tr><td class="mini">Journal vide</td></tr></tbody>';
}

/* ---------- licence ---------- */

function renderLicence() {
  const st = S.status;
  const l = st.licence || {};
  const c = l.customer || {};
  $('#lic-details').innerHTML = `<h3>Licence ${esc(l.lid || '')}</h3>
    <div class="kv">
      <b>Bénéficiaire</b><span>${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}</span>
      <b>Formule</b><span>${esc(l.plan)} — ${l.slots} machine(s) autorisée(s)</span>
      <b>Délivrée le</b><span>${esc(l.issued)}</span>
      <b>Valable jusqu'au</b><span>${esc(l.expires)}</span>
      <b>Fonctionnalités</b><span>${(l.features || []).map((f) => `<span class="badge gold">${esc(f)}</span>`).join(' ') || '—'}</span>
      <b>Emplacement</b><span>${esc(S.info && S.info.portable ? 'Application portable (dossier copiable)' : 'Installation classique')}</span>
      <b>Dossier de données</b><span class="mono tiny">${esc(st.dataDir)}</span>
      <b>Signature fabricant</b><span class="mono">${esc(st.vendorKey)}</span>
    </div>`;

  $('#lic-bindings').innerHTML = table(
    ['#', 'Code machine', 'Libellé', 'Attachée le', 'Ici ?'],
    (l.bindings || []).map((b, i) => [
      i + 1,
      `<span class="mono">${esc(b.machine)}</span>`,
      esc(b.label || ''),
      dt(b.at),
      b.machine === st.machineCode ? '<span class="badge ok">ce PC</span>' : b.machine === '*' ? '<span class="badge gold">toute machine</span>' : '<span class="badge neutral">autre</span>'
    ])
  );

  const sec = [];
  sec.push(['Clé Ed25519 vérifiée', '<span class="badge ok">oui</span>']);
  sec.push(['Scellement lié au PC', '<span class="badge ok">oui</span>']);
  if (st.degraded) sec.push(['Lecture matériel', '<span class="badge bad">dégradée</span>']);
  $('#lic-security').innerHTML = `<div class="kv">` + sec.map(([k, v]) => `<b>${esc(k)}</b><span>${v}</span>`).join('') + '</div>'
    + `<p class="mini mt10">Code machine de ce poste : <b class="mono">${esc(st.machineCode)}</b></p>`;

  $('#lic-bindings').innerHTML = $('#lic-bindings').innerHTML || '<tbody><tr><td class="mini">Aucune machine</td></tr></tbody>';
}

/* ---------- réglages ---------- */

async function renderSettings() {
  $('#s-company').value = (await window.sass.store.setting('company')) || (S.status.licence || {}).customer?.name || '';
  $('#s-support').value = (await window.sass.store.setting('support')) || '';
}

/* ---------- init ---------- */

async function boot() {
  try {
    S.info = await window.sass.app.info();
    S.status = await window.sass.licence.status();
    $('#boot').classList.add('hidden');
    if (!S.status.activated || !S.status.valid) {
      renderGate();
      if (S.status.activated && !S.status.valid) {
        $('#shell').classList.add('hidden');
      }
      return;
    }
    await enterShell();
  } catch (e) {
    $('#boot').textContent = 'Erreur au démarrage : ' + e.message;
  }
}

window.sass && window.sass.onLicenceChange((st) => {
  S.status = st;
  if (!st.valid) { renderGate(); toast('Licence vérifiée : accès bloqué', 'bad'); }
  else if ($('#shell').classList.contains('hidden')) { enterShell(); toast('Licence vérifiée : accès rétabli'); }
  else { paintChrome(); toast('Licence vérifiée : toujours valide'); }
});

window.sass && window.sass.factory.onProgress((p) => facLog(p.line, p.stream === 'err' ? 'err' : ''));
window.sass && window.sass.factory.onDone(onFactoryDone);

document.addEventListener('DOMContentLoaded', () => {
  $$('.tab').forEach((b) => (b.onclick = () => showView(b.dataset.view)));
  $('#btn-recheck').onclick = async () => {
    $('#btn-recheck').disabled = true;
    S.status = await window.sass.licence.refresh();
    $('#btn-recheck').disabled = false;
    if (!S.status.valid) { renderGate(); toast('Licence invalide', 'bad'); return; }
    paintChrome();
    renderLicence();
    toast('Contrôle effectué');
  };

  $('#btn-new-client').onclick = () => openClientForm(null);
  $('#btn-save-client').onclick = saveClient;
  $('#btn-cancel-client').onclick = () => $('#client-form').classList.add('hidden');
  $('#client-search').oninput = async (e) => {
    S.clients = await window.sass.store.clients(e.target.value);
    renderClients();
  };
  $('#btn-export-clients').onclick = () => exportCsv('clients');
  $('#btn-export-devices').onclick = () => exportCsv('devices');

  const devFilter = $('#device-filter');
  devFilter.oninput = () => { S.deviceClient = null; S.deviceQuery = devFilter.value; syncDeviceClear(); showDeviceResults(); renderDevices(); };
  $('#btn-clear-device-filter').onclick = clearDeviceSearch;
  devFilter.onfocus = showDeviceResults;
  devFilter.onblur = () => setTimeout(hideDeviceResults, 120);
  devFilter.onkeydown = (e) => {
    if (e.key === 'Escape') { hideDeviceResults(); devFilter.blur(); return; }
    if (e.key === 'Enter') {
      const c = S.clients.filter((x) => clientMatches(x, devFilter.value))[0];
      if (c) { e.preventDefault(); pickDeviceClient(c.id); }
    }
  };
  $('#btn-clear-device-client').onclick = clearDeviceSearch;
  $('#btn-new-device').onclick = openDeviceForm;
  $('#btn-save-device').onclick = attachDevices;
  $('#btn-cancel-device').onclick = () => {
    S.devicePending = [];
    $('#device-form').classList.add('hidden');
    $('#device-mask').classList.add('hidden');
  };
  $('#btn-more-device').onclick = showMoreMask;
  $('#btn-close-mask').onclick = () => $('#device-mask').classList.add('hidden');
  $('#btn-add-pending').onclick = addPendingMachine;
  $('#d-code').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addPendingMachine(); } };
  $('#d-label').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addPendingMachine(); } };

  $('#btn-refresh-log').onclick = async () => {
    S.logs = await window.sass.store.logs(Number($('#log-limit').value));
    renderLog();
  };
  $('#log-limit').onchange = $('#btn-refresh-log').onclick;

  $('#btn-copy-code').onclick = () => copy(S.status.machineCode);
  $('#btn-open-dir').onclick = () => window.sass.app.openDir();
  $('#btn-replace-key').onclick = () => {
    const k = prompt('Collez la nouvelle clé SASSO1…');
    if (k) doReplace(k);
  };
  $('#btn-deactivate').onclick = async () => {
    if (!confirm('Retirer la licence de ce PC ? Il faudra une nouvelle clé pour le réutiliser.')) return;
    await window.sass.licence.deactivate();
    location.reload();
  };

  $('#btn-save-settings').onclick = async () => {
    await window.sass.store.setSetting('company', $('#s-company').value);
    await window.sass.store.setSetting('support', $('#s-support').value);
    toast('Réglages enregistrés');
  };
  $('#btn-reset').onclick = async () => {
    if (!confirm('Effacer TOUS les clients et appareils de ce PC ? Cette action est définitive.')) return;
    for (const c of S.clients) await window.sass.store.deleteClient(c.id);
    S.clients = []; S.devices = []; S.logs = await window.sass.store.logs(80);
    S.stats = (await window.sass.store.stats()).stats;
    toast('Données effacées');
    showView('dash');
  };

  /* usine */
  $('#btn-fac-pick').onclick = async () => {
    const dir = await window.sass.factory.pickInput();
    if (dir) {
      $('#fac-input').value = dir;
      if (!$('#fac-name').value) {
        const base = dir.split(/[\\/]/).pop();
        $('#fac-name').value = base.charAt(0).toUpperCase() + base.slice(1);
      }
    }
  };
  $('#btn-fac-root').onclick = async () => { await window.sass.factory.pickRoot(); renderFactory(); };
  $('#btn-fac-build').onclick = startBuild;
  $('#btn-fac-cancel').onclick = async () => { await window.sass.factory.cancel(); toast('Annulation demandée'); };
  $('#btn-fac-open').onclick = () => window.sass.factory.openDist(S.factory.dist);

  /* emission */
  const kgSearch = $('#kg-client-search');
  kgSearch.oninput = () => { S.keygen.clientId = null; showKgClientResults(); paintKgClientInfo(); paintKgMachines(); };
  kgSearch.onfocus = showKgClientResults;
  kgSearch.onblur = () => setTimeout(hideKgClientResults, 120);
  kgSearch.onkeydown = (e) => {
    if (e.key === 'Escape') { hideKgClientResults(); kgSearch.blur(); return; }
    if (e.key === 'Enter') {
      const c = S.clients.filter((x) => clientMatches(x, kgSearch.value))[0];
      if (c) { e.preventDefault(); pickKgClient(c.id); }
    }
  };
  $('#kg-machine').onchange = paintKgMachineCode;
  $('#btn-kg-devices').onclick = () => showView('devices');
  $('#btn-kg-create').onclick = createKey;
  $('#btn-kg-copy').onclick = () => copy(S.keygen.lastKey);
  $('#btn-kg-save').onclick = async () => {
    const res = await window.sass.keygen.saveKey({ key: S.keygen.lastKey, lid: S.keygen.lastLid });
    if (res.saved) toast('Clé enregistrée : ' + res.file);
  };
});

async function doReplace(key) {
  const res = await window.sass.licence.activate(key);
  if (!res.ok) return toast(res.message, 'bad');
  S.status = res.status;
  toast('Nouvelle licence appliquée');
  paintChrome();
  renderLicence();
}

async function exportCsv(kind) {
  const res = await window.sass.store.export(kind);
  if (res.saved) toast('Exporté : ' + res.file);
}

boot();
