// Open Food Facts: avalik toodete andmebaas. Saadame ainult ribakoodi.
import { num, norm } from './util.js';

export function parseOff(j) {
  if (!j || j.status !== 1 || !j.product) return null;
  const pr = j.product, n = pr.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n['energy_100g']) != null) kcal = Math.round(num(n['energy_100g']) / 4.184); // kJ → kcal
  const nm = pr.product_name_et || pr.product_name || pr.product_name_en || '';
  const brand = String(pr.brands || '').split(',')[0].trim();
  const name = brand && nm && !norm(nm).includes(norm(brand)) ? `${brand} ${nm}` : (nm || brand);
  const r1 = x => x == null ? '' : Math.round(x * 10) / 10;
  const out = { name: String(name).slice(0, 200), kcal: r1(kcal), p: r1(num(n['proteins_100g'])), f: r1(num(n['fat_100g'])), c: r1(num(n['carbohydrates_100g'])) };
  return (out.name || out.kcal !== '') ? out : null;
}

export async function offLookup(code) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_et,product_name_en,brands,nutriments`, { signal: ctrl.signal });
    if (!r.ok) return null;
    return parseOff(await r.json());
  } catch { return null; }
  finally { clearTimeout(t); }
}
