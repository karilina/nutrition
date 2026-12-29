import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productEntry, entryMacros, dayEntries, mealEntries, totalOf, recentProducts, diaryPath, isDiaryPath, monthOfPath, shortDate, weekday } from '../js/models/diary.js';
import { getProfile, buildGoals, hasGoals } from '../js/models/profile.js';

const yog = { id: 'y', name: 'Jogurt', kcal: 122, p: 4.5, f: 10, c: 3.6 };
const milk = { id: 'm', name: 'Piim', kcal: 50, p: 3.2, f: 2.5, c: 4.7 };

test('päeviku kirje on koopia: toote muutmine ei muuda ajalugu', () => {
  const p = { ...yog };
  const e = productEntry(p, 200, '2026-12-29', 'hommik');
  p.kcal = 999; p.name = 'Muudetud';
  assert.equal(e.name, 'Jogurt');
  assert.equal(entryMacros(e).kcal, 244);
});

test('päeva ja toidukorra summad', () => {
  const items = [
    productEntry(yog, 200, '2026-12-29', 'hommik'),
    productEntry(milk, 100, '2026-12-29', 'louna'),
    productEntry(milk, 300, '2026-12-28', 'louna'),
  ];
  const day = dayEntries(items, '2026-12-29');
  assert.equal(day.length, 2);
  assert.equal(totalOf(day).kcal, 294);
  assert.equal(totalOf(mealEntries(day, 'louna')).kcal, 50);
});

test('viimati kasutatud tooted', () => {
  const a = { ...productEntry(yog, 150, '2026-12-28', 'hommik'), created: '2026-12-28T08:00:00Z' };
  const b = { ...productEntry(milk, 200, '2026-12-29', 'hommik'), created: '2026-12-29T08:00:00Z' };
  const c = { ...productEntry(yog, 180, '2026-12-29', 'louna'), created: '2026-12-29T12:00:00Z' };
  assert.deepEqual(recentProducts([a, b, c]), [{ productId: 'y', grams: 180 }, { productId: 'm', grams: 200 }]);
});

test('päeviku failid kuude kaupa', () => {
  assert.equal(diaryPath('2026-12-29'), 'diary/2026-12.json');
  assert.ok(isDiaryPath('diary/2027-01.json'));
  assert.ok(!isDiaryPath('products.json'));
  assert.equal(monthOfPath('diary/2027-01.json'), '2027-01');
  assert.equal(shortDate('2026-01-05'), '5.1');
  assert.equal(weekday('2026-12-29'), 'T'); // teisipäev
});

test('profiil ja eesmärgid', () => {
  assert.ok(!hasGoals(getProfile([])));
  const p = getProfile([{ id: 'profile', goals: { kcal: 1800 } }]);
  assert.equal(p.goals.kcal, 1800);
  assert.equal(p.goals.p, null);
  assert.ok(hasGoals(p));
  assert.deepEqual(buildGoals({ kcal: '1800', p: '120,5', f: '', c: '' }).goals, { kcal: 1800, p: 120.5, f: null, c: null });
  assert.match(buildGoals({ kcal: '-1' }).error, /negatiivne/);
});

import { recipeEntry, recipeEntryMacros, eatenFactor, recipeFromEntry, defaultAmount } from '../js/models/diary.js';

const oat = { id: 'oat', name: 'Kaer', kcal: 372, p: 12.5, f: 7, c: 59 };
const products = { oat, m: milk };
const get = id => products[id] || null;
const puder = { id: 'r1', name: 'Puder', items: [{ productId: 'oat', grams: 60 }, { productId: 'm', grams: 200 }, { productId: 'gone', grams: 10 }], servings: 2, cooked: 400 };

test('retsept päevikus: koopia ja söödud kogus', () => {
  const e = recipeEntry(puder, get, '2026-12-29', 'hommik');
  assert.equal(e.items.length, 2); // kustutatud toode jäeti välja
  assert.deepEqual(e.amount, { mode: 'portions', value: 1 });
  assert.equal(Math.round(recipeEntryMacros(e).kcal), 162); // (223,2 + 100) / 2
  e.amount = { mode: 'grams', value: 100 };
  assert.equal(eatenFactor(e), 0.25);
  assert.equal(Math.round(recipeEntryMacros(e).kcal), 81);
});

test('koopia muutmine ei muuda originaali', () => {
  const e = recipeEntry(puder, get, '2026-12-29', 'hommik');
  e.items[0].grams = 100; e.name = 'Suurem puder';
  assert.equal(puder.items[0].grams, 60);
  assert.equal(puder.name, 'Puder');
  // toote hilisem muutmine ei mõjuta koopiat
  oat.kcal = 999;
  assert.equal(e.items[0].per100.kcal, 372);
  oat.kcal = 372;
});

test('ilma portsjoniteta: vaikimisi kogu toit grammides', () => {
  const r = { ...puder, servings: '', cooked: '' };
  assert.deepEqual(defaultAmount(r, get), { mode: 'grams', value: 270 });
  const e = recipeEntry(r, get, '2026-12-29', 'louna');
  assert.deepEqual(e.amount, { mode: 'grams', value: 260 }); // kustutatud toode ei loe
  assert.equal(eatenFactor(e), 1);
  e.amount = { mode: 'portions', value: 1 }; // portsjonid puuduvad → 0, mitte viga
  assert.equal(eatenFactor(e), 0);
});

test('koopiast uus retsept', () => {
  const e = recipeEntry(puder, get, '2026-12-29', 'hommik');
  e.items[1].grams = 250;
  const r = recipeFromEntry(e, 'Puder 2');
  assert.equal(r.name, 'Puder 2');
  assert.notEqual(r.id, puder.id);
  assert.deepEqual(r.items.map(i => [i.productId, i.grams]), [['oat', 60], ['m', 250]]);
  assert.equal(r.servings, 2);
});
