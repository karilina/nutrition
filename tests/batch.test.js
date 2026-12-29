import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batchRecipe } from '../js/models/recipes.js';
import { recipeEntry, recipeEntryMacros } from '../js/models/diary.js';

const chicken = { id: 'ch', name: 'Kana rinnafilee', kcal: 110, p: 23, f: 1.5, c: 0 };

test('valmis partii: 150 g valmis kana = 150/720 osa 1000 g toorest', () => {
  const { item } = batchRecipe(chicken, 1000, 720, '29.12');
  assert.equal(item.name, 'Kana rinnafilee, valmis');
  assert.equal(item.kind, 'batch');
  assert.match(item.notes, /1000 g toorainet → 720 g valmis \(72%\)/);
  const e = recipeEntry(item, id => (id === 'ch' ? chicken : null), '2026-12-29', 'louna', { mode: 'grams', value: 150 });
  const m = recipeEntryMacros(e);
  assert.equal(Math.round(m.kcal), Math.round(1100 * 150 / 720)); // 229
  assert.equal(Math.round(m.p * 10) / 10, Math.round(230 * 150 / 720 * 10) / 10);
});

test('valmis partii: vigased kaalud', () => {
  assert.ok(batchRecipe(chicken, 0, 100).error);
  assert.ok(batchRecipe(chicken, 1000, '').error);
  assert.ok(batchRecipe(chicken, 100, 1000).error); // 10× — ilmselt näpuviga
  assert.ok(!batchRecipe({ id: 'b', name: 'Tatar' }, 100, 280).error); // tangud imavad vett
});
