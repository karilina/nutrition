// Ühised kasutajaliidese abid. Kõik kasutaja- ja välisandmed lähevad lehele läbi esc().
import { esc, fmt } from '../util.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export { esc };

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

export const macroHtml = m => `<div class="macros"><span class="k"><b>${fmt(m.kcal, 0)}</b> kcal</span><span class="p">V <b>${fmt(m.p)}</b></span><span class="f">R <b>${fmt(m.f)}</b></span><span class="c">S <b>${fmt(m.c)}</b></span></div>`;

export const barcodeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6v12M8 6v12M11 6v12M15 6v12M18 6v12M20 6v12"/></svg>';

/* ---- Alt avanev aken ---- */
let onCloseFn = null;
export function openSheet(html, { onClose } = {}) {
  closeSheet();
  const sheet = $('#sheet');
  sheet.innerHTML = html;
  $('#sheet-bg').classList.add('open');
  onCloseFn = onClose || null;
  $$('[data-close]', sheet).forEach(b => b.addEventListener('click', () => closeSheet()));
  return sheet;
}
export function closeSheet() {
  const fn = onCloseFn; onCloseFn = null;
  $('#sheet-bg').classList.remove('open');
  $('#sheet').innerHTML = '';
  if (fn) fn();
}
export const sheetOpen = () => $('#sheet-bg').classList.contains('open');

export function initSheet() {
  $('#sheet-bg').addEventListener('click', e => { if (e.target.id === 'sheet-bg') closeSheet(); });
}

export const errorNote = msg => `<div class="note err">${esc(msg)}</div>`;
