// Sünkroonimine: hoiab iga andmefaili koopiat seadmes, kogub muudatused järjekorda
// ja saadab need GitHubi. Ei tea, mis failides on — töötab iga { items } failiga.
import { readFileData, writeFileData, applyOp, commitMessage } from './models/files.js';
import { errText } from './github.js';
import { sleep } from './util.js';

export class Sync {
  /**
   * @param repo     GitHubRepo-laadne objekt (getJson, putJson, deleteFile, ready)
   * @param storage  { get(key, default), set(key, value), del(key) } — tavaliselt localStorage
   * @param opts     { delay: ms enne saatmist (muudatused kogutakse kokku),
   *                  onChange(path?, 'local'|'remote') — path puudub, kui muutus ainult olek }
   */
  constructor(repo, storage, { delay = 2000, onChange = () => {} } = {}) {
    this.repo = repo;
    this.storage = storage;
    this.delay = delay;
    this.onChange = onChange;
    this.files = {};       // path → { items, sha, loaded }
    this.pending = {};     // path → [op]
    this.timers = {};
    this.locks = {};
    this.busy = 0;
    this.error = null;
    this.migrateLegacy();
    for (const path of this.storage.get('pendingPaths', [])) {
      const ops = this.storage.get('pending:' + path, []);
      if (ops.length) this.pending[path] = ops;
    }
  }

  // v1.0.0–v1.0.1 hoidis vahemälu teiste võtmete all. Tõstame need ümber, et
  // saatmata muudatused ei kaoks.
  migrateLegacy() {
    const s = this.storage;
    const oldPending = s.get('pending', null);
    for (const kind of ['products', 'recipes']) {
      const items = s.get('cache.' + kind, null);
      if (items) {
        const sha = (s.get('cache.sha', {}) || {})[kind] || null;
        s.set('file:' + kind + '.json', { items, sha });
        s.del('cache.' + kind);
      }
      const ops = oldPending?.[kind];
      if (ops?.length) {
        s.set('pending:' + kind + '.json', ops);
        const paths = new Set(s.get('pendingPaths', [])); paths.add(kind + '.json');
        s.set('pendingPaths', [...paths]);
      }
    }
    if (oldPending) s.del('pending');
    s.del('cache.sha');
  }

  file(path) {
    if (!this.files[path]) {
      const cached = this.storage.get('file:' + path, null);
      this.files[path] = { items: cached?.items || [], sha: cached?.sha || null, loaded: false };
    }
    return this.files[path];
  }
  items(path) { return this.file(path).items; }
  knownPaths() { return Object.keys(this.files); }
  isLoaded(path) { return this.file(path).loaded; }
  hasPending() { return Object.values(this.pending).some(p => p.length); }

  status() {
    if (!this.repo.ready) return { state: 'off' };
    if (this.error) return { state: 'error', text: this.error };
    if (this.busy) return { state: 'busy' };
    if (this.hasPending()) return { state: 'pending' };
    return { state: 'ok' };
  }

  persist(path) {
    const f = this.file(path);
    this.storage.set('file:' + path, { items: f.items, sha: f.sha });
    const ops = this.pending[path] || [];
    if (ops.length) this.storage.set('pending:' + path, ops); else this.storage.del('pending:' + path);
    this.storage.set('pendingPaths', Object.keys(this.pending).filter(p => this.pending[p].length));
  }

  // Ühe faili toimingud käivad järjest (laadimine ja salvestamine ei sega teineteist)
  withLock(path, fn) {
    const prev = this.locks[path] || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    this.locks[path] = next.catch(() => {});
    return next;
  }

  async track(fn) {
    this.busy++; this.onChange();
    try { return await fn(); }
    finally { this.busy--; this.onChange(); }
  }

  /* ---- muudatused ---- */
  change(path, op, msg) {
    const f = this.file(path);
    op = { ...op, msg };
    applyOp(f.items, op);
    (this.pending[path] ||= []).push(op);
    this.persist(path);
    this.onChange(path, 'local');
    this.schedule(path);
  }

  schedule(path, delay = this.delay) {
    clearTimeout(this.timers[path]);
    this.timers[path] = setTimeout(() => { this.flush(path).catch(() => {}); }, delay);
  }

  // Saada kohe kõik ootel muudatused (nt rakendus läheb taustale)
  flushAll() {
    return Promise.all(Object.keys(this.pending).filter(p => this.pending[p].length).map(p => {
      clearTimeout(this.timers[p]);
      return this.flush(p).catch(() => {});
    }));
  }

  flush(path) {
    if (!this.repo.ready) { this.onChange(); return Promise.resolve(); }
    return this.withLock(path, () => this.track(async () => {
      const f = this.file(path);
      try {
        while ((this.pending[path] || []).length) {
          const batch = this.pending[path].slice();
          const message = commitMessage(batch);
          let done = false;
          for (let attempt = 0; attempt < 4 && !done; attempt++) {
            try {
              f.sha = await this.repo.putJson(path, writeFileData(f.items), f.sha, message);
              done = true;
            } catch (e) {
              if (e.status !== 409 && e.status !== 422) throw e;
              // Teine seade muutis faili vahepeal: võtame värske versiooni ja paneme muudatused peale
              await this.refresh(path);
              await sleep(250 * (attempt + 1));
            }
          }
          if (!done) throw new Error('Salvestamise konflikt, proovi uuesti');
          this.pending[path].splice(0, batch.length);
          this.persist(path);
        }
        this.error = null;
      } catch (e) {
        this.error = errText(e);
        throw e;
      }
    }));
  }

  // Loe fail GitHubist ja pane ootel muudatused peale (ilma lukuta; kutsuja hoiab lukku)
  async refresh(path) {
    const remote = await this.repo.getJson(path);
    const { items } = readFileData(path, remote?.data ?? null);
    for (const op of this.pending[path] || []) applyOp(items, op);
    const f = this.file(path);
    f.items = items; f.sha = remote?.sha || null; f.loaded = true;
    this.persist(path);
    this.onChange(path, 'remote');
  }

  load(path) {
    if (!this.repo.ready) return Promise.resolve(false);
    return this.withLock(path, () => this.track(async () => {
      try { await this.refresh(path); this.error = null; return true; }
      catch (e) { this.error = errText(e); return false; }
    })).then(ok => { if (ok && this.pending[path]?.length) this.schedule(path, 50); return ok; });
  }

  async loadAll(paths) {
    const res = await Promise.all(paths.map(p => this.load(p)));
    return res.every(Boolean);
  }

  // Kustuta terve fail GitHubist (nt päeviku kuu)
  removeFile(path, message) {
    return this.withLock(path, () => this.track(async () => {
      clearTimeout(this.timers[path]);
      const remote = await this.repo.getJson(path).catch(e => { if (e.status === 404) return null; throw e; });
      if (remote) await this.repo.deleteFile(path, remote.sha, message);
      delete this.pending[path];
      this.files[path] = { items: [], sha: null, loaded: true };
      this.storage.del('file:' + path);
      this.persist(path);
      this.onChange(path, 'remote');
    }));
  }

  // Unusta failid, mida rakendus enam ei vaja (ei kustuta GitHubist)
  forgetLocal(path) {
    if (this.pending[path]?.length) return;
    delete this.files[path];
    this.storage.del('file:' + path);
  }
}
