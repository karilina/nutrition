// Puhtad abifunktsioonid: ei puuduta lehte ega võrku, seega on kergesti testitavad.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Otsing ei sõltu täppidest ega suurtähtedest: õ→o, ä→a, ü→u, й→и jne
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Arv tekstist; lubab koma. Tühi või vigane → null
export function num(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export const fmt = (n, d = 1) => (n == null || !Number.isFinite(n)) ? '–' : n.toLocaleString('et-EE', { maximumFractionDigits: d });
export const fmtIn = n => (n == null || n === '') ? '' : String(n).replace('.', ',');

export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Ribakoodi võrdlemiseks: eesnullid ei loe (UPC-A vs EAN-13)
export const normCode = s => { const t = String(s ?? '').trim(); return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t; };

export function matches(q, ...fields) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const hay = norm(fields.join(' '));
  return words.every(w => hay.includes(w));
}

export const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'et', { sensitivity: 'base' });

export const clone = x => JSON.parse(JSON.stringify(x));

/* ---- Kuupäevad: alati seadme kohaliku aja järgi, mitte UTC ---- */
const pad = n => String(n).padStart(2, '0');
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // keskpäev: suveaja vahetus ei nihuta päeva
}
export function addDays(key, n) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export const monthOf = key => key.slice(0, 7); // "2026-12-29" → "2026-12"

/* ---- base64 ↔ UTF-8 (GitHub API annab failid base64-na) ---- */
export function b64ToUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
export function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
