import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, num, matches, normCode, dateKey, addDays, monthOf, b64ToUtf8, utf8ToB64, esc } from '../js/util.js';
import { forGrams, recipeTotals, recipeBaseWeight, kcalFromMacros, add, scale } from '../js/nutrition.js';
import { buildProduct, findByBarcode } from '../js/models/products.js';
import { readFileData, applyOp, commitMessage, DataError } from '../js/models/files.js';
import { parseOff } from '../js/off.js';

test('otsing ei sõltu täppidest ega suurtähtedest', () => {
  assert.equal(norm('Jõgurt ÄÖÜ'), 'jogurt aou');
  assert.ok(matches('jogurt', 'Kreeka jõgurt'));
  assert.ok(matches('банан', 'Банан'));
  assert.ok(matches('kreeka 10', 'Kreeka jogurt 10%'));
  assert.ok(!matches('piim', 'Kreeka jogurt'));
});

test('arvud komaga ja tühjad väärtused', () => {
  assert.equal(num('4,5'), 4.5);
  assert.equal(num(' 12 '), 12);
  assert.equal(num(''), null);
  assert.equal(num('abc'), null);
  assert.equal(num(0), 0);
});

test('ribakood eesnullidega', () => {
  assert.equal(normCode('04740012345678'), '4740012345678');
  const list = [{ id: 'a', name: 'X', barcode: '4740012345678' }];
  assert.equal(findByBarcode(list, '04740012345678').id, 'a');
  assert.equal(findByBarcode(list, '123'), null);
});

test('kuupäevad kohaliku aja järgi', () => {
  assert.equal(dateKey(new Date(2026, 11, 29, 0, 30)), '2026-12-29'); // 00:30 on sama päev
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30'); // suveaja vahetus
  assert.equal(monthOf('2026-12-29'), '2026-12');
});

test('base64 täpitähtede ja kirillitsaga', () => {
  const s = 'Õun, jäätis, банан 🍌';
  assert.equal(b64ToUtf8(utf8ToB64(s)), s);
});

test('esc kaitseb HTML-i eest', () => {
  assert.equal(esc('<img src=x onerror="a()">'), '&lt;img src=x onerror=&quot;a()&quot;&gt;');
});

test('KBJU arvutused', () => {
  const yog = { kcal: 122, p: 4.5, f: 10, c: 3.6 };
  assert.deepEqual(forGrams(yog, 200), { kcal: 244, p: 9, f: 20, c: 7.2 });
  assert.equal(kcalFromMacros({ p: 10, f: 10, c: 10 }), 170);
  assert.deepEqual(add({ kcal: 1, p: 1, f: 1, c: 1 }, { kcal: 2, p: 2, f: 2, c: 2 }), { kcal: 3, p: 3, f: 3, c: 3 });
  assert.deepEqual(scale({ kcal: 100, p: 10, f: 4, c: 2 }, 0.5), { kcal: 50, p: 5, f: 2, c: 1 });
});

test('retsepti summa, toote kustutamine ja valmis kaal', () => {
  const products = { oat: { kcal: 372, p: 12.5, f: 7, c: 59 }, milk: { kcal: 50, p: 3.2, f: 2.5, c: 4.7 } };
  const get = id => products[id];
  const r = { items: [{ productId: 'oat', grams: 60 }, { productId: 'milk', grams: 200 }, { productId: 'gone', grams: 50 }], cooked: 400 };
  const t = recipeTotals(r, get);
  assert.equal(Math.round(t.kcal), 323);
  assert.equal(t.grams, 310);
  assert.equal(recipeBaseWeight(r, t), 400);
  assert.equal(recipeBaseWeight({ ...r, cooked: '' }, t), 310);
  // päeviku koopias on per100 real endal ja toodet ei vaadata
  const copy = { items: [{ per100: { kcal: 100, p: 1, f: 1, c: 1 }, grams: 50 }] };
  assert.equal(recipeTotals(copy, () => null).kcal, 50);
});

test('toote vormi kontroll', () => {
  assert.match(buildProduct([], { id: '1', name: '' }).error, /nimetus/);
  assert.match(buildProduct([], { id: '1', name: 'X' }).error, /energia/);
  assert.match(buildProduct([], { id: '1', name: 'X', kcal: '-5' }).error, /negatiiv/);
  const ok = buildProduct([], { id: '1', name: ' Piim ', p: '3,2', f: '2,5', c: '4,7' });
  assert.equal(ok.item.name, 'Piim');
  assert.equal(ok.item.kcal, 54);
  const dup = buildProduct([{ id: '2', name: 'Teine', barcode: '123456' }], { id: '1', name: 'X', kcal: 1, barcode: '123456' });
  assert.match(dup.error, /ribakoodiga/);
});

test('andmefaili lugemine ja vigase faili tagasilükkamine', () => {
  assert.deepEqual(readFileData('x.json', null), { items: [] });
  assert.equal(readFileData('x.json', { version: 1, items: [{ id: 'a' }] }).items.length, 1);
  assert.equal(readFileData('x.json', [{ id: 'a' }]).items.length, 1);
  assert.throws(() => readFileData('x.json', { foo: 1 }), DataError);
  assert.throws(() => readFileData('x.json', { version: 1, items: [{ name: 'ilma id-ta' }] }), DataError);
  assert.throws(() => readFileData('x.json', { version: 99, items: [] }), /uuema/);
});

test('muudatuste rakendamine on korduvrakendatav', () => {
  const items = [{ id: 'a', n: 1 }];
  const ops = [{ op: 'upsert', item: { id: 'b', n: 2 } }, { op: 'upsert', item: { id: 'a', n: 3 } }, { op: 'delete', id: 'b' }];
  ops.forEach(o => applyOp(items, o));
  ops.forEach(o => applyOp(items, o)); // teist korda: sama tulemus
  assert.deepEqual(items, [{ id: 'a', n: 3 }]);
  assert.equal(commitMessage([{ msg: 'A' }, { msg: 'A' }, { msg: 'B' }]), 'A; B');
});

test('Open Food Factsi vastuse lugemine', () => {
  const p = parseOff({ status: 1, product: { product_name: 'Kaerahelbed', brands: 'Tartu Mill, X', nutriments: { energy_100g: 1556, proteins_100g: 12.53, fat_100g: 7, carbohydrates_100g: 59 } } });
  assert.deepEqual(p, { name: 'Tartu Mill Kaerahelbed', kcal: 372, p: 12.5, f: 7, c: 59 });
  assert.equal(parseOff({ status: 0 }), null);
});
