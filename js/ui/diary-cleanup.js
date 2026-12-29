// Päeviku ajaloo hoidmine ja kustutamine (seadete plokk „Päeviku ajalugu“).
// Puudutab ainult diary/ faile: tooted, retseptid ja profiil jäävad alati alles.
import { $, $$, esc, toast, openSheet, closeSheet } from './dom.js';
import { repo, sync, LS } from '../app.js';
import { PROFILE, getProfile } from '../models/profile.js';
import { DIARY_DIR, isDiaryPath, monthOfPath, monthLabel, retentionPlan, entriesBefore, shortDate } from '../models/diary.js';
import { dateKey } from '../util.js';
import { addSettingsSection } from './settings-view.js';

const profile = () => getProfile(sync.items(PROFILE));

async function diaryFiles() {
  const remote = (await repo.listDir(DIARY_DIR)).map(f => f.path);
  // ka seadmes olevad kuud, mida GitHubis veel pole (saatmata muudatused)
  const local = sync.knownPaths().filter(p => isDiaryPath(p) && sync.items(p).length);
  return [...new Set([...remote, ...local])].filter(isDiaryPath).sort();
}

/**
 * Kustuta kirjed, mis on vanemad kui profiilis valitud. Käivitub kord päevas
 * (või kohe, kui `force`). Tagastab kustutatud kirjete/kuude kokkuvõtte.
 */
export async function runRetention({ force = false } = {}) {
  if (!repo.ready) return null;
  if (!sync.isLoaded(PROFILE) && !(await sync.load(PROFILE))) return null;
  const days = profile().retentionDays;
  if (!days) return null;
  const today = dateKey();
  if (!force && LS.get('retention.lastRun', '') === today) return null;
  try {
    const plan = retentionPlan(await diaryFiles(), today, days);
    for (const p of plan.deleteFiles) {
      await sync.removeFile(p, `Päevik: kustutatud ${monthLabel(monthOfPath(p))} (hoitakse ${days} päeva)`);
    }
    let trimmed = 0;
    if (plan.trimFile && await sync.load(plan.trimFile)) {
      const old = entriesBefore(sync.items(plan.trimFile), plan.keepFrom);
      for (const e of old) sync.change(plan.trimFile, { op: 'delete', id: e.id }, `Päevik: kustutatud kirjed enne ${shortDate(plan.keepFrom)} (hoitakse ${days} päeva)`);
      trimmed = old.length;
    }
    LS.set('retention.lastRun', today);
    return { months: plan.deleteFiles.length, entries: trimmed };
  } catch (e) {
    toast('Vana ajaloo kustutamine ebaõnnestus');
    return null;
  }
}

function render() {
  const d = profile().retentionDays;
  $$('#ret-seg [data-days]').forEach(b => b.classList.toggle('on', String(d || '') === b.dataset.days));
}

async function setRetention(days) {
  if (days && !confirm(`Päevikust kustutatakse kõik kirjed, mis on vanemad kui ${days} päeva, ja edaspidi tehakse seda automaatselt. Jätkata?`)) return render();
  const prof = profile();
  sync.change(PROFILE, { op: 'upsert', item: { ...prof, retentionDays: days, updated: new Date().toISOString() } },
    days ? `Päevikut hoitakse ${days} päeva` : 'Päevikut hoitakse igavesti');
  render();
  if (!days) return toast('Päevikut hoitakse igavesti');
  const res = await runRetention({ force: true });
  toast(res && (res.months || res.entries) ? `Kustutatud: ${res.months} kuud, ${res.entries} kirjet` : 'Vanemaid kirjeid polnud');
}

async function deleteMonth() {
  if (!repo.ready) return toast('Pole ühendatud');
  openSheet('<div class="loading">Laadin kuid…</div>');
  let files;
  try { files = await diaryFiles(); } catch { closeSheet(); return toast('Ei saanud kuid laadida'); }
  const sheet = openSheet(`
    <h2>Kustuta kuu</h2>
    ${files.length ? `<div class="list">${files.slice().reverse().map(p => `<button class="item" data-path="${esc(p)}"><div class="name">${esc(monthLabel(monthOfPath(p)))}</div></button>`).join('')}</div>`
      : '<div class="empty">Päevik on tühi.</div>'}
    <div class="actions"><span class="spacer"></span><button class="btn" data-close>Sulge</button></div>`);
  $$('[data-path]', sheet).forEach(b => b.addEventListener('click', async () => {
    const label = monthLabel(monthOfPath(b.dataset.path));
    if (!confirm(`Kustutada kogu ${label} päevik?`)) return;
    closeSheet();
    try { await sync.removeFile(b.dataset.path, `Päevik: kustutatud ${label}`); toast(`Kustutatud: ${label}`); }
    catch { toast('Kustutamine ebaõnnestus'); }
  }));
}

async function deleteAll() {
  if (!repo.ready) return toast('Pole ühendatud');
  const answer = prompt('Kogu päevik kustutatakse kõigist seadmetest. Tooted, retseptid ja eesmärk jäävad alles.\n\nKinnitamiseks kirjuta: KUSTUTA');
  if (answer == null) return;
  if (answer.trim().toUpperCase() !== 'KUSTUTA') return toast('Ei kustutanud');
  try {
    const files = await diaryFiles();
    for (const p of files) await sync.removeFile(p, `Päevik: kustutatud kogu päevik (${monthLabel(monthOfPath(p))})`);
    toast(files.length ? 'Kogu päevik kustutatud' : 'Päevik oli juba tühi');
  } catch { toast('Kustutamine ebaõnnestus'); }
}

export function initDiaryCleanup() {
  $$('#ret-seg [data-days]').forEach(b => b.addEventListener('click', () => setRetention(b.dataset.days ? Number(b.dataset.days) : null)));
  $('#del-month').addEventListener('click', deleteMonth);
  $('#del-all').addEventListener('click', deleteAll);
  addSettingsSection({ render, onConnect: () => runRetention() });
}
