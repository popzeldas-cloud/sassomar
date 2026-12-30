'use strict';
const KEY = 'memo.notes.v1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let notes = load();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(notes)); }

function render() {
  $('#count').textContent = notes.length + (notes.length > 1 ? ' notes' : ' note');
  $('#list').innerHTML = notes.map((n) => `
    <article class="note">
      <div class="note-head"><strong>${esc(n.title)}</strong>
        <button class="del" data-del="${n.id}" title="Supprimer">✕</button></div>
      <p>${esc(n.body)}</p>
      <time>${new Date(n.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</time>
    </article>`).join('');
  $('#empty').classList.toggle('hidden', notes.length > 0);
}

$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('#title').value.trim();
  const body = $('#body').value.trim();
  if (!title || !body) return;
  notes.unshift({ id: uid(), title, body, at: Date.now() });
  save();
  $('#form').reset();
  $('#title').focus();
  render();
});

$('#clear').addEventListener('click', () => {
  if (!notes.length) return;
  notes = [];
  save();
  render();
});

$('#list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  notes = notes.filter((n) => n.id !== b.dataset.del);
  save();
  render();
});

render();
