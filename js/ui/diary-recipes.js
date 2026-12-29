// Retseptid päevikus: lisamine, koopia muutmine, „Salvesta uue retseptina“.
// Kõik muudatused tehakse koopias; originaalretsepti siin ei muudeta.
import { $, $$, esc, toast, macroHtml, openSheet, closeSheet, errorNote } from './dom.js';
import { register, show } from './router.js';
import { sync, recipes, productById } from '../app.js';
import { RECIPES } from '../models/recipes.js';
import { recipeEntry, recipeEntryMacros, recipeFromEntry, mealName } from '../models/diary.js';
import { per100Of } from '../models/products.js';
import { num, fmt, fmtIn, matches, byName, uid, clone } from '../util.js';
import { recipeTotals, recipeBaseWeight } from '../nutrition.js';
import { registerEntryEditor, registerEntryAmount, addDiaryAddTab, saveEntry, deleteEntry, mealSeg, bindMealSeg, currentDay, guessMeal } from './diary-view.js';
import { addRecipeViewAction } from './recipes-view.js';
import { openProductPicker } from './picker.js';
import { renderIngredients, focusLastIngredient, totalsTable } from './ingredients.js';

/* ---- Kogus: portsjonid või grammid ---- */
const amountText = a => a?.mode === 'portions'
  ? `${fmt(num(a.value))} ${num(a.value) === 1 ? 'portsjon' : 'portsjonit'}`
  : `${fmt(num(a?.value), 0)} g`;

// Kogus + selle valiku HTML; töötab nii aknas kui vaates
function amountHtml(e) {
  const canPortions = !!num(e.servings);
  const base = recipeBaseWeight(e, recipeTotals(e));
  return `
    <div class="seg" id="amt-mode">
      <button data-mode="portions" class="${e.amount.mode === 'portions' ? 'on' : ''}" ${canPortions ? '' : 'disabled'}>Portsjonid</button>
      <button data-mode="grams" class="${e.amount.mode === 'grams' ? 'on' : ''}">Grammid</button>
    </div>
    <label><span id="amt-label">${e.amount.mode === 'portions' ? 'Mitu portsjonit' : 'Mitu grammi valmis toitu'}</span>
      <input id="amt-val" inputmode="decimal" value="${esc(fmtIn(e.amount.value))}"></label>
    <div class="hint" id="amt-hint">${canPortions ? `Kokku ${fmt(num(e.servings))} portsjonit` : 'Portsjonite arv pole retseptis määratud'}${base ? ` · kogu toit ≈ ${fmt(base, 0)} g` : ''}</div>`;
}
function bindAmount(root, e, onChange) {
  $$('#amt-mode [data-mode]', root).forEach(b => b.addEventListener('click', () => {
    if (b.disabled || e.amount.mode === b.dataset.mode) return;
    const base = recipeBaseWeight(e, recipeTotals(e)), sv = num(e.servings);
    // Teisenda kogus, et söödud osa jääks samaks
    const factor = e.amount.mode === 'portions' ? (num(e.amount.value) || 0) / (sv || 1) : (num(e.amount.value) || 0) / (base || 1);
    e.amount = b.dataset.mode === 'portions'
      ? { mode: 'portions', value: Math.round(factor * (sv || 1) * 100) / 100 }
      : { mode: 'grams', value: Math.round(factor * base) };
    $$('#amt-mode [data-mode]', root).forEach(x => x.classList.toggle('on', x === b));
    $('#amt-label', root).textContent = e.amount.mode === 'portions' ? 'Mitu portsjonit' : 'Mitu grammi valmis toitu';
    $('#amt-val', root).value = fmtIn(e.amount.value);
    onChange();
  }));
  $('#amt-val', root).addEventListener('input', ev => { e.amount.value = num(ev.target.value) ?? ''; onChange(); });
}

/* ---- Uue retsepti lisamine päevikusse (aken) ---- */
export function openAddRecipe(recipe, { meal, date }) {
  const e = recipeEntry(recipe, productById, date, meal);
  const sheet = openSheet(`
    <h2>${esc(e.name)}</h2>
    ${mealSeg(meal)}
    ${amountHtml(e)}
    <div id="ar-out"></div>
    <div id="ar-err"></div>
    <div class="hint">Kirjesse salvestatakse retsepti koopia. Seda saab hiljem päevikus muuta, originaal jääb samaks.</div>
    <div class="actions"><span class="spacer"></span><button class="btn" data-close>Tühista</button><button class="btn primary" id="ar-save">Lisa</button></div>`);
  const draw = () => { $('#ar-out', sheet).innerHTML = macroHtml(recipeEntryMacros(e)); };
  bindAmount(sheet, e, draw); draw();
  bindMealSeg(sheet, m => { e.meal = m; });
  $('#ar-save', sheet).addEventListener('click', () => {
    if (!(num(e.amount.value) > 0)) { $('#ar-err', sheet).innerHTML = errorNote('Sisesta kogus.'); return; }
    if (!e.items.length) { $('#ar-err', sheet).innerHTML = errorNote('Retseptis pole koostisosi.'); return; }
    saveEntry(e, `+ ${amountText(e.amount)}`);
    closeSheet();
    toast(`Lisatud: ${mealName(e.meal)}`);
  });
}

// Päeviku „+ Lisa“ aknas vahekaart „Retseptid“
function renderRecipeTab(el, close, ctx) {
  el.innerHTML = `
    <div class="row" style="margin-top:4px"><input type="search" id="rt-q" placeholder="Otsi retsepti…" autocomplete="off"></div>
    <div class="picker-list"><div id="rt-list" class="list flat"></div><div id="rt-empty" class="empty"></div></div>
    <div class="actions"><span class="spacer"></span><button class="btn" id="rt-close">Sulge</button></div>`;
  const draw = () => {
    const q = $('#rt-q', el).value;
    const all = recipes();
    const list = all.filter(r => matches(q, r.name)).sort(byName);
    $('#rt-list', el).innerHTML = list.map(r => {
      const t = recipeTotals(r, productById), sv = num(r.servings);
      return `<button class="item" data-id="${esc(r.id)}"><div class="name">${esc(r.name || 'Nimetu retsept')}</div><div class="meta">${sv ? `${fmt(t.kcal / sv, 0)} kcal portsjon` : `${fmt(t.kcal, 0)} kcal kokku`}</div></button>`;
    }).join('');
    $('#rt-empty', el).innerHTML = list.length ? '' : (all.length ? 'Ei leitud.' : 'Retsepte veel pole.');
    $$('#rt-list .item', el).forEach(b => b.addEventListener('click', () => openAddRecipe(all.find(r => r.id === b.dataset.id), ctx)));
  };
  $('#rt-q', el).addEventListener('input', draw);
  $('#rt-close', el).addEventListener('click', close);
  draw();
}

/* ---- Koopia muutmine (eraldi vaade, et koostisosa valimise aken seda ei sulgeks) ---- */
let work = null;      // muudetav koopia
let original = null;  // salvestatud seis, et teada, kas midagi muutus

const dirty = () => work && JSON.stringify(work) !== JSON.stringify(original);

function renderEditor(entry) {
  if (entry) { work = clone(entry); original = clone(entry); }
  if (!work) return show('diary');
  const src = recipes().find(r => r.id === work.sourceRecipeId);
  $('#e-src').textContent = src ? `Koopia retseptist „${src.name}“. Muudatused kehtivad ainult selles toidukorras.` : 'Muudatused kehtivad ainult selles toidukorras.';
  $('#e-name').value = work.name;
  $('#e-meal').innerHTML = mealSeg(work.meal);
  bindMealSeg($('#e-meal'), m => { work.meal = m; });
  $('#e-amount').innerHTML = amountHtml(work);
  bindAmount($('#e-amount'), work, drawTotals);
  $('#e-servings').value = fmtIn(work.servings);
  $('#e-cooked').value = fmtIn(work.cooked);
  drawItems(); drawTotals();
}
const drawItems = () => renderIngredients($('#e-items'), work.items, () => { refreshAmountHint(); drawTotals(); });
function drawTotals() {
  $('#e-totals').innerHTML = totalsTable(work, [[`<b>Söödud</b><br><small>${esc(amountText(work.amount))}</small>`, recipeEntryMacros(work)]]);
}
function refreshAmountHint() {
  // Koostisosade või portsjonite muutus mõjutab koguse valikut
  const mode = work.amount.mode;
  if (mode === 'portions' && !num(work.servings)) work.amount = { mode: 'grams', value: Math.round(recipeBaseWeight(work, recipeTotals(work))) };
  $('#e-amount').innerHTML = amountHtml(work);
  bindAmount($('#e-amount'), work, drawTotals);
}

function saveWork() {
  if (!(num(work.amount.value) > 0)) { toast('Sisesta kogus'); return false; }
  work.name = work.name.trim() || 'Nimetu retsept';
  saveEntry(work, '✎');
  original = clone(work);
  return true;
}

function leaveEditor() {
  if (dirty() && confirm('Salvestada muudatused selles toidukorras?')) saveWork();
  work = null; original = null;
  // Eemalda vaate väljad, et samanimelised väljad aknas ei läheks segamini
  ['#e-meal', '#e-amount', '#e-items', '#e-totals'].forEach(sel => { $(sel).innerHTML = ''; });
}

export function initDiaryRecipes() {
  registerEntryAmount('recipe', e => amountText(e.amount));
  registerEntryEditor('recipe', entry => show('entry', entry));
  addDiaryAddTab({ label: 'Retseptid', render: renderRecipeTab });

  // Retsepti vaatest otse päevikusse
  addRecipeViewAction(recipe => ({
    label: '+ Päevikusse',
    run: () => {
      if (!(recipe.items || []).length) return toast('Retseptis pole koostisosi');
      openAddRecipe(recipe, { meal: guessMeal(), date: currentDay() });
    },
  }));

  $('#e-back').addEventListener('click', () => show('diary'));
  $('#e-name').addEventListener('input', ev => { work.name = ev.target.value; });
  $('#e-servings').addEventListener('input', ev => { work.servings = num(ev.target.value) ?? ''; refreshAmountHint(); drawTotals(); });
  $('#e-cooked').addEventListener('input', ev => { work.cooked = num(ev.target.value) ?? ''; refreshAmountHint(); drawTotals(); });
  $('#e-add').addEventListener('click', () => openProductPicker({
    onPick: p => {
      work.items.push({ id: uid(), productId: p.id, name: p.name, grams: '', per100: per100Of(p) });
      drawItems(); drawTotals();
      focusLastIngredient($('#e-items'));
    },
  }));
  $('#e-save').addEventListener('click', () => { if (saveWork()) { toast('Salvestatud'); show('diary'); } });
  $('#e-del').addEventListener('click', () => {
    if (!confirm(`Eemaldada „${work.name}“ päevikust?`)) return;
    deleteEntry(original);
    work = null; original = null;
    show('diary'); toast('Eemaldatud');
  });
  $('#e-asnew').addEventListener('click', () => {
    if (!work.items.length) return toast('Koostisosi pole');
    const taken = new Set(recipes().map(r => r.name));
    let name = work.name.trim() || 'Nimetu retsept';
    if (taken.has(name)) { let i = 2; while (taken.has(`${name} (${i})`)) i++; name = `${name} (${i})`; }
    name = prompt('Uue retsepti nimi', name);
    if (name == null) return;
    const r = recipeFromEntry(work, name.trim() || work.name);
    sync.change(RECIPES, { op: 'upsert', item: r }, 'Uus retsept: ' + r.name);
    work.sourceRecipeId = r.id; work.name = r.name;
    $('#e-name').value = r.name;
    saveWork();
    renderEditor();
    toast('Salvestatud uue retseptina');
  });

  register('entry', {
    title: 'Toidukord',
    nav: 'diary',
    render: entry => renderEditor(entry),
    leave: leaveEditor,
  });
}

export const flushEntryEditor = () => { if (dirty()) saveWork(); };
