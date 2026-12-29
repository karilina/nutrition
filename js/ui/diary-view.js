// Vaade „Päevik“: üks päev, neli toidukorda, päeva summa ja eesmärk
import { $, $$, esc, toast, macroHtml, openSheet, closeSheet, errorNote } from './dom.js';
import { register } from './router.js';
import { sync, needFile, productById } from '../app.js';
import { MEALS, mealName, diaryPath, isDiaryPath, productEntry, entryMacros, dayEntries, mealEntries, totalOf, recentProducts, shortDate, weekday } from '../models/diary.js';
import { PROFILE, getProfile, hasGoals } from '../models/profile.js';
import { PRODUCTS } from '../models/products.js';
import { num, fmt, fmtIn, dateKey, addDays, clone } from '../util.js';
import { forGrams, MAC } from '../nutrition.js';
import { openProductPicker } from './picker.js';
import { addProductCardAction } from './products-view.js';

let day = dateKey();

const loadedDiaryItems = () => sync.knownPaths().filter(isDiaryPath).flatMap(p => sync.items(p));

function ensureMonth(date) {
  const path = diaryPath(date);
  needFile(path);
  if (!sync.isLoaded(path)) sync.load(path);
  return path;
}

/* ---- Kirjete lisamine ja muutmine (teised moodulid saavad lisada oma kirjetüüpe) ---- */
const entryEditors = {};
export const registerEntryEditor = (type, open) => { entryEditors[type] = open; };
const addTabs = [];
export const addDiaryAddTab = tab => addTabs.push(tab);

const commitDate = date => `Päevik ${shortDate(date)}`;
export function saveEntry(entry, verb = '+') {
  sync.change(diaryPath(entry.date), { op: 'upsert', item: entry }, `${commitDate(entry.date)} ${mealName(entry.meal)}: ${verb} ${entry.name}`);
}
export function deleteEntry(entry) {
  sync.change(diaryPath(entry.date), { op: 'delete', id: entry.id }, `${commitDate(entry.date)} ${mealName(entry.meal)}: − ${entry.name}`);
}

// Toidukorra valik (nupurida) — kasutavad ka teised kirjetüübid
export const mealSeg = sel => `<div class="seg" id="meal-seg">${MEALS.map(m => `<button data-meal="${m.id}" class="${m.id === sel ? 'on' : ''}">${esc(m.name.replace('söök', ''))}</button>`).join('')}</div>`;
export function bindMealSeg(sheet, onPick) {
  $$('#meal-seg [data-meal]', sheet).forEach(b => b.addEventListener('click', () => {
    $$('#meal-seg [data-meal]', sheet).forEach(x => x.classList.toggle('on', x === b));
    onPick(b.dataset.meal);
  }));
}

// Kogus + toidukord ühe toote jaoks (uus kirje või olemasoleva muutmine)
function openAmountSheet({ product, entry, meal, date, grams }) {
  const isNew = !entry;
  const per100 = entry ? entry.per100 : product;
  let selMeal = entry ? entry.meal : meal;
  const sheet = openSheet(`
    <h2>${esc(entry ? entry.name : product.name)}</h2>
    <div class="hint">${esc(weekday(date))} ${esc(shortDate(date))} · 100 g: ${fmt(num(per100.kcal), 0)} kcal</div>
    ${mealSeg(selMeal)}
    <label>Kogus, g<input id="am-g" inputmode="decimal" value="${esc(fmtIn(grams))}" placeholder="0"></label>
    <div id="am-out"></div>
    <div id="am-err"></div>
    <div class="actions">
      ${isNew ? '' : '<button class="btn danger" id="am-del">Eemalda</button>'}
      <span class="spacer"></span>
      <button class="btn" data-close>Tühista</button>
      <button class="btn primary" id="am-save">${isNew ? 'Lisa' : 'Salvesta'}</button>
    </div>`);
  const inp = $('#am-g', sheet);
  const draw = () => { const g = num(inp.value); $('#am-out', sheet).innerHTML = g ? macroHtml(forGrams(per100, g)) : ''; };
  inp.addEventListener('input', draw); draw();
  setTimeout(() => { inp.focus(); inp.select(); }, 200);
  bindMealSeg(sheet, m => { selMeal = m; });
  const save = () => {
    const g = num(inp.value);
    if (!g || g <= 0) { $('#am-err', sheet).innerHTML = errorNote('Sisesta kogus grammides.'); return; }
    if (isNew) {
      const e = productEntry(product, g, date, selMeal);
      saveEntry(e, `+ ${fmt(g, 0)} g`);
      toast(`Lisatud: ${mealName(selMeal)}`);
    } else {
      const moved = selMeal !== entry.meal;
      saveEntry({ ...entry, grams: g, meal: selMeal }, moved ? '→' : `${fmt(g, 0)} g`);
    }
    closeSheet();
  };
  $('#am-save', sheet).addEventListener('click', save);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
  $('#am-del', sheet)?.addEventListener('click', () => { deleteEntry(entry); closeSheet(); toast('Eemaldatud'); });
}
registerEntryEditor('product', entry => openAmountSheet({ entry, date: entry.date, grams: entry.grams }));

function recentList() {
  return recentProducts(loadedDiaryItems()).map(r => {
    const p = productById(r.productId);
    return p ? { ...p, _grams: r.grams } : null;
  });
}

function openAdd(meal) {
  // Kuu alguses tulevad viimati kasutatud tooted ka eelmisest kuust
  const prev = diaryPath(addDays(day.slice(0, 8) + '01', -1));
  if (!sync.isLoaded(prev)) sync.load(prev);
  const lastGrams = id => recentProducts(loadedDiaryItems(), 50).find(r => r.productId === id)?.grams || '';
  openProductPicker({
    title: `Lisa: ${mealName(meal)}`,
    top: recentList,
    onPick: p => openAmountSheet({ product: p, meal, date: day, grams: lastGrams(p.id) }),
    extraTabs: addTabs.map(t => ({ label: t.label, render: (el, close) => t.render(el, close, { meal, date: day }) })),
  });
}

/* ---- Joonistamine ---- */
function goalsHtml(total) {
  const prof = getProfile(sync.items(PROFILE));
  if (!hasGoals(prof)) return '';
  const names = { kcal: 'kcal', p: 'Valgud', f: 'Rasvad', c: 'Süsivesikud' };
  return `<div class="goals">${MAC.filter(k => prof.goals[k] > 0).map(k => {
    const g = prof.goals[k], v = total[k], pct = Math.min(100, v / g * 100);
    return `<div class="goal ${k}${v > g ? ' over' : ''}"><div class="gl"><span>${names[k]}</span><span><b>${fmt(v, 0)}</b> / ${fmt(g, 0)}${k === 'kcal' ? '' : ' g'}</span></div><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div></div>`;
  }).join('')}</div>`;
}

function render() {
  const path = ensureMonth(day);
  const entries = dayEntries(sync.items(path), day);
  const total = totalOf(entries);
  const today = dateKey();
  $('#d-date').textContent = day === today ? 'Täna' : day === addDays(today, -1) ? 'Eile' : `${weekday(day)} ${shortDate(day)}`;
  $('#d-today').hidden = day === today;
  $('#d-total').innerHTML = macroHtml(total);
  $('#d-goals').innerHTML = goalsHtml(total);
  const loading = !sync.isLoaded(path) && !entries.length && sync.status().state !== 'off';
  $('#d-meals').innerHTML = MEALS.map(m => {
    const list = mealEntries(entries, m.id);
    const t = totalOf(list);
    return `<div class="card meal">
      <div class="meal-h"><h3>${esc(m.name)}</h3><span class="meal-k">${list.length ? fmt(t.kcal, 0) + ' kcal' : ''}</span><button class="btn small" data-add="${m.id}">+ Lisa</button></div>
      ${list.map(e => {
        const mm = entryMacros(e);
        return `<button class="entry" data-id="${esc(e.id)}"><span class="en">${esc(e.name)}</span><span class="eg">${esc(entryAmount(e))}</span><span class="ek">${fmt(mm.kcal, 0)}</span></button>`;
      }).join('')}
    </div>`;
  }).join('') + (loading ? '<div class="loading">Laadin…</div>' : '');
  $$('#d-meals [data-add]').forEach(b => b.addEventListener('click', () => openAdd(b.dataset.add)));
  $$('#d-meals .entry').forEach(b => b.addEventListener('click', () => {
    const e = entries.find(x => x.id === b.dataset.id);
    if (e) (entryEditors[e.type] || (() => toast('Seda kirjet ei saa selles versioonis muuta')))(clone(e));
  }));
}

// Kuidas kogust näidata (teised kirjetüübid saavad selle üle kirjutada)
const amountFormatters = { product: e => `${fmt(num(e.grams), 0)} g` };
export const registerEntryAmount = (type, fn) => { amountFormatters[type] = fn; };
const entryAmount = e => (amountFormatters[e.type] || (() => ''))(e);

export const currentDay = () => day;

export function initDiaryView() {
  needFile(PROFILE);
  $('#d-prev').addEventListener('click', () => { day = addDays(day, -1); render(); });
  $('#d-next').addEventListener('click', () => { day = addDays(day, 1); render(); });
  $('#d-today').addEventListener('click', () => { day = dateKey(); render(); });

  // Toote kaardilt otse päevikusse
  addProductCardAction(p => ({
    label: 'Lisa päevikusse',
    run: () => openAmountSheet({ product: p, meal: guessMeal(), date: day, grams: '' }),
  }));

  register('diary', {
    title: 'Päevik',
    render: () => { render(); },
    onData: (path, kind, active) => { if (active && (isDiaryPath(path) || path === PROFILE || path === PRODUCTS)) render(); },
  });
}

// Pakume toidukorda kellaaja järgi
function guessMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'hommik' : h < 15 ? 'louna' : h < 21 ? 'ohtu' : 'vahepala';
}
export { guessMeal };
