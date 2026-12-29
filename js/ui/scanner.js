// Ribakoodi skanner ja „leia või loo toode koodi järgi“
/* global Html5Qrcode, Html5QrcodeSupportedFormats */
import { $, esc, openSheet, closeSheet } from './dom.js';
import { cfg, products } from '../app.js';
import { findByBarcode } from '../models/products.js';
import { offLookup } from '../off.js';
import { openProductForm, openProductCard } from './products-view.js';

let scanner = null;

async function stopScanner() {
  const s = scanner; scanner = null;
  if (!s) return;
  try { if (s.isScanning) await s.stop(); } catch { /* juba peatatud */ }
  try { s.clear(); } catch { /* ignoreeri */ }
}

export function openScanner(onCode, title = 'Skanni ribakood') {
  let done = false;
  const handle = async code => {
    code = String(code || '').trim();
    if (!code || done) return;
    done = true;
    if (navigator.vibrate) navigator.vibrate(60);
    await stopScanner();
    closeSheet();
    onCode(code);
  };
  const sheet = openSheet(`
    <h2>${esc(title)}</h2>
    <div id="reader"></div>
    <div class="hint">Suuna kaamera ribakoodile ja hoia hetk paigal.</div>
    <div class="row"><input id="manual-code" inputmode="numeric" placeholder="…või sisesta kood käsitsi" autocomplete="off"><button class="btn" id="manual-go">OK</button></div>
    <div class="actions"><span class="spacer"></span><button class="btn" data-close>Sulge</button></div>`,
  { onClose: stopScanner });
  $('#manual-go', sheet).addEventListener('click', () => handle($('#manual-code', sheet).value));
  $('#manual-code', sheet).addEventListener('keydown', e => { if (e.key === 'Enter') handle(e.target.value); });

  if (typeof Html5Qrcode === 'undefined') {
    $('#reader').innerHTML = '<div class="note err">Skanneri teek ei laadinud. Sisesta kood käsitsi.</div>';
    return;
  }
  const F = Html5QrcodeSupportedFormats;
  const s = scanner = new Html5Qrcode('reader', {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.QR_CODE],
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false,
  });
  s.start({ facingMode: 'environment' },
    { fps: 12, qrbox: (w, h) => ({ width: Math.max(120, Math.floor(Math.min(w * 0.85, 340))), height: Math.max(80, Math.floor(Math.min(h * 0.5, 170))) }) },
    txt => handle(txt), () => {})
    .catch(e => {
      if (scanner !== s) return;
      const r = $('#reader');
      if (r) r.innerHTML = `<div class="note err">Kaamerat ei saanud avada. Luba kaamera brauseri seadetes või sisesta kood käsitsi.<br><small>${esc(e?.message || e)}</small></div>`;
    });
}

// Leia toode koodi järgi; kui pole, ava uue toote vorm (vajadusel Open Food Factsi andmetega)
export async function resolveCode(code, then) {
  const existing = findByBarcode(products(), code);
  if (existing) return then(existing, false);
  let prefill = null;
  let note = 'Seda toodet sinu nimekirjas veel pole. Lisa nimetus ja toiteväärtus pakendilt.';
  if (cfg.off && /^\d{6,14}$/.test(code)) {
    openSheet('<div class="loading">Otsin Open Food Factsist…</div>');
    prefill = await offLookup(code);
    closeSheet();
    if (prefill) note = 'Leidsin Open Food Factsist. <b>Kontrolli andmeid pakendilt</b> ja salvesta.';
  }
  openProductForm(null, { barcode: code, prefill, note, onSaved: item => then(item, true) });
}

// Alumise menüü „Skanni“: näita toodet või lisa uus
export function scanLookup() {
  openScanner(code => resolveCode(code, (p, isNew) => {
    if (!isNew) openProductCard(p, { note: 'Toode on sinu nimekirjas.' });
  }));
}
