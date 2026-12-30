'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const KEY_STORE = 'murasil.gemini.key';
  const MODEL_STORE = 'murasil.gemini.model';
  const DEFAULT_MODEL = 'gemini-3.8-flash';
  const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  function apiUrl(model) { return API_BASE + '/' + encodeURIComponent(model) + ':generateContent'; }
  function getModel() {
    const sel = $('#f-model');
    return (sel && sel.value) || DEFAULT_MODEL;
  }

  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 4500);
  }

  function getKey() {
    try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; }
  }
  function paintKeyState() {
    const has = Boolean(getKey());
    const el = $('#key-state');
    el.textContent = has ? 'Clé Gemini : configurée' : 'Clé Gemini : non configurée';
    el.classList.toggle('ok', has);
  }

  function buildPrompt(f) {
    const lang = f.lang === 'ar' ? 'arabe (العربية)' : 'français';
    return [
      'Tu es un assistant de rédaction administrative. Rédige un courrier administratif complet, prêt à envoyer.',
      'Langue de sortie : ' + lang + '.',
      'Type de courrier : ' + f.type + '. Ton : ' + f.tone + '.',
      'Expéditeur (structure/service) : ' + (f.from || 'non précisé') + '.',
      'Destinataire : ' + (f.to || 'non précisé') + '.',
      'Objet : ' + (f.subject || 'non précisé') + '.',
      'Consignes et contexte : ' + (f.notes || 'aucune') + '.',
      'Structure attendue : en-tête (expéditeur, lieu et date), objet, formule d’appel, corps développé et argumenté, formule de politesse administrative, signature.',
      'Réponds UNIQUEMENT avec le texte du courrier, sans commentaire ni balise Markdown.'
    ].join('\n');
  }

  async function generate() {
    const key = getKey();
    if (!key) { toast('Enregistrez d’abord votre clé API Gemini.', 'bad'); return; }
    const f = {
      from: $('#f-from').value.trim(), to: $('#f-to').value.trim(), subject: $('#f-subject').value.trim(),
      type: $('#f-type').value, lang: $('#f-lang').value, tone: $('#f-tone').value, notes: $('#f-notes').value.trim()
    };
    if (!f.subject && !f.notes) { toast('Précisez au moins l’objet ou des consignes.', 'bad'); return; }
    const btn = $('#btn-generate');
    btn.disabled = true;
    $('#gen-status').textContent = 'Génération en cours…';
    try {
      const res = await fetch(apiUrl(getModel()) + '?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildPrompt(f) }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        })
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error((data.error && data.error.message) || ('Erreur API ' + res.status));
      const text = ((data.candidates || [])[0] || {}).content;
      const out = text && text.parts && text.parts.map((p) => p.text || '').join('').trim();
      if (!out) throw new Error('Réponse vide du modèle.');
      renderLetter(out, f.lang);
      $('#gen-status').textContent = 'Courrier généré.';
      toast('Courrier généré', 'ok');
    } catch (e) {
      $('#gen-status').textContent = '';
      toast(e.message || 'Échec de la génération', 'bad');
    } finally {
      btn.disabled = false;
    }
  }

  function renderLetter(text, lang) {
    const el = $('#letter');
    el.textContent = text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
    el.classList.toggle('rtl', lang === 'ar');
    el.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    ['#btn-pdf', '#btn-doc', '#btn-copy'].forEach((s) => { $(s).disabled = false; });
  }

  function letterText() { return $('#letter').innerText || ''; }
  function isRtl() { return $('#letter').classList.contains('rtl'); }
  function fileName(ext) {
    const base = ($('#f-subject').value.trim() || 'courrier').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 50);
    return base + '.' + ext;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function exportPdf() {
    if (!window.html2pdf) { toast('Librairie PDF indisponible.', 'bad'); return; }
    const src = $('#letter');
    const clone = src.cloneNode(true);
    clone.removeAttribute('contenteditable');
    clone.style.width = '170mm';
    clone.style.boxSizing = 'border-box';
    const opt = {
      margin: [12, 12, 12, 12],
      filename: fileName('pdf'),
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    toast('Préparation du PDF…');
    window.html2pdf().set(opt).from(clone).save()
      .then(() => toast('PDF exporté', 'ok'))
      .catch((e) => toast('Échec PDF : ' + (e.message || e), 'bad'));
  }

  function exportDoc() {
    const rtl = isRtl();
    const body = letterText().replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>');
    const html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">'
      + '<head><meta charset="utf-8"><style>body{font-family:"Times New Roman",serif;font-size:12pt;line-height:1.6;}'
      + '.rtl{direction:rtl;text-align:right;font-family:"Traditional Arabic","Times New Roman",serif;font-size:14pt;}</style></head>'
      + '<body><div class="' + (rtl ? 'rtl' : '') + '">' + body + '</div></body></html>';
    download(new Blob(['\ufeff', html], { type: 'application/msword' }), fileName('doc'));
    toast('DOC exporté', 'ok');
  }

  async function copyLetter() {
    try { await navigator.clipboard.writeText(letterText()); toast('Texte copié', 'ok'); }
    catch (e) { toast('Copie impossible : sélectionnez le texte manuellement.', 'bad'); }
  }

  function paintLicence() {
    const el = $('#lic-bar');
    if (!el) return;
    const lic = window.__sassLicence;
    el.textContent = '';
    if (!lic || !lic.lid) {
      el.textContent = 'Licence : informations indisponibles.';
      return;
    }
    const add = (text, tag) => {
      const node = document.createElement(tag || 'span');
      node.textContent = text;
      el.appendChild(node);
    };
    const plural = (n, word) => n + ' ' + word + (n > 1 ? 's' : '');
    add('Licence ');
    add(lic.lid, 'b');
    add(' · ' + lic.plan + ' · Machines : ');
    add(lic.used + ' / ' + lic.slots, 'b');
    add(' — ');
    if (lic.trial) add('évaluation', 'b');
    else if (lic.remaining > 0) add(plural(lic.remaining, 'machine restante'), 'b');
    else add('aucune machine restante');
    add(' · Expire : ' + (lic.expires || 'durée illimitée'));
    if (lic.machines && lic.machines.length) {
      add(' · PC liés : ' + lic.machines.map((m) => m.code + (m.label ? ' (' + m.label + ')' : '')).join(', '));
    }
    if (lic.remaining > 0 && !lic.trial) {
      add(' · Pour activer un autre PC, envoyez son code machine à votre fournisseur.');
    }
  }

  async function loadModels() {
    const key = getKey();
    const status = $('#model-status');
    if (!key) { toast('Enregistrez d’abord votre clé API Gemini.', 'bad'); return; }
    status.textContent = 'Chargement des modèles…';
    try {
      const res = await fetch(API_BASE + '?key=' + encodeURIComponent(key) + '&pageSize=200');
      const data = await res.json();
      if (!res.ok || data.error) throw new Error((data.error && data.error.message) || ('Erreur API ' + res.status));
      const models = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean)
        .sort();
      if (!models.length) throw new Error('Aucun modèle disponible pour cette clé.');
      const sel = $('#f-model');
      const prev = getModel();
      sel.innerHTML = '';
      models.forEach((name) => {
        const o = document.createElement('option');
        o.value = name; o.textContent = name;
        sel.appendChild(o);
      });
      const pick = models.includes(prev) ? prev : (models.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : models[0]);
      sel.value = pick;
      try { localStorage.setItem(MODEL_STORE, pick); } catch (e) {}
      status.textContent = models.length + ' modèles disponibles.';
      toast('Liste des modèles mise à jour', 'ok');
    } catch (e) {
      status.textContent = '';
      toast(e.message || 'Échec du chargement des modèles', 'bad');
    }
  }

  window.addEventListener('sass:licence', paintLicence);

  document.addEventListener('DOMContentLoaded', function () {
    paintLicence();
    $('#api-key').value = getKey();
    paintKeyState();
    try {
      const saved = localStorage.getItem(MODEL_STORE);
      if (saved) {
        const sel = $('#f-model');
        if (![].some.call(sel.options, (o) => o.value === saved)) {
          const o = document.createElement('option'); o.value = saved; o.textContent = saved; sel.appendChild(o);
        }
        sel.value = saved;
      }
    } catch (e) {}
    $('#f-model').addEventListener('change', function () {
      try { localStorage.setItem(MODEL_STORE, this.value); } catch (e) {}
    });
    $('#btn-models').addEventListener('click', loadModels);
    $('#btn-save-key').addEventListener('click', function () {
      const v = $('#api-key').value.trim();
      if (!v) { toast('Collez une clé avant d’enregistrer.', 'bad'); return; }
      try { localStorage.setItem(KEY_STORE, v); } catch (e) { toast('Stockage local indisponible.', 'bad'); return; }
      paintKeyState(); toast('Clé enregistrée sur ce PC', 'ok');
    });
    $('#btn-clear-key').addEventListener('click', function () {
      try { localStorage.removeItem(KEY_STORE); } catch (e) {}
      $('#api-key').value = ''; paintKeyState(); toast('Clé effacée');
    });
    $('#btn-generate').addEventListener('click', generate);
    $('#btn-pdf').addEventListener('click', exportPdf);
    $('#btn-doc').addEventListener('click', exportDoc);
    $('#btn-copy').addEventListener('click', copyLetter);
  });
})();
