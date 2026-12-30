'use strict';
const $ = (s) => document.querySelector(s);
const KEY = 'facturo.invoices.v1';
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Number(n || 0).toLocaleString('fr-FR') + ' DA';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let invoices = load();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(invoices)); }

function render() {
  const total = invoices.reduce((s, i) => s + Number(i.amount || 0), 0);
  const paid = invoices.filter((i) => i.paid).reduce((s, i) => s + Number(i.amount || 0), 0);
  $('#stats').innerHTML = `
    <div class="stat accent"><span>Total facturé</span><strong>${money(total)}</strong></div>
    <div class="stat"><span>Encaissé</span><strong>${money(paid)}</strong></div>
    <div class="stat"><span>En attente</span><strong>${money(total - paid)}</strong></div>
    <div class="stat"><span>Factures</span><strong>${invoices.length}</strong></div>`;
  $('#count').textContent = '(' + invoices.length + ')';
  const rows = [...invoices].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  $('#rows').innerHTML = rows.map((i) => `
    <tr>
      <td>${esc(i.client)}</td>
      <td>${esc(i.label)}</td>
      <td>${esc(i.date)}</td>
      <td class="num">${money(i.amount)}</td>
      <td><span class="badge ${i.paid ? 'ok' : 'warn'}">${i.paid ? 'Payée' : 'En attente'}</span></td>
      <td>
        <button class="link" data-toggle="${i.id}">${i.paid ? 'Impayée' : 'Encaisser'}</button>
        <button class="link del" data-del="${i.id}">Suppr.</button>
      </td>
    </tr>`).join('');
  $('#empty').classList.toggle('hidden', invoices.length > 0);
}

$('#f-date').value = new Date().toISOString().slice(0, 10);

$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const client = $('#f-client').value.trim();
  const label = $('#f-label').value.trim();
  const amount = Number($('#f-amount').value);
  const date = $('#f-date').value;
  if (!client || !label || !date || !(amount >= 0)) return;
  invoices.push({ id: uid(), client, label, amount, date, paid: false });
  save();
  $('#f-client').value = '';
  $('#f-label').value = '';
  $('#f-amount').value = '';
  $('#f-client').focus();
  render();
});

$('#btn-reset').addEventListener('click', () => {
  $('#form').reset();
  $('#f-date').value = new Date().toISOString().slice(0, 10);
});

$('#rows').addEventListener('click', (e) => {
  const t = e.target.closest('[data-toggle]');
  const d = e.target.closest('[data-del]');
  if (t) {
    const inv = invoices.find((i) => i.id === t.dataset.toggle);
    if (inv) { inv.paid = !inv.paid; save(); render(); }
  } else if (d) {
    invoices = invoices.filter((i) => i.id !== d.dataset.del);
    save(); render();
  }
});

render();
