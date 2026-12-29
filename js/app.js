// Rakenduse ühine olek: seaded, GitHubi ühendus ja sünkroonimine.
// Vaated loevad andmeid siit; otse GitHubi poole nad ei pöördu.
import { GitHubRepo } from './github.js';
import { Sync } from './sync.js';
import { PRODUCTS } from './models/products.js';
import { RECIPES } from './models/recipes.js';

export const APP_VERSION = '1.4.1';

export const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* täis või keelatud */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignoreeri */ } },
};

function defaultOwner() {
  const h = location.hostname;
  return h.endsWith('.github.io') ? h.split('.')[0] : '';
}

// Seadme seaded (token ei lähe kunagi GitHubi ega andmefailidesse)
export const cfg = Object.assign({ owner: defaultOwner(), repo: 'nutrition-data', token: '', off: true }, LS.get('cfg', {}));
export const saveCfg = () => LS.set('cfg', cfg);

export const repo = new GitHubRepo(() => cfg);

const listeners = new Set();
export const onSyncChange = fn => listeners.add(fn);
export const sync = new Sync(repo, LS, { onChange: (path, kind) => listeners.forEach(fn => fn(path, kind)) });

export const products = () => sync.items(PRODUCTS);
export const recipes = () => sync.items(RECIPES);
export const productById = id => products().find(p => p.id === id) || null;
export const recipeById = id => recipes().find(r => r.id === id) || null;

// Failid, mis laaditakse kohe käivitamisel
export const CORE_FILES = [PRODUCTS, RECIPES];
// Lisafailid, mida vaated vajavad (nt avatud päeviku kuu)
const extraFiles = new Set();
export const needFile = path => extraFiles.add(path);
export const allFiles = () => [...CORE_FILES, ...extraFiles];
