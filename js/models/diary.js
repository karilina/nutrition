// Päeviku reeglid (puhtad funktsioonid).
// Päevik on kuude kaupa: diary/2026-12.json. Iga kirje on koopia: nimi ja KBJU
// salvestatakse lisamise hetkel, nii et toote hilisem muutmine ajalugu ei muuda.
import { uid, monthOf, parseDateKey, num, addDays } from '../util.js';
import { forGrams, add, zero, scale, recipeTotals, recipeBaseWeight } from '../nutrition.js';
import { per100Of } from './products.js';

export const MEALS = [
  { id: 'hommik', name: 'Hommikusöök' },
  { id: 'louna', name: 'Lõuna' },
  { id: 'ohtu', name: 'Õhtusöök' },
  { id: 'vahepala', name: 'Vahepala' },
];
export const mealName = id => MEALS.find(m => m.id === id)?.name || id;

export const DIARY_DIR = 'diary';
export const diaryPath = date => `${DIARY_DIR}/${monthOf(date)}.json`;
export const isDiaryPath = path => /^diary\/\d{4}-\d{2}\.json$/.test(path);
export const monthOfPath = path => path.slice(DIARY_DIR.length + 1, -5); // "diary/2026-12.json" → "2026-12"

export function productEntry(product, grams, date, meal) {
  return {
    id: uid(), date, meal, type: 'product',
    productId: product.id, name: product.name,
    grams, per100: per100Of(product),
    created: new Date().toISOString(),
  };
}

/* ---- Retsept päevikus: täielik koopia, mida saab muuta originaali puutumata ---- */
// amount: { mode: 'portions' | 'grams', value }
export function recipeEntry(recipe, getProduct, date, meal, amount) {
  const items = [];
  for (const line of recipe.items || []) {
    const p = getProduct(line.productId);
    if (!p) continue; // kustutatud toode ei andnud ka retseptis midagi
    items.push({ id: uid(), productId: p.id, name: p.name, grams: num(line.grams) || 0, per100: per100Of(p) });
  }
  const e = {
    id: uid(), date, meal, type: 'recipe',
    sourceRecipeId: recipe.id, name: recipe.name || 'Nimetu retsept',
    items, servings: num(recipe.servings) || '', cooked: num(recipe.cooked) || '',
    amount: null,
    created: new Date().toISOString(),
  };
  e.amount = amount || defaultAmount(e); // koopia järgi: kustutatud toodete grammid ei loe
  return e;
}

// Vaikimisi: 1 portsjon, kui portsjonid on teada; muidu kogu toit
// (getProduct pole vaja päeviku koopia puhul, kus per100 on ridadel)
export function defaultAmount(recipe, getProduct) {
  if (num(recipe.servings)) return { mode: 'portions', value: 1 };
  return { mode: 'grams', value: Math.round(recipeBaseWeight(recipe, recipeTotals(recipe, getProduct))) };
}

// Mitu osa kogu toidust söödi (0…)
export function eatenFactor(e) {
  const v = num(e.amount?.value) || 0;
  if (e.amount?.mode === 'portions') {
    const sv = num(e.servings);
    return sv ? v / sv : 0;
  }
  const base = recipeBaseWeight(e, recipeTotals(e));
  return base ? v / base : 0;
}

export const recipeEntryMacros = e => scale(recipeTotals(e), eatenFactor(e));

// Koopia → uus retsept retseptide nimekirja
export function recipeFromEntry(e, name) {
  return {
    id: uid(), name: name || e.name,
    items: e.items.filter(l => l.productId).map(l => ({ id: uid(), productId: l.productId, grams: num(l.grams) || '' })),
    servings: e.servings || '', cooked: e.cooked || '', notes: '',
    updated: new Date().toISOString(),
  };
}

// Kirjete tüübid: igal tüübil oma arvutus
const entryTypes = {
  product: e => forGrams(e.per100, e.grams),
  recipe: recipeEntryMacros,
};
export const registerEntryType = (type, macrosFn) => { entryTypes[type] = macrosFn; };
export const entryMacros = e => (entryTypes[e.type] || (() => zero()))(e);

export const dayEntries = (items, date) =>
  items.filter(e => e.date === date).sort((a, b) => String(a.created).localeCompare(String(b.created)));

export const mealEntries = (entries, meal) => entries.filter(e => e.meal === meal);
export const totalOf = entries => add(...entries.map(entryMacros));

// Viimati kasutatud tooted (uuemad eespool, iga toode üks kord) koos viimati söödud kogusega
export function recentProducts(entries, limit = 8) {
  const seen = new Map();
  const sorted = entries.filter(e => e.type === 'product' && e.productId)
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
  for (const e of sorted) {
    if (!seen.has(e.productId)) seen.set(e.productId, e.grams);
    if (seen.size >= limit) break;
  }
  return [...seen].map(([productId, grams]) => ({ productId, grams }));
}

export function shortDate(date) {
  const d = parseDateKey(date);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

const WEEKDAYS = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
export const weekday = date => WEEKDAYS[parseDateKey(date).getDay()];

/* ---- Ajaloo hoidmine ja kustutamine ---- */
export const RETENTION_OPTIONS = [null, 7, 30, 90]; // null = hoia igavesti

// Esimene päev, mis jääb alles, kui hoitakse `days` päeva (täna kaasa arvatud)
export const keepFrom = (today, days) => addDays(today, -(days - 1));

/**
 * Mida kustutada, kui hoitakse ainult viimased `days` päeva.
 * @param paths  päeviku failid GitHubis (nt ["diary/2026-10.json", ...])
 * @returns { deleteFiles: [path], trimFile: path | null, keepFrom }
 *   deleteFiles — terved kuud, mis on täielikult vanemad
 *   trimFile    — kuu, kust tuleb eemaldada ainult vanemad päevad
 */
export function retentionPlan(paths, today, days) {
  if (!days) return { deleteFiles: [], trimFile: null, keepFrom: null };
  const from = keepFrom(today, days);
  const fromMonth = monthOf(from);
  const diary = paths.filter(isDiaryPath);
  return {
    deleteFiles: diary.filter(p => monthOfPath(p) < fromMonth).sort(),
    trimFile: diary.find(p => monthOfPath(p) === fromMonth) || null,
    keepFrom: from,
  };
}

export const entriesBefore = (items, date) => items.filter(e => String(e.date) < date);

const MONTHS = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
export function monthLabel(month) { // "2026-12" → "detsember 2026"
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
