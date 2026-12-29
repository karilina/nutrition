// Retseptide reeglid (puhtad funktsioonid)
import { uid } from '../util.js';

export const RECIPES = 'recipes.json';

export const newRecipe = () => ({ id: uid(), name: '', items: [], servings: '', cooked: '', notes: '' });

export const recipesUsingProduct = (recipes, productId) =>
  recipes.filter(r => (r.items || []).some(it => it.productId === productId));

export function isEmptyRecipe(r) {
  return !String(r.name || '').trim() && !(r.items || []).length && !r.notes;
}

// Kas kaks retsepti erinevad (ignoreerib muutmise aega)
export function sameRecipe(a, b) {
  const strip = r => { const c = { ...r }; delete c.updated; return JSON.stringify(c); };
  return strip(a) === strip(b);
}

// „Valmista“: toorest tootest valmis partii. See on tavaline retsept ühe koostisosa
// ja valmis kaaluga, nii et kogu arvutus käib samamoodi nagu retseptidel.
export function batchRecipe(product, rawGrams, cookedGrams, label = '') {
  const raw = Number(rawGrams), cooked = Number(cookedGrams);
  if (!(raw > 0) || !(cooked > 0)) return { error: 'Sisesta toor- ja valmis kaal.' };
  if (cooked > raw * 5 || cooked < raw / 5) return { error: 'Kaalud tunduvad valed (valmis kaal erineb toorkaalust üle 5 korra).' };
  return {
    item: {
      id: uid(), kind: 'batch',
      name: `${product.name}, valmis`,
      items: [{ id: uid(), productId: product.id, grams: raw }],
      servings: '', cooked,
      notes: `Partii${label ? ' ' + label : ''}: ${raw} g toorainet → ${cooked} g valmis (${Math.round(cooked / raw * 100)}%)`,
      updated: new Date().toISOString(),
    },
  };
}
