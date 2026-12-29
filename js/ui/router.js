// Vaadete vahetamine. Vaated registreerivad end siin ega impordi üksteist navigeerimiseks.
import { $, $$ } from './dom.js';

const views = {};
let current = null;

/**
 * @param name  vaate nimi (vastab elemendile #view-<name>)
 * @param view  { title, nav, render(arg), leave(), onData(path, kind) }
 */
export function register(name, view) { views[name] = view; }

export function show(name, arg) {
  const v = views[name];
  if (!v) return;
  if (current && current !== name) views[current].leave?.();
  current = name;
  $$('.view').forEach(el => el.classList.toggle('active', el.id === 'view-' + name));
  $$('nav button').forEach(b => b.classList.toggle('active', b.dataset.nav === (v.nav || name)));
  $('#title').textContent = v.title;
  v.render?.(arg);
  window.scrollTo(0, 0);
}

export const currentView = () => current;

// Andmed muutusid: anna teada kõigile vaadetele (iga vaade otsustab ise, kas joonistada uuesti)
export function notifyData(path, kind) {
  for (const [name, v] of Object.entries(views)) v.onData?.(path, kind, name === current);
}

export function leaveCurrent() { if (current) views[current].leave?.(); }
