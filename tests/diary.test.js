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
