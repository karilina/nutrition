// Vaade „Tooted“: nimekiri, otsing, toote kaart ja toote vorm
import { $, $$, esc, toast, macroHtml, barcodeIcon, openSheet, closeSheet, errorNote } from './dom.js';
import { register } from './router.js';
import { sync, products, recipes } from '../app.js';
import { PRODUCTS, buildProduct } from '../models/products.js';
import { recipesUsingProduct } from '../models/recipes.js';
import { num, fmtIn, matches, byName, uid } from '../util.js';
import { scale } from '../nutrition.js';

// Lisanupud toote kaardile (nt „Lisa päevikusse“), mida teised vaated saavad juurde panna
const cardActions = [];
export const addProductCardAction = fn => cardActions.push(fn);

function render() {
  const q = $('#q-products').value;
  const all = products();
  const list = all.filter(p => matches(q, p.name, p.barcode || '')).sort(byName);
  $('#list-products').innerHTML = list.map(p => `
    <button class="item" data-id="${esc(p.id)}">
      <div class="name">${esc(p.name)} ${p.barcode ? barcodeIcon : ''}</div>
      ${macroHtml(p)}
    </button>`).join('');
  $('#empty-products').innerHTML = list.length ? '' :
    (all.length ? 'Midagi ei leitud.' : 'Tooteid veel pole.<br>Skanni esimene toode või lisa käsitsi.');
  $$('#list-products .item').forEach(b => b.addEventListener('click', () => openProductCard(all.find(p => p.id === b.dataset.id))));
}

export function openProductCard(p, { note } = {}) {
  if (!p) return;
  const extra = cardActions.map(fn => fn(p)).filter(Boolean);
  const sheet = openSheet(`
    <h2>${esc(p.name)}</h2>
    ${note ? `<div class="note">${esc(note)}</div>` : ''}
    ${p.barcode ? `<div class="hint">Ribakood: ${esc(p.barcode)}</div>` : ''}
    <div class="sub">100 g kohta</div>
    ${macroHtml(p)}
    <div class="sub">Arvuta kogusele</div>
    <div class="row"><input id="pc-g" inputmode="decimal" placeholder="Kogus, g"></div>
    <div id="pc-out"></div>
    <div class="actions">
      <button class="btn" id="pc-edit">Muuda</button>
      ${extra.map((a, i) => `<button class="btn" data-extra="${i}">${esc(a.label)}</button>`).join('')}
      <span class="spacer"></span><button class="btn primary" data-close>Valmis</button>
    </div>`);
  $('#pc-g', sheet).addEventListener('input', e => {
    const g = num(e.target.value);
    $('#pc-out', sheet).innerHTML = g ? macroHtml(scale(p, g / 100)) : '';
  });
  $('#pc-edit', sheet).addEventListener('click', () => openProductForm(p));
  $$('[data-extra]', sheet).forEach(b => b.addEventListener('click', () => extra[+b.dataset.extra].run()));
}

export function openProductForm(p, { barcode = '', prefill = null, note = '', onSaved = null } = {}) {
  const isNew = !p;
  const d = p ? { ...p } : { id: uid(), name: '', barcode, kcal: '', p: '', f: '', c: '', ...(prefill || {}) };
  const sheet = openSheet(`
    <h2>${isNew ? 'Uus toode' : 'Muuda toodet'}</h2>
    ${note ? `<div class="note">${note}</div>` /* note on meie enda tekst, mitte kasutaja oma */ : ''}
    <label>Nimetus<input id="pf-name" value="${esc(d.name)}" autocomplete="off" placeholder="nt Alma kreeka jogurt 10%"></label>
    <label>Ribakood (valikuline)<input id="pf-barcode" inputmode="numeric" value="${esc(d.barcode || '')}" autocomplete="off"></label>
    <div class="sub">Toiteväärtus 100 g kohta</div>
    <div class="grid2">
      <label>Energia, kcal<input id="pf-kcal" inputmode="decimal" value="${esc(fmtIn(d.kcal))}" placeholder="arvutan ise"></label>
      <label>Valgud, g<input id="pf-p" inputmode="decimal" value="${esc(fmtIn(d.p))}"></label>
      <label>Rasvad, g<input id="pf-f" inputmode="decimal" value="${esc(fmtIn(d.f))}"></label>
      <label>Süsivesikud, g<input id="pf-c" inputmode="decimal" value="${esc(fmtIn(d.c))}"></label>
    </div>
    <div class="hint">Kui jätad kcal tühjaks, arvutan selle valkudest, rasvadest ja süsivesikutest.</div>
    <div id="pf-err"></div>
    <div class="actions">
      ${isNew ? '' : '<button class="btn danger" id="pf-del">Kustuta</button>'}
      <span class="spacer"></span>
      <button class="btn" data-close>Tühista</button>
      <button class="btn primary" id="pf-save">Salvesta</button>
    </div>`);
  if (!d.name) setTimeout(() => $('#pf-name')?.focus(), 250);

  $('#pf-save', sheet).addEventListener('click', () => {
    const v = id => $(id, sheet).value;
    const res = buildProduct(products(), { id: d.id, name: v('#pf-name'), barcode: v('#pf-barcode'), kcal: v('#pf-kcal'), p: v('#pf-p'), f: v('#pf-f'), c: v('#pf-c') });
    if (res.error) { $('#pf-err', sheet).innerHTML = errorNote(res.error); return; }
    sync.change(PRODUCTS, { op: 'upsert', item: res.item }, (isNew ? 'Uus toode: ' : 'Muudetud toode: ') + res.item.name);
    closeSheet();
    toast(isNew ? 'Toode lisatud' : 'Salvestatud');
    onSaved?.(res.item, isNew);
  });
  $('#pf-del', sheet)?.addEventListener('click', () => {
    const used = recipesUsingProduct(recipes(), d.id);
    if (used.length) {
      $('#pf-err', sheet).innerHTML = errorNote(`Toodet kasutatakse retseptides: ${used.map(r => '„' + (r.name || 'nimetu') + '“').join(', ')}. Eemalda see sealt enne kustutamist.`);
      return;
    }
    if (!confirm(`Kustutada „${d.name}“?`)) return;
    sync.change(PRODUCTS, { op: 'delete', id: d.id }, 'Kustutatud toode: ' + d.name);
    closeSheet(); toast('Kustutatud');
  });
}

export function initProductsView() {
  $('#q-products').addEventListener('input', render);
  $('#add-product').addEventListener('click', () => openProductForm(null));
  register('products', {
    title: 'Tooted',
    render,
    onData: (path) => { if (path === PRODUCTS) render(); },
  });
}
