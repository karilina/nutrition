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
