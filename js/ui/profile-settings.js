// Seadete plokk „Päeva eesmärk“ (salvestub profile.json-i, kehtib kõigis seadmetes)
import { $, toast, errorNote } from './dom.js';
import { sync } from '../app.js';
import { PROFILE, getProfile, buildGoals } from '../models/profile.js';
import { fmtIn } from '../util.js';
import { addSettingsSection } from './settings-view.js';

function render() {
  const g = getProfile(sync.items(PROFILE)).goals;
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = fmtIn(v ?? ''); };
  set('#g-kcal', g.kcal); set('#g-p', g.p); set('#g-f', g.f); set('#g-c', g.c);
}

function save() {
  const res = buildGoals({ kcal: $('#g-kcal').value, p: $('#g-p').value, f: $('#g-f').value, c: $('#g-c').value });
  if (res.error) { $('#g-err').innerHTML = errorNote(res.error); return; }
  $('#g-err').innerHTML = '';
  const prof = getProfile(sync.items(PROFILE));
  sync.change(PROFILE, { op: 'upsert', item: { ...prof, goals: res.goals, updated: new Date().toISOString() } }, 'Päeva eesmärk muudetud');
  toast('Eesmärk salvestatud');
}

export function initProfileSettings() {
  $('#g-save').addEventListener('click', save);
  addSettingsSection({ render, exportInto: data => { data.profile = sync.items(PROFILE); } });
}
