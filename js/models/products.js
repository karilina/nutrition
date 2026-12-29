// Toodete reeglid (puhtad funktsioonid, ei puuduta lehte ega võrku)
import { num, normCode } from '../util.js';
import { kcalFromMacros } from '../nutrition.js';

export const PRODUCTS = 'products.json';

export function findByBarcode(products, code) {
  const c = normCode(code);
  return c ? products.find(p => p.barcode && normCode(p.barcode) === c) || null : null;
}

// Vormi väärtused → { item } või { error }
export function buildProduct(products, { id, name, barcode, kcal, p, f, c }) {
  name = String(name || '').trim();
  barcode = String(barcode || '').trim();
  const vals = { p: num(p), f: num(f), c: num(c) };
  let k = num(kcal);
  if (!name) return { error: 'Lisa toote nimetus.' };
  if (k == null && vals.p == null && vals.f == null && vals.c == null) return { error: 'Lisa vähemalt energia või valgud/rasvad/süsivesikud.' };
  if ([k, vals.p, vals.f, vals.c].some(v => v != null && v < 0)) return { error: 'Väärtused ei saa olla negatiivsed.' };
  if (barcode) {
    const other = findByBarcode(products, barcode);
    if (other && other.id !== id) return { error: `Selle ribakoodiga on juba toode „${other.name}“.` };
  }
  if (k == null) k = kcalFromMacros(vals);
  return { item: { id, name, barcode, kcal: k, p: vals.p ?? 0, f: vals.f ?? 0, c: vals.c ?? 0, updated: new Date().toISOString() } };
}

// Toote toiteväärtus 100 g kohta (koopia päeviku jaoks)
export const per100Of = p => ({ kcal: num(p.kcal) || 0, p: num(p.p) || 0, f: num(p.f) || 0, c: num(p.c) || 0 });
