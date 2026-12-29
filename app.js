"use strict";
/* ============ Abifunktsioonid ============ */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// otsing ei sõltu täppidest ega suurtähtedest: õ→o, ä→a, ü→u, й→и jne
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const num = v => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
const fmt = (n, d = 1) => (n == null || !Number.isFinite(n)) ? '–' : n.toLocaleString('et-EE', {maximumFractionDigits: d});
const fmtIn = n => (n == null || n === '') ? '' : String(n).replace('.', ',');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const normCode = s => { const t = String(s ?? '').trim(); return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t; };
const KINDS = ['products', 'recipes'];
const MAC = ['kcal', 'p', 'f', 'c'];

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ============ Seaded ja olek ============ */
function defaultOwner() { const h = location.hostname; return h.endsWith('.github.io') ? h.split('.')[0] : ''; }
const cfg = Object.assign({ owner: defaultOwner(), repo: 'nutrition-data', token: '', off: true }, LS.get('cfg', {}));
function saveCfg() { LS.set('cfg', cfg); }

// Kohalik koopia on ainult vahemälu kiireks avamiseks ja võrguta kasutamiseks.
// Päris andmed on GitHubis.
const state = {
  products: LS.get('cache.products', []),
  recipes: LS.get('cache.recipes', []),
  sha: LS.get('cache.sha', { products: null, recipes: null }),
  pending: LS.get('pending', { products: [], recipes: [] }),
};
let lastError = null, loading = false;
const flushing = { products: false, recipes: false };
const flushTimers = {};

function persist() {
  LS.set('cache.products', state.products);
  LS.set('cache.recipes', state.recipes);
  LS.set('cache.sha', state.sha);
  LS.set('pending', state.pending);
}

/* Iga muudatus on operatsioon (lisa/muuda või kustuta). Need on korduvrakendatavad,
   seega saab neid konflikti korral uuesti GitHubi värskele versioonile peale panna. */
function applyOp(items, op) {
  if (op.op === 'upsert') {
    const i = items.findIndex(x => x.id === op.item.id);
    if (i >= 0) items[i] = op.item; else items.push(op.item);
  } else if (op.op === 'delete') {
    const i = items.findIndex(x => x.id === op.id);
    if (i >= 0) items.splice(i, 1);
  }
  return items;
}
function change(kind, op, msg) {
  op.msg = msg;
  applyOp(state[kind], op);
  state.pending[kind].push(op);
  persist(); renderLists(); updateStatus();
  scheduleFlush(kind);
}

/* ============ GitHub ============ */
class GhError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const ghReady = () => !!(cfg.owner && cfg.repo && cfg.token);

async function gh(path, opts = {}) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`;
  const headers = { 'Accept': opts.accept || 'application/vnd.github+json', 'Authorization': `Bearer ${cfg.token}` };
  if (opts.body) headers['Content-Type'] = 'application/json';
  const r = await fetch(url, { method: opts.method || 'GET', body: opts.body, headers, cache: 'no-store' });
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).message || ''; } catch {}
    throw new GhError(r.status, m || ('HTTP ' + r.status));
  }
  if (opts.raw) return r.text();
  return r.status === 204 ? null : r.json();
}
function b64ToUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function utf8ToB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
async function ghGetFile(kind) {
  let j;
  try { j = await gh(`/contents/${kind}.json`); }
  catch (e) { if (e.status === 404) return { items: [], sha: null }; throw e; } // faili veel pole
  let text;
  if (j.content && j.encoding === 'base64') text = b64ToUtf8(j.content);
  else text = await gh(`/contents/${kind}.json`, { accept: 'application/vnd.github.raw+json', raw: true }); // suur fail
  let data;
  try { data = JSON.parse(text || '{}'); }
  catch { throw new GhError(0, `${kind}.json on vigane, ei kirjuta üle`); }
  return { items: Array.isArray(data) ? data : (data.items || []), sha: j.sha };
}
async function ghPutFile(kind, items, sha, message) {
  const body = { message, content: utf8ToB64(JSON.stringify({ version: 1, items }, null, 1) + '\n') };
  if (sha) body.sha = sha;
  const j = await gh(`/contents/${kind}.json`, { method: 'PUT', body: JSON.stringify(body) });
  return j.content.sha;
}
function errText(e) {
  if (e instanceof TypeError) return 'Võrguühendus puudub';
  switch (e.status) {
    case 401: return 'Token ei kehti';
    case 403: return 'Tokenil pole õigusi';
    case 404: return 'Repot ei leitud';
    default: return e.message || 'Viga';
  }
}

function scheduleFlush(kind, delay = 800) {
  clearTimeout(flushTimers[kind]);
  flushTimers[kind] = setTimeout(() => flush(kind), delay);
}
async function flush(kind) {
  if (!ghReady() || loading) { updateStatus(); return; }
  if (flushing[kind]) { flushing[kind] = 'again'; return; }
  flushing[kind] = true; lastError = null; updateStatus();
  try {
    while (state.pending[kind].length) {
      const n = state.pending[kind].length;
      const msgs = [...new Set(state.pending[kind].slice(0, n).map(o => o.msg))];
      const message = msgs.length === 1 ? msgs[0] : msgs.slice(0, 3).join('; ') + (msgs.length > 3 ? ' …' : '');
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        try {
          state.sha[kind] = await ghPutFile(kind, state[kind], state.sha[kind], message);
          done = true;
        } catch (e) {
          if (e.status === 409 || e.status === 422) {
            // keegi (nt teine seade) muutis faili vahepeal — võtame värske versiooni ja paneme muudatused peale
            const remote = await ghGetFile(kind);
            const items = remote.items;
            state.pending[kind].forEach(op => applyOp(items, op));
            state[kind] = items; state.sha[kind] = remote.sha;
            persist(); renderLists();
            await sleep(300 * (attempt + 1));
          } else throw e;
        }
      }
      if (!done) throw new Error('Salvestamise konflikt, proovi uuesti');
      state.pending[kind].splice(0, n);
      persist();
    }
  } catch (e) {
    lastError = errText(e);
  } finally {
    const again = flushing[kind] === 'again';
    flushing[kind] = false;
    updateStatus();
    if (again && !lastError) scheduleFlush(kind, 100);
  }
}
async function loadRemote() {
  if (!ghReady()) { updateStatus(); return false; }
  loading = true; lastError = null; updateStatus();
  try {
    await gh(''); // kontrolli, et repo on kättesaadav, enne kui midagi asendame
    const fresh = {};
    for (const kind of KINDS) fresh[kind] = await ghGetFile(kind);
    for (const kind of KINDS) {
      const items = fresh[kind].items;
      state.pending[kind].forEach(op => applyOp(items, op));
      state[kind] = items; state.sha[kind] = fresh[kind].sha;
    }
    persist(); renderAll();
    return true;
  } catch (e) {
    lastError = errText(e);
    return false;
  } finally {
    loading = false; updateStatus();
    KINDS.forEach(k => { if (state.pending[k].length) scheduleFlush(k, 50); });
  }
}
function updateStatus() {
  const el = $('#status');
  const pend = KINDS.some(k => state.pending[k].length || flushing[k]);
  let t, c = '';
  if (!ghReady()) { t = 'Pole ühendatud'; c = 'err'; }
  else if (lastError) { t = '⚠ ' + lastError; c = 'err'; }
  else if (loading) t = 'Laadin…';
  else if (pend) t = 'Salvestan…';
  else { t = '✓ Salvestatud'; c = 'ok'; }
  el.textContent = t; el.className = 'status ' + c;
}
$('#status').addEventListener('click', () => {
  if (!ghReady()) return show('settings');
  if (lastError) { lastError = null; loadRemote(); }
});

/* ============ Arvutused ============ */
const productById = id => state.products.find(p => p.id === id);
const findByBarcode = code => { const c = normCode(code); return c ? state.products.find(p => p.barcode && normCode(p.barcode) === c) : null; };
function lineMacros(item) {
  const p = productById(item.productId), g = num(item.grams) || 0, r = { kcal: 0, p: 0, f: 0, c: 0 };
  if (p) MAC.forEach(k => r[k] = (num(p[k]) || 0) * g / 100);
  return r;
}
function recipeTotals(rec) {
  const t = { kcal: 0, p: 0, f: 0, c: 0, grams: 0 };
  (rec.items || []).forEach(it => { const m = lineMacros(it); MAC.forEach(k => t[k] += m[k]); t.grams += num(it.grams) || 0; });
  return t;
}
const scale = (m, f) => ({ kcal: m.kcal * f, p: m.p * f, f: m.f * f, c: m.c * f });
const macroHtml = m => `<div class="macros"><span class="k"><b>${fmt(m.kcal, 0)}</b> kcal</span><span class="p">V <b>${fmt(m.p)}</b></span><span class="f">R <b>${fmt(m.f)}</b></span><span class="c">S <b>${fmt(m.c)}</b></span></div>`;
const matches = (q, ...fields) => { const words = norm(q).split(/\s+/).filter(Boolean); const hay = norm(fields.join(' ')); return words.every(w => hay.includes(w)); };
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'et', { sensitivity: 'base' });

/* ============ Navigeerimine ============ */
let currentView = 'products';
const TITLES = { products: 'Tooted', recipes: 'Retseptid', recipe: 'Retsept', settings: 'Seaded' };
function show(view) {
  if (view === 'scan') return scanLookup();
  if (currentView === 'recipe' && view !== 'recipe') flushRecipe();
  currentView = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('nav button').forEach(b => b.classList.toggle('active', b.dataset.nav === view || (view === 'recipe' && b.dataset.nav === 'recipes')));
  $('#title').textContent = TITLES[view];
  renderAll();
  window.scrollTo(0, 0);
}
$$('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.nav)));

function renderAll() { renderLists(); if (currentView === 'recipe') renderRecipe(); if (currentView === 'settings') renderSettings(); }
function renderLists() { renderProducts(); renderRecipes(); }

/* ============ Sheet (alt avanev aken) ============ */
let sheetOnClose = null;
function openSheet(html, { onClose } = {}) {
  closeSheet();
  $('#sheet').innerHTML = html;
  $('#sheet-bg').classList.add('open');
  sheetOnClose = onClose || null;
  $$('[data-close]', $('#sheet')).forEach(b => b.addEventListener('click', () => closeSheet()));
}
function closeSheet() {
  const fn = sheetOnClose; sheetOnClose = null;
  $('#sheet-bg').classList.remove('open');
  $('#sheet').innerHTML = '';
  if (fn) fn();
}
$('#sheet-bg').addEventListener('click', e => { if (e.target.id === 'sheet-bg') closeSheet(); });

/* ============ Tooted ============ */
const barcodeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6v12M8 6v12M11 6v12M15 6v12M18 6v12M20 6v12"/></svg>';
function renderProducts() {
  const q = $('#q-products').value;
  const list = state.products.filter(p => matches(q, p.name, p.barcode || '')).sort(byName);
  $('#list-products').innerHTML = list.map(p => `
    <button class="item" data-id="${esc(p.id)}">
      <div class="name">${esc(p.name)} ${p.barcode ? barcodeIcon : ''}</div>
      ${macroHtml(p)}
    </button>`).join('');
  $('#empty-products').innerHTML = list.length ? '' :
    (state.products.length ? 'Midagi ei leitud.' : 'Tooteid veel pole.<br>Skanni esimene toode või lisa käsitsi.');
  $$('#list-products .item').forEach(b => b.addEventListener('click', () => openProductCard(productById(b.dataset.id))));
}
$('#q-products').addEventListener('input', renderProducts);
$('#add-product').addEventListener('click', () => openProductForm(null));

function openProductCard(p, { note } = {}) {
  if (!p) return;
  openSheet(`
    <h2>${esc(p.name)}</h2>
    ${note ? `<div class="note">${note}</div>` : ''}
    ${p.barcode ? `<div class="hint">Ribakood: ${esc(p.barcode)}</div>` : ''}
    <div class="sub">100 g kohta</div>
    ${macroHtml(p)}
    <div class="sub">Arvuta kogusele</div>
    <div class="row"><input id="pc-g" inputmode="decimal" placeholder="Kogus, g"></div>
    <div id="pc-out"></div>
    <div class="actions"><button class="btn" id="pc-edit">Muuda</button><span class="spacer"></span><button class="btn primary" data-close>Valmis</button></div>`);
  $('#pc-g').addEventListener('input', e => {
    const g = num(e.target.value);
    $('#pc-out').innerHTML = g ? macroHtml(scale(p, g / 100)) : '';
  });
  $('#pc-edit').addEventListener('click', () => openProductForm(p));
}

function openProductForm(p, { barcode = '', prefill = null, note = '', onSaved = null } = {}) {
  const isNew = !p;
  const d = p ? { ...p } : { id: uid(), name: '', barcode, kcal: '', p: '', f: '', c: '', ...(prefill || {}) };
  openSheet(`
    <h2>${isNew ? 'Uus toode' : 'Muuda toodet'}</h2>
    ${note ? `<div class="note">${note}</div>` : ''}
    <label>Nimetus<input id="pf-name" value="${esc(d.name)}" autocomplete="off" placeholder="nt Alma kreeka jogurt 10%"></label>
    <label>Ribakood (valikuline)<input id="pf-barcode" inputmode="numeric" value="${esc(d.barcode || '')}" autocomplete="off"></label>
    <div class="sub">Toiteväärtus 100 g kohta</div>
    <div class="grid2">
      <label>Energia, kcal<input id="pf-kcal" inputmode="decimal" value="${esc(fmtIn(d.kcal))}" placeholder="arvutan ise"></label>
      <label>Valgud, g<input id="pf-p" inputmode="decimal" value="${esc(fmtIn(d.p))}"></label>
      <label>Rasvad, g<input id="pf-f" inputmode="decimal" value="${esc(fmtIn(d.f))}"></label>
      <label>Süsivesikud, g<input id="pf-c" inputmode="decimal" value="${esc(fmtIn(d.c))}"></label>
    </div>
    <div class="hint">Kui jätad kcal tühjaks, arvutan selle valkudest, rasvadest ja süsivesikutest.</div>
    <div id="pf-err"></div>
    <div class="actions">
      ${isNew ? '' : '<button class="btn danger" id="pf-del">Kustuta</button>'}
      <span class="spacer"></span>
      <button class="btn" data-close>Tühista</button>
      <button class="btn primary" id="pf-save">Salvesta</button>
    </div>`);
  if (!d.name) setTimeout(() => $('#pf-name')?.focus(), 250);

  $('#pf-save').addEventListener('click', () => {
    const name = $('#pf-name').value.trim();
    const bc = $('#pf-barcode').value.trim();
    const vals = { p: num($('#pf-p').value), f: num($('#pf-f').value), c: num($('#pf-c').value) };
    let kcal = num($('#pf-kcal').value);
    const err = m => $('#pf-err').innerHTML = `<div class="note err">${m}</div>`;
    if (!name) return err('Lisa toote nimetus.');
    if (kcal == null && vals.p == null && vals.f == null && vals.c == null) return err('Lisa vähemalt energia või valgud/rasvad/süsivesikud.');
    if (bc) { const other = findByBarcode(bc); if (other && other.id !== d.id) return err(`Selle ribakoodiga on juba toode „${esc(other.name)}“.`); }
    if (kcal == null) kcal = Math.round(4 * (vals.p || 0) + 9 * (vals.f || 0) + 4 * (vals.c || 0));
    const item = { id: d.id, name, barcode: bc, kcal, p: vals.p ?? 0, f: vals.f ?? 0, c: vals.c ?? 0, updated: new Date().toISOString() };
    change('products', { op: 'upsert', item }, (isNew ? 'Uus toode: ' : 'Muudetud toode: ') + name);
    closeSheet();
    toast(isNew ? 'Toode lisatud' : 'Salvestatud');
    if (onSaved) onSaved(item, isNew);
    else if (currentView === 'recipe') renderRecipe();
  });
  $('#pf-del')?.addEventListener('click', () => {
    const used = state.recipes.filter(r => (r.items || []).some(it => it.productId === d.id));
    if (used.length) {
      $('#pf-err').innerHTML = `<div class="note err">Toodet kasutatakse retseptides: ${used.map(r => '„' + esc(r.name || 'nimetu') + '“').join(', ')}. Eemalda see sealt enne kustutamist.</div>`;
      return;
    }
    if (!confirm(`Kustutada „${d.name}“?`)) return;
    change('products', { op: 'delete', id: d.id }, 'Kustutatud toode: ' + d.name);
    closeSheet(); toast('Kustutatud');
  });
}

/* ============ Skanner ============ */
let scanner = null;
async function stopScanner() {
  const s = scanner; scanner = null;
  if (!s) return;
  try { if (s.isScanning) await s.stop(); } catch {}
  try { s.clear(); } catch {}
}
function openScanner(onCode, title = 'Skanni ribakood') {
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
  openSheet(`
    <h2>${esc(title)}</h2>
    <div id="reader"></div>
    <div class="hint">Suuna kaamera ribakoodile ja hoia hetk paigal.</div>
    <div class="row"><input id="manual-code" inputmode="numeric" placeholder="…või sisesta kood käsitsi" autocomplete="off"><button class="btn" id="manual-go">OK</button></div>
    <div class="actions"><span class="spacer"></span><button class="btn" data-close>Sulge</button></div>`,
    { onClose: stopScanner });
  $('#manual-go').addEventListener('click', () => handle($('#manual-code').value));
  $('#manual-code').addEventListener('keydown', e => { if (e.key === 'Enter') handle(e.target.value); });

  if (typeof Html5Qrcode === 'undefined') {
    $('#reader').innerHTML = '<div class="note err">Skanneri teek ei laadinud. Sisesta kood käsitsi.</div>';
    return;
  }
  const F = Html5QrcodeSupportedFormats;
  scanner = new Html5Qrcode('reader', {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.QR_CODE],
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false,
  });
  const s = scanner;
  s.start({ facingMode: 'environment' },
    { fps: 12, qrbox: (w, h) => ({ width: Math.max(120, Math.floor(Math.min(w * 0.85, 340))), height: Math.max(80, Math.floor(Math.min(h * 0.5, 170))) }) },
    txt => handle(txt), () => {})
    .catch(e => {
      if (scanner !== s) return;
      const r = $('#reader');
      if (r) r.innerHTML = `<div class="note err">Kaamerat ei saanud avada. Luba kaamera brauseri seadetes või sisesta kood käsitsi.<br><small>${esc(e?.message || e)}</small></div>`;
    });
}

async function offLookup(code) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_et,product_name_en,brands,nutriments`, { signal: ctrl.signal });
    if (!r.ok) return null;
    const j = await r.json();
    if (j.status !== 1 || !j.product) return null;
    const pr = j.product, n = pr.nutriments || {};
    let kcal = num(n['energy-kcal_100g']);
    if (kcal == null && num(n['energy_100g']) != null) kcal = Math.round(num(n['energy_100g']) / 4.184);
    const nm = pr.product_name_et || pr.product_name || pr.product_name_en || '';
    const brand = (pr.brands || '').split(',')[0].trim();
    const name = brand && nm && !norm(nm).includes(norm(brand)) ? `${brand} ${nm}` : (nm || brand);
    const r1 = x => x == null ? '' : Math.round(x * 10) / 10;
    const out = { name, kcal: r1(kcal), p: r1(num(n['proteins_100g'])), f: r1(num(n['fat_100g'])), c: r1(num(n['carbohydrates_100g'])) };
    return (out.name || out.kcal !== '') ? out : null;
  } catch { return null; }
  finally { clearTimeout(t); }
}

// Leia toode koodi järgi; kui pole, ava uue toote vorm (vajadusel Open Food Factsi andmetega)
async function resolveCode(code, then) {
  const existing = findByBarcode(code);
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

function scanLookup() {
  openScanner(code => resolveCode(code, (p, isNew) => {
    if (!isNew) openProductCard(p, { note: 'Toode on sinu nimekirjas.' });
    else if (currentView !== 'products' && currentView !== 'recipe') show('products');
  }));
}

/* ============ Retseptid ============ */
function renderRecipes() {
  const q = $('#q-recipes').value;
  const list = state.recipes.filter(r => matches(q, r.name, ...(r.items || []).map(it => productById(it.productId)?.name || ''))).sort(byName);
  $('#list-recipes').innerHTML = list.map(r => {
    const t = recipeTotals(r), sv = num(r.servings);
    const parts = [`${(r.items || []).length} koostisosa`, `${fmt(t.kcal, 0)} kcal kokku`];
    if (sv) parts.push(`${fmt(t.kcal / sv, 0)} kcal portsjon`);
    return `<button class="item" data-id="${esc(r.id)}"><div class="name">${esc(r.name || 'Nimetu retsept')}</div><div class="meta">${parts.join(' · ')}</div></button>`;
  }).join('');
  $('#empty-recipes').innerHTML = list.length ? '' : (state.recipes.length ? 'Midagi ei leitud.' : 'Retsepte veel pole.<br>Vajuta „+ Uus“.');
  $$('#list-recipes .item').forEach(b => b.addEventListener('click', () => openRecipe(b.dataset.id)));
}
$('#q-recipes').addEventListener('input', renderRecipes);

let cur = null;              // praegu avatud retsept (koopia)
let curSaved = false;        // kas see on GitHubis juba olemas
let recipeTimer = null;
$('#add-recipe').addEventListener('click', () => {
  cur = { id: uid(), name: '', items: [], servings: '', cooked: '', notes: '' };
  curSaved = false;
  show('recipe');
  setTimeout(() => $('#r-name').focus(), 50);
});
function openRecipe(id) {
  const r = state.recipes.find(x => x.id === id); if (!r) return;
  cur = JSON.parse(JSON.stringify(r)); curSaved = true;
  show('recipe');
}
function saveRecipeSoon() { clearTimeout(recipeTimer); recipeTimer = setTimeout(flushRecipe, 700); }
function flushRecipe() {
  clearTimeout(recipeTimer); recipeTimer = null;
  if (!cur) return;
  const empty = !cur.name.trim() && !cur.items.length && !cur.notes;
  if (!curSaved && empty) return; // tühja uut retsepti ei salvesta
  const stored = state.recipes.find(x => x.id === cur.id);
  const snapshot = JSON.parse(JSON.stringify(cur));
  delete snapshot.updated;
  if (stored) { const s = { ...stored }; delete s.updated; if (JSON.stringify(s) === JSON.stringify(snapshot)) return; }
  const item = { ...snapshot, updated: new Date().toISOString() };
  change('recipes', { op: 'upsert', item }, (curSaved ? 'Muudetud retsept: ' : 'Uus retsept: ') + (cur.name || 'nimetu'));
  curSaved = true;
}

function renderRecipe() {
  if (!cur) return show('recipes');
  const nameEl = $('#r-name');
  if (document.activeElement !== nameEl) nameEl.value = cur.name;
  if (document.activeElement !== $('#r-servings')) $('#r-servings').value = fmtIn(cur.servings);
  if (document.activeElement !== $('#r-cooked')) $('#r-cooked').value = fmtIn(cur.cooked);
  if (document.activeElement !== $('#r-notes')) $('#r-notes').value = cur.notes || '';
  renderRecipeItems();
  renderRecipeTotals();
}
function renderRecipeItems() {
  $('#r-items').innerHTML = cur.items.length ? cur.items.map(it => {
    const p = productById(it.productId);
    return `<div class="ing" data-id="${esc(it.id)}">
      <div><div class="nm ${p ? '' : 'missing'}">${p ? esc(p.name) : 'Kustutatud toode'}</div><div class="lm">${macroHtml(lineMacros(it))}</div></div>
      <div class="gr"><input inputmode="decimal" value="${esc(fmtIn(it.grams))}" placeholder="0"><span>g</span></div>
      <button class="rm" title="Eemalda">×</button>
    </div>`;
  }).join('') : '<div class="hint" style="margin:0 0 4px">Lisa koostisosad nimekirjast või skanni.</div>';
  $$('#r-items .ing').forEach(row => {
    const it = cur.items.find(x => x.id === row.dataset.id);
    const inp = $('input', row);
    inp.addEventListener('input', () => {
      it.grams = num(inp.value) ?? '';
      $('.lm', row).innerHTML = macroHtml(lineMacros(it));
      renderRecipeTotals(); saveRecipeSoon();
    });
    $('.rm', row).addEventListener('click', () => {
      cur.items = cur.items.filter(x => x !== it);
      renderRecipeItems(); renderRecipeTotals(); saveRecipeSoon();
    });
  });
}
function renderRecipeTotals() {
  const t = recipeTotals(cur);
  const cooked = num(cur.cooked), sv = num(cur.servings);
  const base = cooked || t.grams;
  const row = (label, m) => `<tr><td>${label}</td><td class="k">${fmt(m.kcal, 0)}</td><td class="p">${fmt(m.p)}</td><td class="f">${fmt(m.f)}</td><td class="c">${fmt(m.c)}</td></tr>`;
  let rows = row(`Kokku<br><small>${fmt(t.grams, 0)} g toorainet</small>`, t);
  if (base) rows += row(`100 g kohta<br><small>${cooked ? 'valmis toidust' : 'toorkaalu järgi'}</small>`, scale(t, 100 / base));
  if (sv) rows += row(`1 portsjon<br><small>${base ? '≈ ' + fmt(base / sv, 0) + ' g' : ''}</small>`, scale(t, 1 / sv));
  $('#r-totals').innerHTML = `<table class="tot"><thead><tr><th></th><th>kcal</th><th>V, g</th><th>R, g</th><th>S, g</th></tr></thead><tbody>${rows}</tbody></table>`;
}
$('#r-name').addEventListener('input', e => { cur.name = e.target.value; saveRecipeSoon(); });
$('#r-servings').addEventListener('input', e => { cur.servings = num(e.target.value) ?? ''; renderRecipeTotals(); saveRecipeSoon(); });
$('#r-cooked').addEventListener('input', e => { cur.cooked = num(e.target.value) ?? ''; renderRecipeTotals(); saveRecipeSoon(); });
$('#r-notes').addEventListener('input', e => { cur.notes = e.target.value; saveRecipeSoon(); });
$('#r-back').addEventListener('click', () => show('recipes'));
$('#r-del').addEventListener('click', () => {
  if (!cur) return;
  if (!confirm(`Kustutada retsept „${cur.name || 'nimetu'}“?`)) return;
  clearTimeout(recipeTimer);
  if (curSaved) change('recipes', { op: 'delete', id: cur.id }, 'Kustutatud retsept: ' + (cur.name || 'nimetu'));
  cur = null; show('recipes'); toast('Kustutatud');
});

function addIngredient(p) {
  cur.items.push({ id: uid(), productId: p.id, grams: '' });
  renderRecipeItems(); renderRecipeTotals(); saveRecipeSoon();
  const rows = $$('#r-items .ing');
  const last = rows[rows.length - 1];
  if (last) { last.scrollIntoView({ block: 'center' }); setTimeout(() => $('input', last).focus(), 150); }
}
$('#r-add').addEventListener('click', openPicker);
function openPicker() {
  openSheet(`
    <h2>Lisa koostisosa</h2>
    <div class="row" style="margin-top:4px">
      <input type="search" id="pk-q" placeholder="Otsi toodet…" autocomplete="off">
      <button class="btn primary" id="pk-scan">Skanni</button>
    </div>
    <div class="picker-list"><div id="pk-list" class="list" style="border:0;border-radius:0"></div><div id="pk-empty" class="empty"></div></div>
    <div class="actions"><button class="btn" id="pk-new">+ Uus toode</button><span class="spacer"></span><button class="btn" data-close>Sulge</button></div>`);
  const draw = () => {
    const q = $('#pk-q').value;
    const list = state.products.filter(p => matches(q, p.name, p.barcode || '')).sort(byName);
    $('#pk-list').innerHTML = list.map(p => `<button class="item" data-id="${esc(p.id)}"><div class="name">${esc(p.name)}</div>${macroHtml(p)}</button>`).join('');
    $('#pk-empty').innerHTML = list.length ? '' : (state.products.length ? 'Ei leitud. Lisa uus toode või skanni.' : 'Tooteid veel pole.');
    $$('#pk-list .item').forEach(b => b.addEventListener('click', () => { closeSheet(); addIngredient(productById(b.dataset.id)); }));
  };
  $('#pk-q').addEventListener('input', draw);
  draw();
  $('#pk-scan').addEventListener('click', () => openScanner(code => resolveCode(code, p => addIngredient(p)), 'Skanni koostisosa'));
  $('#pk-new').addEventListener('click', () => openProductForm(null, { prefill: { name: $('#pk-q').value.trim() }, onSaved: p => addIngredient(p) }));
}

/* ============ Seaded ============ */
function renderSettings() {
  $('#s-owner').value = cfg.owner;
  $('#s-repo').value = cfg.repo;
  $('#s-token').value = '';
  $('#s-token').placeholder = cfg.token ? '•••••••• (salvestatud)' : 'github_pat_…';
  $('#s-off').checked = !!cfg.off;
  $('#welcome').innerHTML = ghReady() ? '' : `<div class="note">Tere! Ühenda oma GitHubi andmete repo, et tooted ja retseptid salvestuksid pilve. Kuni seda pole, hoitakse muudatusi selles seadmes ja need laaditakse üles kohe pärast ühendamist.</div>`;
}
$('#s-save').addEventListener('click', async () => {
  cfg.owner = $('#s-owner').value.trim();
  cfg.repo = $('#s-repo').value.trim();
  const tok = $('#s-token').value.trim();
  if (tok) cfg.token = tok;
  saveCfg();
  const msg = $('#s-msg');
  if (!ghReady()) { msg.innerHTML = '<div class="note err">Täida kõik kolm välja.</div>'; return; }
  msg.innerHTML = '<div class="hint">Ühendan…</div>';
  try {
    const repo = await gh('');
    const ok = await loadRemote();
    if (!ok) throw new Error(lastError || 'Viga');
    msg.innerHTML = `<div class="note">Ühendatud: <b>${esc(repo.full_name)}</b>${repo.private ? '' : '<br><b>Tähelepanu:</b> see repo on avalik! Tee see privaatseks.'}<br>Tooteid: ${state.products.length}, retsepte: ${state.recipes.length}.</div>`;
    renderSettings();
  } catch (e) {
    lastError = errText(e); updateStatus();
    msg.innerHTML = `<div class="note err">${esc(errText(e))}. Kontrolli kasutajanime, repo nime ja tokeni õigusi (Contents: Read and write).</div>`;
  }
});
$('#s-off').addEventListener('change', e => { cfg.off = e.target.checked; saveCfg(); });
$('#s-reload').addEventListener('click', async () => { if (await loadRemote()) toast('Laaditud'); else toast(lastError || 'Pole ühendatud'); });
$('#s-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), products: state.products, recipes: state.recipes }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `toitumine-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#s-forget').addEventListener('click', () => {
  if (!confirm('Unustada token sellest seadmest?')) return;
  cfg.token = ''; saveCfg(); renderSettings(); updateStatus(); toast('Token unustatud');
});

/* ============ Käivitus ============ */
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (currentView === 'recipe') flushRecipe(); return; }
  const idle = !KINDS.some(k => state.pending[k].length || flushing[k]);
  if (Date.now() - hiddenAt > 30000 && idle && !$('#sheet-bg').classList.contains('open') && currentView !== 'recipe') loadRemote();
});
window.addEventListener('online', () => { lastError = null; KINDS.forEach(k => state.pending[k].length && scheduleFlush(k, 50)); updateStatus(); });

renderAll();
updateStatus();
if (!ghReady()) show('settings'); else loadRemote();
