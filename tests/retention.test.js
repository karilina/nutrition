import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retentionPlan, keepFrom, entriesBefore, monthLabel } from '../js/models/diary.js';
import { getProfile } from '../js/models/profile.js';

const files = ['diary/2026-09.json', 'diary/2026-10.json', 'diary/2026-11.json', 'diary/2026-12.json', 'products.json', 'recipes.json', 'profile.json'];

test('hoia igavesti: midagi ei kustutata', () => {
  assert.deepEqual(retentionPlan(files, '2026-12-29', null), { deleteFiles: [], trimFile: null, keepFrom: null });
  assert.equal(getProfile([]).retentionDays, null); // vaikimisi igavesti
});

test('7 päeva: alles jääb 23.–29.12, vanemad kuud kustutatakse', () => {
  assert.equal(keepFrom('2026-12-29', 7), '2026-12-23');
  const plan = retentionPlan(files, '2026-12-29', 7);
  assert.deepEqual(plan.deleteFiles, ['diary/2026-09.json', 'diary/2026-10.json', 'diary/2026-11.json']);
  assert.equal(plan.trimFile, 'diary/2026-12.json');
});

test('30 päeva üle kuu piiri: novembrist jääb osa alles', () => {
  const plan = retentionPlan(files, '2026-12-10', 30);
  assert.equal(plan.keepFrom, '2026-11-11');
  assert.deepEqual(plan.deleteFiles, ['diary/2026-09.json', 'diary/2026-10.json']);
  assert.equal(plan.trimFile, 'diary/2026-11.json');
});

test('tooteid, retsepte ega profiili ei puututa kunagi', () => {
  const plan = retentionPlan(files, '2030-01-01', 7);
  assert.ok(plan.deleteFiles.every(p => p.startsWith('diary/')));
  assert.equal(plan.deleteFiles.length, 4);
});

test('vanemad kirjed kuu sees', () => {
  const items = [{ id: 'a', date: '2026-12-01' }, { id: 'b', date: '2026-12-22' }, { id: 'c', date: '2026-12-23' }];
  assert.deepEqual(entriesBefore(items, '2026-12-23').map(e => e.id), ['a', 'b']);
  assert.equal(monthLabel('2026-03'), 'märts 2026');
});
