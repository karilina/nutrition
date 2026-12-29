// Toote valimine: otsing, skannimine või uue toote loomine. Kasutavad retseptid ja päevik.
import { $, $$, esc, macroHtml, openSheet, closeSheet } from './dom.js';
import { products } from '../app.js';
import { matches, byName } from '../util.js';
import { openScanner, resolveCode } from './scanner.js';
import { openProductForm } from './products-view.js';

/**
 * @param onPick(product)  kutsutakse valitud tootega (aken on siis juba suletud)
 * @param title            akna pealkiri
 * @param top()            valikuline: tooted, mida näidata ilma otsinguta eespool (nt viimati kasutatud)
 * @param extraTabs        valikuline: [{ label, render(container, close) }] lisavahelehed (nt retseptid)
 */
export function openProductPicker({ onPick, title = 'Lisa koostisosa', top = null, extraTabs = [] }) {
  const tabs = [{ label: 'Tooted' }, ...extraTabs];
  const sheet = openSheet(`
    <h2>${esc(title)}</h2>
    ${tabs.length > 1 ? `<div class="seg">${tabs.map((t, i) => `<button data-tab="${i}" class="${i ? '' : 'on'}">${esc(t.label)}</button>`).join('')}</div>` : ''}
    <div id="pk-products">
      <div class="row" style="margin-top:4px">
        <input type="search" id="pk-q" placeholder="Otsi toodet…" autocomplete="off">
        <button class="btn primary" id="pk-scan">Skanni</button>
      </div>
      <div class="picker-list"><div id="pk-list" class="list flat"></div><div id="pk-empty" class="empty"></div></div>
      <div class="actions"><button class="btn" id="pk-new">+ Uus toode</button><span class="spacer"></span><button class="btn" data-close>Sulge</button></div>
    </div>
    <div id="pk-extra" hidden></div>`);

  const pick = p => { closeSheet(); onPick(p); };
  const draw = () => {
    const q = $('#pk-q', sheet).value;
    const all = products();
    let list;
    let head = '';
    if (!q.trim() && top) {
      const t = top().filter(Boolean);
      if (t.length) head = `<div class="list-head">Viimati kasutatud</div>` + t.map(p => itemHtml(p)).join('') + `<div class="list-head">Kõik tooted</div>`;
      list = all.slice().sort(byName);
    } else {
      list = all.filter(p => matches(q, p.name, p.barcode || '')).sort(byName);
    }
    $('#pk-list', sheet).innerHTML = head + list.map(p => itemHtml(p)).join('');
    $('#pk-empty', sheet).innerHTML = list.length ? '' : (all.length ? 'Ei leitud. Lisa uus toode või skanni.' : 'Tooteid veel pole.');
    $$('#pk-list .item', sheet).forEach(b => b.addEventListener('click', () => pick(all.find(p => p.id === b.dataset.id))));
  };
  $('#pk-q', sheet).addEventListener('input', draw);
  draw();
  $('#pk-scan', sheet).addEventListener('click', () => openScanner(code => resolveCode(code, p => onPick(p)), 'Skanni toode'));
  $('#pk-new', sheet).addEventListener('click', () => openProductForm(null, { prefill: { name: $('#pk-q', sheet).value.trim() }, onSaved: p => onPick(p) }));

  $$('[data-tab]', sheet).forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.tab;
    $$('[data-tab]', sheet).forEach(x => x.classList.toggle('on', x === b));
    $('#pk-products', sheet).hidden = i !== 0;
    const ex = $('#pk-extra', sheet);
    ex.hidden = i === 0;
    if (i > 0) tabs[i].render(ex, closeSheet);
  }));
  return sheet;
}

const itemHtml = p => `<button class="item" data-id="${esc(p.id)}"><div class="name">${esc(p.name)}</div>${macroHtml(p)}</button>`;
