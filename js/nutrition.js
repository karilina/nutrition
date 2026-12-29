// Toiteväärtuse arvutused. Ainult numbrid sisse ja välja — ei tea midagi lehest ega GitHubist.
import { num } from './util.js';

export const MAC = ['kcal', 'p', 'f', 'c'];
export const zero = () => ({ kcal: 0, p: 0, f: 0, c: 0 });

export const scale = (m, factor) => ({ kcal: m.kcal * factor, p: m.p * factor, f: m.f * factor, c: m.c * factor });

export function add(...list) {
  const t = zero();
  for (const m of list) if (m) MAC.forEach(k => { t[k] += m[k] || 0; });
  return t;
}

// per100 = {kcal,p,f,c} 100 g kohta (toode või toote koopia päevikus)
export function forGrams(per100, grams) {
  const g = num(grams) || 0;
  const r = zero();
  if (per100) MAC.forEach(k => { r[k] = (num(per100[k]) || 0) * g / 100; });
  return r;
}

// Kui kcal puudub, arvutame valkudest, rasvadest ja süsivesikutest (4/9/4)
export const kcalFromMacros = ({ p, f, c }) => Math.round(4 * (num(p) || 0) + 9 * (num(f) || 0) + 4 * (num(c) || 0));

// Retsepti rida: { productId, grams } → per100 võetakse getProduct kaudu
// või rea enda koopiast (päeviku retseptikoopiates on per100 sees)
export function lineMacros(line, getProduct) {
  const per100 = line.per100 || (getProduct && getProduct(line.productId));
  return forGrams(per100, line.grams);
}

export function recipeTotals(recipe, getProduct) {
  const t = zero();
  let grams = 0;
  for (const line of recipe.items || []) {
    const m = lineMacros(line, getProduct);
    MAC.forEach(k => { t[k] += m[k]; });
    grams += num(line.grams) || 0;
  }
  return { ...t, grams };
}

// Retsepti kaal, millest „100 g“ ja grammides söödud kogus arvutatakse:
// valmis toidu kaal, kui see on teada, muidu toorainete summa
export function recipeBaseWeight(recipe, totals) {
  return num(recipe.cooked) || totals.grams || 0;
}
