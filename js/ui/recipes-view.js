// Vaated „Retseptid“ (nimekiri) ja „Retsept“ (ühe retsepti muutmine)
import { $, $$, esc, toast } from './dom.js';
import { register, show } from './router.js';
import { sync, recipes, productById } from '../app.js';
import { RECIPES, newRecipe, isEmptyRecipe, sameRecipe } from '../models/recipes.js';
import { PRODUCTS } from '../models/products.js';
import { num, fmt, fmtIn, matches, byName, uid, clone } from '../util.js';
import { recipeTotals } from '../nutrition.js';
import { openProductPicker } from './picker.js';
import { renderIngredients, focusLastIngredient, totalsTable } from './ingredients.js';

/* ---- Nimekiri ---- */
function renderList() {
  const q = $('#q-recipes').value;
  const all = recipes();
  const list = all.filter(r => matches(q, r.name, ...(r.items || []).map(it => productById(it.productId)?.name || ''))).sort(byName);
  $('#list-recipes').innerHTML = list.map(r => {
    const t = recipeTotals(r, productById), sv = num(r.servings);
    const parts = r.kind === 'batch'
      ? ['Partii', `${fmt(t.kcal / (num(r.cooked) || 1) * 100, 0)} kcal / 100 g valmis`]
      : [`${(r.items || []).length} koostisosa`, `${fmt(t.kcal, 0)} kcal kokku`];
    if (sv) parts.push(`${fmt(t.kcal / sv, 0)} kcal portsjon`);
    return `<button class="item" data-id="${esc(r.id)}"><div class="name">${esc(r.name || 'Nimetu retsept')}</div><div class="meta">${parts.join(' · ')}</div></button>`;
  }).join('');
  $('#empty-recipes').innerHTML = list.length ? '' : (all.length ? 'Midagi ei leitud.' : 'Retsepte veel pole.<br>Vajuta „+ Uus“.');
  $$('#list-recipes .item').forEach(b => b.addEventListener('click', () => show('recipe', b.dataset.id)));
}

/* ---- Üks retsept ---- */
// Lisanupud retsepti vaatesse (nt „+ Päevikusse“), mida teised moodulid saavad lisada
const viewActions = [];
export const addRecipeViewAction = fn => viewActions.push(fn);
function drawActions() {
  $('#r-actions').innerHTML = viewActions.map((fn, i) => `<button class="btn" data-act="${i}">${esc(fn(cur).label)}</button>`).join('');
  $$('#r-actions [data-act]').forEach(b => b.addEventListener('click', () => { saveNow(); viewActions[+b.dataset.act](clone(cur)).run(); }));
}

let cur = null;        // avatud retsepti koopia; salvestatakse automaatselt
let curSaved = false;  // kas see on juba andmetes olemas
let timer = null;

function saveSoon() { clearTimeout(timer); timer = setTimeout(saveNow, 700); }

function saveNow() {
  clearTimeout(timer); timer = null;
  if (!cur) return;
  if (!curSaved && isEmptyRecipe(cur)) return; // tühja uut retsepti ei salvesta
  const stored = recipes().find(x => x.id === cur.id);
  if (stored && sameRecipe(stored, cur)) return;
  const item = { ...clone(cur), updated: new Date().toISOString() };
  sync.change(RECIPES, { op: 'upsert', item }, (curSaved ? 'Muudetud retsept: ' : 'Uus retsept: ') + (cur.name || 'nimetu'));
  curSaved = true;
}

function renderRecipe(arg) {
  if (arg === 'new') {
    cur = newRecipe(); curSaved = false;
    setTimeout(() => $('#r-name').focus(), 50);
  } else if (arg) {
    const r = recipes().find(x => x.id === arg);
    if (!r) return show('recipes');
    cur = clone(r); curSaved = true;
  }
  if (!cur) return show('recipes');
  const set = (sel, v) => { if (document.activeElement !== $(sel)) $(sel).value = v; };
  set('#r-name', cur.name);
  set('#r-servings', fmtIn(cur.servings));
  set('#r-cooked', fmtIn(cur.cooked));
  set('#r-notes', cur.notes || '');
  drawItems();
  drawTotals();
  drawActions();
}
const drawItems = () => renderIngredients($('#r-items'), cur.items, () => { drawTotals(); saveSoon(); });
const drawTotals = () => { $('#r-totals').innerHTML = totalsTable(cur); };

function addIngredient(p) {
  cur.items.push({ id: uid(), productId: p.id, grams: '' });
  drawItems(); drawTotals(); saveSoon();
  focusLastIngredient($('#r-items'));
}

export function initRecipesView() {
  $('#q-recipes').addEventListener('input', renderList);
  $('#add-recipe').addEventListener('click', () => show('recipe', 'new'));
  $('#r-name').addEventListener('input', e => { cur.name = e.target.value; saveSoon(); });
  $('#r-servings').addEventListener('input', e => { cur.servings = num(e.target.value) ?? ''; drawTotals(); saveSoon(); });
  $('#r-cooked').addEventListener('input', e => { cur.cooked = num(e.target.value) ?? ''; drawTotals(); saveSoon(); });
  $('#r-notes').addEventListener('input', e => { cur.notes = e.target.value; saveSoon(); });
  $('#r-back').addEventListener('click', () => show('recipes'));
  $('#r-add').addEventListener('click', () => openProductPicker({ onPick: addIngredient }));
  $('#r-del').addEventListener('click', () => {
    if (!cur || !confirm(`Kustutada retsept „${cur.name || 'nimetu'}“?`)) return;
    clearTimeout(timer);
    if (curSaved) sync.change(RECIPES, { op: 'delete', id: cur.id }, 'Kustutatud retsept: ' + (cur.name || 'nimetu'));
    cur = null; show('recipes'); toast('Kustutatud');
  });

  register('recipes', {
    title: 'Retseptid',
    render: renderList,
    onData: (path) => { if (path === RECIPES || path === PRODUCTS) renderList(); },
  });
  register('recipe', {
    title: 'Retsept',
    nav: 'recipes',
    render: renderRecipe,
    leave: () => { saveNow(); cur = null; },
    // Teise seadme muudatusi avatud retseptile peale ei kirjuta; tootenimed ja väärtused värskendame
    onData: (path, kind, active) => { if (active && cur && path === PRODUCTS) { drawItems(); drawTotals(); } },
  });
}

// Rakendus läheb taustale: salvesta pooleli olev retsept kohe
export const flushRecipeEditor = () => saveNow();
