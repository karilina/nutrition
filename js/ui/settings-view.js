// Vaade „Seaded“: GitHubi ühendus, Open Food Facts, varukoopia
import { $, esc, toast } from './dom.js';
import { register } from './router.js';
import { cfg, saveCfg, repo, sync, products, recipes, allFiles, APP_VERSION } from '../app.js';
import { errText } from '../github.js';

// Lisaplokid (nt profiil), mida teised moodulid saavad seadetesse panna
const sections = [];
export const addSettingsSection = s => sections.push(s);

function render() {
  $('#s-owner').value = cfg.owner;
  $('#s-repo').value = cfg.repo;
  $('#s-token').value = '';
  $('#s-token').placeholder = cfg.token ? '•••••••• (salvestatud)' : 'github_pat_…';
  $('#s-off').checked = !!cfg.off;
  $('#welcome').innerHTML = repo.ready ? '' : `<div class="note">Tere! Ühenda oma GitHubi andmete repo, et tooted ja retseptid salvestuksid pilve. Kuni seda pole, hoitakse muudatusi selles seadmes ja need laaditakse üles kohe pärast ühendamist.</div>`;
  $('#app-version').textContent = 'Versioon ' + APP_VERSION;
  sections.forEach(s => s.render());
}

async function connect() {
  cfg.owner = $('#s-owner').value.trim();
  cfg.repo = $('#s-repo').value.trim();
  const tok = $('#s-token').value.trim();
  if (tok) cfg.token = tok;
  saveCfg();
  const msg = $('#s-msg');
  if (!repo.ready) { msg.innerHTML = '<div class="note err">Täida kõik kolm välja.</div>'; return; }
  msg.innerHTML = '<div class="hint">Ühendan…</div>';
  try {
    const info = await repo.repoInfo();
    const ok = await sync.loadAll(allFiles());
    if (!ok) throw new Error(sync.error || 'Viga');
    msg.innerHTML = `<div class="note">Ühendatud: <b>${esc(info.full_name)}</b>${info.private ? '' : '<br><b>Tähelepanu:</b> see repo on avalik! Tee see privaatseks.'}<br>Tooteid: ${products().length}, retsepte: ${recipes().length}.</div>`;
    render();
    sections.forEach(s => s.onConnect?.());
  } catch (e) {
    sync.error = errText(e);
    sync.onChange();
    msg.innerHTML = `<div class="note err">${esc(errText(e))}. Kontrolli kasutajanime, repo nime ja tokeni õigusi (Contents: Read and write).</div>`;
  }
}

function exportBackup() {
  const data = { exported: new Date().toISOString(), version: APP_VERSION, products: products(), recipes: recipes() };
  sections.forEach(s => s.exportInto?.(data));
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `toitumine-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function initSettingsView({ reloadAll }) {
  $('#s-save').addEventListener('click', connect);
  $('#s-off').addEventListener('change', e => { cfg.off = e.target.checked; saveCfg(); });
  $('#s-reload').addEventListener('click', async () => { toast((await reloadAll()) ? 'Laaditud' : (sync.error || 'Pole ühendatud')); });
  $('#s-export').addEventListener('click', exportBackup);
  $('#s-forget').addEventListener('click', () => {
    if (!confirm('Unustada token sellest seadmest?')) return;
    cfg.token = ''; saveCfg(); render(); sync.onChange(); toast('Token unustatud');
  });
  register('settings', {
    title: 'Seaded',
    render,
    onData: (path, kind, active) => { if (active && kind === 'remote') sections.forEach(s => s.render()); },
  });
}
