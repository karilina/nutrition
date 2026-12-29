// Käivitus: seob vaated, alumise menüü ja sünkroonimise oleku kokku.
import { $, $$, initSheet, sheetOpen } from './ui/dom.js';
import { show, currentView, notifyData } from './ui/router.js';
import { repo, sync, onSyncChange, allFiles } from './app.js';
import { initProductsView } from './ui/products-view.js';
import { initRecipesView, flushRecipeEditor } from './ui/recipes-view.js';
import { initSettingsView } from './ui/settings-view.js';
import { initDiaryView } from './ui/diary-view.js';
import { initProfileSettings } from './ui/profile-settings.js';
import { initDiaryRecipes, flushEntryEditor } from './ui/diary-recipes.js';
import { initBatch } from './ui/batch.js';
import { initDiaryCleanup, runRetention } from './ui/diary-cleanup.js';
import { scanLookup } from './ui/scanner.js';

const reloadAll = () => sync.loadAll(allFiles());

function updateStatus() {
  const s = sync.status();
  const el = $('#status');
  const map = {
    off: ['Pole ühendatud', 'err'],
    error: ['⚠ ' + s.text, 'err'],
    busy: ['Salvestan…', ''],
    pending: ['Salvestan…', ''],
    ok: ['✓ Salvestatud', 'ok'],
  };
  const [t, c] = map[s.state];
  el.textContent = t;
  el.className = 'status ' + c;
}

initSheet();
initProductsView();
initRecipesView();
initSettingsView({ reloadAll });
initDiaryView();
initProfileSettings();
initDiaryRecipes();
initBatch();
initDiaryCleanup();

onSyncChange((path, kind) => {
  updateStatus();
  if (path) notifyData(path, kind);
});

$$('nav button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.nav === 'scan') scanLookup(); else show(b.dataset.nav);
}));

$('#status').addEventListener('click', () => {
  if (!repo.ready) return show('settings');
  if (sync.error) { sync.error = null; reloadAll(); }
});

// Taustale minnes salvesta kohe; tagasi tulles (pärast pausi) laadi värsked andmed
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (currentView() === 'recipe') flushRecipeEditor();
    if (currentView() === 'entry') flushEntryEditor();
    sync.flushAll();
    return;
  }
  if (Date.now() - hiddenAt > 30000 && !sync.hasPending() && !sheetOpen() && !['recipe', 'entry'].includes(currentView())) reloadAll();
});
window.addEventListener('pagehide', () => {
  if (currentView() === 'recipe') flushRecipeEditor();
  if (currentView() === 'entry') flushEntryEditor();
  sync.flushAll();
});
window.addEventListener('online', () => { sync.error = null; sync.flushAll(); updateStatus(); });

updateStatus();
if (!repo.ready) show('settings');
else { show('diary'); reloadAll().then(ok => { if (ok) runRetention(); }); }
