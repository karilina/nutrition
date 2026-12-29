import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sync } from '../js/sync.js';
import { GhError } from '../js/github.js';

// Võlts-GitHub: hoiab faile mälus ja käitub nagu päris API (sha, konfliktid)
function fakeRepo() {
  const files = {}; let n = 0; const commits = [];
  return {
    files, commits, ready: true,
    async getJson(path) { const f = files[path]; return f ? { data: JSON.parse(f.text), sha: f.sha } : null; },
    async putJson(path, data, sha, message) {
      const f = files[path];
      if ((f && f.sha !== sha) || (!f && sha)) throw new GhError(409, 'conflict');
      files[path] = { text: JSON.stringify(data), sha: 's' + (++n) };
      commits.push(message);
      return files[path].sha;
    },
    async deleteFile(path, sha, message) { delete files[path]; commits.push(message); },
  };
}
function memStorage(init = {}) {
  const m = { ...init };
  return { m, get: (k, d) => (k in m ? JSON.parse(JSON.stringify(m[k])) : d), set: (k, v) => { m[k] = JSON.parse(JSON.stringify(v)); }, del: k => { delete m[k]; } };
}

test('muudatused kogutakse kokku üheks commitiks', async () => {
  const repo = fakeRepo();
  const s = new Sync(repo, memStorage(), { delay: 10 });
  await s.load('products.json');
  s.change('products.json', { op: 'upsert', item: { id: 'a', name: 'A' } }, 'Uus: A');
  s.change('products.json', { op: 'upsert', item: { id: 'b', name: 'B' } }, 'Uus: B');
  await new Promise(r => setTimeout(r, 50)); await s.flushAll();
  assert.deepEqual(repo.commits, ['Uus: A; Uus: B']);
  assert.equal(JSON.parse(repo.files['products.json'].text).items.length, 2);
  assert.equal(s.status().state, 'ok');
});

test('konflikt teise seadmega: mõlema muudatused jäävad alles', async () => {
  const repo = fakeRepo();
  const s = new Sync(repo, memStorage(), { delay: 10000 });
  await s.load('products.json');
  // teine seade kirjutab vahepeal
  repo.files['products.json'] = { text: JSON.stringify({ version: 1, items: [{ id: 'x', name: 'Teine seade' }] }), sha: 'other' };
  s.change('products.json', { op: 'upsert', item: { id: 'a', name: 'Minu' } }, 'Uus: Minu');
  await s.flushAll();
  const names = JSON.parse(repo.files['products.json'].text).items.map(i => i.name).sort();
  assert.deepEqual(names, ['Minu', 'Teine seade']);
});

test('ilma ühenduseta muudatused jäävad seadmesse ja saadetakse hiljem', async () => {
  const repo = fakeRepo(); repo.ready = false;
  const st = memStorage();
  const s = new Sync(repo, st, { delay: 10000 });
  s.change('recipes.json', { op: 'upsert', item: { id: 'r', name: 'Puder' } }, 'Uus retsept');
  await s.flushAll();
  assert.equal(repo.commits.length, 0);
  // rakendus avatakse uuesti (uus Sync samast salvestist) ja ühendus on olemas
  repo.ready = true;
  const s2 = new Sync(repo, st, { delay: 10 });
  assert.equal(s2.items('recipes.json').length, 1);
  await s2.load('recipes.json');
  await new Promise(r => setTimeout(r, 100)); await s2.flushAll();
  assert.equal(JSON.parse(repo.files['recipes.json'].text).items[0].name, 'Puder');
});

test('vigast faili ei kirjutata üle', async () => {
  const repo = fakeRepo();
  repo.getJson = async () => ({ data: { midagi: 'muud' }, sha: 'x' });
  const s = new Sync(repo, memStorage(), { delay: 10 });
  assert.equal(await s.load('products.json'), false);
  assert.match(s.status().text, /vorming/);
});

test('vana versiooni (v1.0.1) vahemälu ja saatmata muudatused tõstetakse ümber', () => {
  const st = memStorage({
    'cache.products': [{ id: 'a', name: 'A' }],
    'cache.recipes': [],
    'cache.sha': { products: 'sha1', recipes: null },
    'pending': { products: [{ op: 'upsert', item: { id: 'a', name: 'A' }, msg: 'Uus toode: A' }], recipes: [] },
  });
  const s = new Sync(fakeRepo(), st);
  assert.equal(s.items('products.json')[0].name, 'A');
  assert.equal(s.file('products.json').sha, 'sha1');
  assert.equal(s.pending['products.json'].length, 1);
  assert.ok(!('cache.products' in st.m) && !('pending' in st.m));
});

test('faili kustutamine', async () => {
  const repo = fakeRepo();
  const s = new Sync(repo, memStorage(), { delay: 10 });
  s.change('diary/2026-01.json', { op: 'upsert', item: { id: 'e' } }, 'x');
  await s.flushAll();
  assert.ok(repo.files['diary/2026-01.json']);
  await s.removeFile('diary/2026-01.json', 'Kustutatud');
  assert.ok(!repo.files['diary/2026-01.json']);
  assert.equal(s.items('diary/2026-01.json').length, 0);
});
