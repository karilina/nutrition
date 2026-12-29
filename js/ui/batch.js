// „Valmista“: toorest tootest valmis partii (nt praetud kana, keedetud tatar)
import { $, esc, toast, openSheet, closeSheet, errorNote, macroHtml } from './dom.js';
import { sync } from '../app.js';
import { RECIPES, batchRecipe } from '../models/recipes.js';
import { shortDate } from '../models/diary.js';
import { num, fmt, dateKey } from '../util.js';
import { scale } from '../nutrition.js';
import { addProductCardAction } from './products-view.js';
import { openAddRecipe } from './diary-recipes.js';
import { currentDay, guessMeal } from './diary-view.js';

function openBatch(product) {
  const sheet = openSheet(`
    <h2>Valmista: ${esc(product.name)}</h2>
    <div class="hint">Kaalu toode enne ja pärast valmistamist. Edaspidi saad päevikusse lisada valmis toidu grammid ja KBJU arvutatakse toorest tootest.</div>
    <div class="grid2">
      <label>Toorkaal, g<input id="b-raw" inputmode="decimal" placeholder="nt 1000"></label>
      <label>Valmis kaal, g<input id="b-cooked" inputmode="decimal" placeholder="nt 720"></label>
    </div>
    <div id="b-out"></div>
    <div id="b-err"></div>
    <div class="actions"><span class="spacer"></span><button class="btn" data-close>Tühista</button><button class="btn primary" id="b-save">Salvesta partii</button></div>`);
  const draw = () => {
    const raw = num($('#b-raw', sheet).value), cooked = num($('#b-cooked', sheet).value);
    $('#b-out', sheet).innerHTML = raw > 0 && cooked > 0
      ? `<div class="sub">Valmis toit 100 g kohta (${fmt(cooked / raw * 100, 0)}% toorkaalust)</div>${macroHtml(scale(product, raw / cooked))}`
      : '';
  };
  $('#b-raw', sheet).addEventListener('input', draw);
  $('#b-cooked', sheet).addEventListener('input', draw);
  setTimeout(() => $('#b-raw', sheet)?.focus(), 200);
  $('#b-save', sheet).addEventListener('click', () => {
    const res = batchRecipe(product, num($('#b-raw', sheet).value), num($('#b-cooked', sheet).value), shortDate(dateKey()));
    if (res.error) { $('#b-err', sheet).innerHTML = errorNote(res.error); return; }
    sync.change(RECIPES, { op: 'upsert', item: res.item }, 'Uus partii: ' + res.item.name);
    closeSheet();
    toast('Partii salvestatud retseptidesse');
    // Kohe päevikusse: pakume grammides kogust
    openAddRecipe(res.item, { meal: guessMeal(), date: currentDay() });
  });
}

export function initBatch() {
  addProductCardAction(p => ({ label: 'Valmista', run: () => openBatch(p) }));
}
