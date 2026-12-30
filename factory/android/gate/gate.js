(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var PLANS = { Standard: 1, Pro: 2, Business: 3, Entreprise: 4 };
  var DAY = 86400000;
  var pub = null;
  var CODE = '';
  var STATE = {};

  function bytesFromB64(str) {
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function unb64u(s) {
    var t = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    return bytesFromB64(t);
  }

  function pemRaw(pem) {
    var b64 = String(pem || '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    var der = bytesFromB64(b64);
    return der.slice(der.length - 32);
  }

  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(function (k) {
        return JSON.stringify(k) + ':' + canonical(value[k]);
      }).join(',') + '}';
    }
    return JSON.stringify(value === undefined ? null : value);
  }

  function frDate(ts) {
    return ts ? new Date(ts).toLocaleDateString('fr-FR') : '';
  }

  function checkPayload(p) {
    var errors = [];
    if (!p || typeof p !== 'object') return ['Contenu vide.'];
    if (p.v !== 1) errors.push('Version de licence non supportée.');
    if (!p.lid || !/^SO-[A-Z0-9-]{4,}$/.test(p.lid)) errors.push('Identifiant de licence manquant.');
    if (!p.customer || !p.customer.name) errors.push('Nom du client manquant.');
    if (!PLANS[p.plan]) errors.push('Formule inconnue.');
    if (!Number.isInteger(p.slots) || p.slots < 1 || p.slots > 16) errors.push('Nombre de machines invalide.');
    if (!Array.isArray(p.bindings) || !p.bindings.length) errors.push('Aucune machine attachée à cette clé.');
    if (!Number.isInteger(p.issued)) errors.push("Date d'émission manquante.");
    if (p.expires !== null && !Number.isInteger(p.expires)) errors.push("Date d'expiration invalide.");
    return errors;
  }

  function verifyKey(key) {
    var parts = String(key || '').trim().replace(/\s+/g, '').split('.');
    if (parts.length !== 3 || parts[0] !== 'SASSO1') {
      return { ok: false, message: 'Clé illisible : elle doit commencer par SASSO1.' };
    }
    var payload;
    var sig;
    try {
      payload = JSON.parse(new TextDecoder('utf-8').decode(unb64u(parts[1])));
      sig = unb64u(parts[2]);
    } catch (e) {
      return { ok: false, message: 'Signature illisible : clé corrompue.' };
    }
    if (!pub) return { ok: false, message: 'Clé publique du fabricant absente.' };
    var msg = new TextEncoder().encode(canonical(payload));
    var valid = false;
    try {
      valid = nacl.sign.detached.verify(msg, sig, pub);
    } catch (e) {
      return { ok: false, message: 'Signature illisible : clé corrompue.' };
    }
    if (!valid) return { ok: false, message: 'Signature invalide : clé modifiée ou non émise par SassOmar.' };
    var problems = checkPayload(payload);
    if (problems.length) return { ok: false, message: problems.join(' ') };
    return { ok: true, payload: payload };
  }

  function loadState() {
    try { return JSON.parse(window.SassNative.readState() || '{}'); } catch (e) { return {}; }
  }

  function saveState() {
    try { window.SassNative.writeState(JSON.stringify(STATE)); } catch (e) { /* ignore */ }
  }

  function evaluate(key) {
    var verified = verifyKey(key);
    if (!verified.ok) return { ok: false, message: verified.message };
    var p = verified.payload;
    var list = p.bindings || [];
    var binding = list.filter(function (b) { return String(b.machine).toUpperCase() === CODE; })[0]
      || list.filter(function (b) { return b.machine === '*'; })[0] || null;
    if (!binding) return { ok: false, message: 'Cette machine ne fait pas partie de la licence. Code machine : ' + CODE };
    var now = Date.now();
    var last = Number(STATE.lastRun) || 0;
    var eff = now + DAY < last ? last : now;
    if (p.expires && eff > p.expires) {
      return { ok: false, expired: true, message: 'Licence expirée le ' + frDate(p.expires) + '.' };
    }
    var trial = list.some(function (b) { return b.machine === '*'; });
    var machines = list.filter(function (b) { return b.machine !== '*'; }).map(function (b) {
      return { code: b.machine, label: b.label || '' };
    });
    var slots = Number(p.slots) || 0;
    return {
      ok: true,
      payload: p,
      summary: {
        valid: true,
        lid: p.lid || '',
        plan: p.plan || '',
        customer: (p.customer && p.customer.name) || '',
        expires: p.expires ? frDate(p.expires) : 'Duree illimitee',
        daysLeft: p.expires ? Math.ceil((p.expires - eff) / DAY) : null,
        slots: slots,
        used: machines.length,
        remaining: Math.max(0, slots - machines.length),
        trial: trial,
        machines: machines
      }
    };
  }

  function touchClock() {
    STATE.lastRun = Math.max(Date.now(), Number(STATE.lastRun) || 0);
    saveState();
  }

  function showAlert(msg) {
    var el = $('#alert');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function launch(res) {
    $('#lic-bar').className = 'lic-bar ok';
    $('#lic-bar').textContent = 'Licence valide — ouverture de l\'application…';
    $('#boot').classList.add('hidden');
    $('#gate').classList.add('hidden');
    window.SassNative.openApp(JSON.stringify(res.summary));
  }

  function activate() {
    var key = String($('#key-input').value || '').trim();
    $('#alert').classList.add('hidden');
    if (!key) { showAlert('Collez la clé de licence reçue.'); return; }
    var res = evaluate(key);
    if (!res.ok) { showAlert(res.message); return; }
    STATE.licence = key;
    touchClock();
    $('#btn-activate').disabled = true;
    launch(res);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }

  function boot() {
    var info = {};
    try { info = JSON.parse(window.SassNative.appInfo() || '{}'); } catch (e) { /* ignore */ }
    var product = info.product || 'Application';
    $('#brand-name').textContent = product;
    $('#brand-mark').textContent = product.trim().charAt(0).toUpperCase() || 'A';
    $('#gate-version').textContent = 'Version ' + (info.version || '?') + ' — Android';
    document.title = product + ' — Activation';

    try { pub = pemRaw(window.__SASS_PUB && window.__SASS_PUB.publicKeyPem); } catch (e) { pub = null; }
    CODE = window.SassNative.deviceCode();
    $('#mcode').textContent = CODE;
    STATE = loadState();

    $('#btn-copy').onclick = function () { copyText(CODE); };
    $('#btn-paste').onclick = function () {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (t) {
          if (t) $('#key-input').value = t;
        }).catch(function () { $('#key-input').focus(); });
      } else {
        $('#key-input').focus();
      }
    };
    $('#btn-activate').onclick = activate;

    if (STATE.licence) {
      var res = evaluate(STATE.licence);
      touchClock();
      if (res.ok) { launch(res); return; }
      $('#lic-bar').className = 'lic-bar warn';
      $('#lic-bar').textContent = 'Licence non valable sur cet appareil';
      $('#boot').classList.add('hidden');
      $('#gate').classList.remove('hidden');
      showAlert(res.message);
      if (res.expired) $('#lock').classList.remove('hidden');
      return;
    }

    $('#lic-bar').textContent = 'Application sous licence — première activation';
    $('#boot').classList.add('hidden');
    $('#gate').classList.remove('hidden');
  }

  boot();
})();
