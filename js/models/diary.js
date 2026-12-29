// Päeviku reeglid (puhtad funktsioonid).
// Päevik on kuude kaupa: diary/2026-12.json. Iga kirje on koopia: nimi ja KBJU
// salvestatakse lisamise hetkel, nii et toote hilisem muutmine ajalugu ei muuda.
import { uid, monthOf, parseDateKey } from '../util.js';
import { forGrams, add, zero } from '../nutrition.js';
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

// Kirjete tüübid: igal tüübil oma arvutus. Uus tüüp (nt retsept) lisatakse siia.
const entryTypes = {
  product: e => forGrams(e.per100, e.grams),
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
