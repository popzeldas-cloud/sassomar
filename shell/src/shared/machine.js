'use strict';
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');

const CORE_FACTORS = ['guid', 'bios', 'board', 'cpu', 'disk'];
const CORE_CRITICAL = ['guid', 'bios'];
const MIN_CORE_MATCH = 3;

const PS = [
  '$ErrorActionPreference="SilentlyContinue";',
  '$g=(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Cryptography").MachineGuid;',
  '$b=(Get-CimInstance Win32_ComputerSystemProduct).UUID;',
  '$m=(Get-CimInstance Win32_BaseBoard).SerialNumber;',
  '$c=(Get-CimInstance Win32_Processor).ProcessorId;',
  '$d=(Get-CimInstance Win32_DiskDrive | Select-Object -First 1).SerialNumber;',
  '$v=([System.IO.DriveInfo]::new("C:")).VolumeSerialNumber;',
  '$o=[System.Environment]::OSVersion.Version.Build;',
  '[Console]::Out.Write((@{guid=$g;bios=$b;board=$m;cpu=$c;disk=$d;vol=$v;build=$o;host=$env:COMPUTERNAME;user=$env:USERNAME}|ConvertTo-Json -Compress))'
].join(' ');

function normalize(value) {
  return String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

function hashFactors(factors, only) {
  const parts = (only || CORE_FACTORS).map((k) => normalize(factors[k])).filter(Boolean);
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex');
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function machineCode(factors) {
  const hex = hashFactors(factors) + hashFactors(factors, ['bios', 'board', 'cpu']);
  const chars = [];
  for (let i = 0; i < 16; i += 1) {
    chars.push(ALPHABET[parseInt(hex.slice(i * 5, i * 5 + 5), 16) % ALPHABET.length]);
  }
  return chars.join('').match(/.{4}/g).join('-');
}

let cache = null;

function readFactors() {
  return new Promise((resolve) => {
    if (cache) return resolve(cache);
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS],
      { windowsHide: true, timeout: 15000, maxBuffer: 1 << 20 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        try {
          const raw = JSON.parse(stdout.trim());
          const factors = {};
          for (const key of Object.keys(raw)) factors[key] = normalize(raw[key]);
          factors.host = String(raw.host || '').slice(0, 60);
          factors.user = String(raw.user || '').slice(0, 60);
          factors.build = String(raw.build || '');
          factors.code = machineCode(factors);
          cache = factors;
          resolve(factors);
        } catch {
          resolve(null);
        }
      }
    );
  });
}

function diffFactors(stored, current) {
  let matched = 0;
  const changed = [];
  for (const key of CORE_FACTORS) {
    const a = normalize(stored[key]);
    const b = normalize(current[key]);
    if (!a || !b) continue;
    if (a === b) matched += 1;
    else changed.push(key);
  }
  const criticalOk = CORE_CRITICAL.every((key) => {
    const a = normalize(stored[key]);
    return !a || a === normalize(current[key]);
  });
  return { matched, changed, criticalOk, ok: criticalOk && matched >= MIN_CORE_MATCH };
}

module.exports = { readFactors, diffFactors };
