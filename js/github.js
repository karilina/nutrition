// Ainult suhtlus GitHubi API-ga. Ei tea midagi toodetest ega retseptidest:
// loeb ja kirjutab JSON-faile privaatses repos.
import { b64ToUtf8, utf8ToB64 } from './util.js';

export class GhError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

export function errText(e) {
  if (e instanceof TypeError) return 'Võrguühendus puudub';
  switch (e?.status) {
    case 401: return 'Token ei kehti';
    case 403: return 'Tokenil pole õigusi';
    case 404: return 'Repot ei leitud';
    default: return e?.message || 'Viga';
  }
}

export class GitHubRepo {
  // getConfig() → { owner, repo, token }; loetakse igal päringul, et seadete muutus mõjuks kohe
  constructor(getConfig, fetchImpl = (...a) => fetch(...a)) {
    this.getConfig = getConfig;
    this.fetch = fetchImpl;
  }

  get ready() { const c = this.getConfig(); return !!(c.owner && c.repo && c.token); }

  async request(path, { method = 'GET', body, accept, raw } = {}) {
    const c = this.getConfig();
    const url = `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${path}`;
    const headers = { 'Accept': accept || 'application/vnd.github+json', 'Authorization': `Bearer ${c.token}` };
    if (body) headers['Content-Type'] = 'application/json';
    const r = await this.fetch(url, { method, body: body ? JSON.stringify(body) : undefined, headers, cache: 'no-store' });
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).message || ''; } catch { /* pole JSON */ }
      throw new GhError(r.status, m || ('HTTP ' + r.status));
    }
    if (raw) return r.text();
    return r.status === 204 ? null : r.json();
  }

  repoInfo() { return this.request(''); }

  // → { data, sha } või null, kui faili pole
  async getJson(path) {
    let j;
    try { j = await this.request(`/contents/${path}`); }
    catch (e) { if (e.status === 404) return null; throw e; }
    if (Array.isArray(j)) throw new GhError(0, `${path} on kaust, mitte fail`);
    const text = (j.content && j.encoding === 'base64')
      ? b64ToUtf8(j.content)
      : await this.request(`/contents/${path}`, { accept: 'application/vnd.github.raw+json', raw: true }); // suur fail
    let data;
    try { data = JSON.parse(text || 'null'); }
    catch { throw new GhError(0, `${path} on vigane JSON, ei kirjuta üle`); }
    return { data, sha: j.sha };
  }

  async putJson(path, data, sha, message) {
    const body = { message, content: utf8ToB64(JSON.stringify(data, null, 1) + '\n') };
    if (sha) body.sha = sha;
    const j = await this.request(`/contents/${path}`, { method: 'PUT', body });
    return j.content.sha;
  }

  async deleteFile(path, sha, message) {
    await this.request(`/contents/${path}`, { method: 'DELETE', body: { message, sha } });
  }

  // Kausta failid: [{ name, path, sha }]; kausta puudumisel []
  async listDir(path) {
    try {
      const j = await this.request(`/contents/${path}`);
      return Array.isArray(j) ? j.filter(x => x.type === 'file').map(x => ({ name: x.name, path: x.path, sha: x.sha })) : [];
    } catch (e) { if (e.status === 404) return []; throw e; }
  }
}
