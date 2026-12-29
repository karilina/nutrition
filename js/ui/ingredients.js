// Koostisosade nimekiri ja toiteväärtuse tabel. Sama komponent töötab nii
// retseptis kui ka päeviku retseptikoopias.
import { $, $$, esc, macroHtml } from './dom.js';
import { num, fmt, fmtIn } from '../util.js';
import { lineMacros, recipeTotals, recipeBaseWeight, scale } from '../nutrition.js';
import { productById } from '../app.js';

// Rea nimi: koopias on nimi real endal, retseptis võetakse tootelt
export const lineName = line => line.name || productById(line.productId)?.name || null;

/**
 * Joonistab read konteinerisse. Muudatused tehakse otse `lines` massiivi.
 * @param onChange()  kutsutakse pärast grammide muutmist või rea eemaldamist
 */
export function renderIngredients(container, lines, onChange) {
  container.innerHTML = lines.length ? lines.map(it => {
    const name = lineName(it);
    return `<div class="ing" data-id="${esc(it.id)}">
      <div><div class="nm ${name ? '' : 'missing'}">${name ? esc(name) : 'Kustutatud toode'}</div><div class="lm">${macroHtml(lineMacros(it, productById))}</div></div>
      <div class="gr"><input inputmode="decimal" value="${esc(fmtIn(it.grams))}" placeholder="0"><span>g</span></div>
      <button class="rm" title="Eemalda" aria-label="Eemalda">×</button>
    </div>`;
  }).join('') : '<div class="hint" style="margin:0 0 4px">Lisa koostisosad nimekirjast või skanni.</div>';

  $$('.ing', container).forEach(row => {
    const it = lines.find(x => x.id === row.dataset.id);
    const inp = $('input', row);
    inp.addEventListener('input', () => {
      it.grams = num(inp.value) ?? '';
      $('.lm', row).innerHTML = macroHtml(lineMacros(it, productById));
      onChange();
    });
    $('.rm', row).addEventListener('click', () => {
      lines.splice(lines.indexOf(it), 1);
      renderIngredients(container, lines, onChange);
      onChange();
    });
  });
}

export function focusLastIngredient(container) {
  const rows = $$('.ing', container);
  const last = rows[rows.length - 1];
  if (last) { last.scrollIntoView({ block: 'center' }); setTimeout(() => $('input', last).focus(), 150); }
}

const row = (label, m) => `<tr><td>${label}</td><td class="k">${fmt(m.kcal, 0)}</td><td class="p">${fmt(m.p)}</td><td class="f">${fmt(m.f)}</td><td class="c">${fmt(m.c)}</td></tr>`;

// Tabel: kokku, 100 g kohta, 1 portsjon (+ valikuline lisarida, nt „Söödud“)
export function totalsTable(recipe, extraRows = []) {
  const t = recipeTotals(recipe, productById);
  const cooked = num(recipe.cooked), sv = num(recipe.servings);
  const base = recipeBaseWeight(recipe, t);
  let rows = row(`Kokku<br><small>${fmt(t.grams, 0)} g toorainet</small>`, t);
  if (base) rows += row(`100 g kohta<br><small>${cooked ? 'valmis toidust' : 'toorkaalu järgi'}</small>`, scale(t, 100 / base));
  if (sv) rows += row(`1 portsjon<br><small>${base ? '≈ ' + fmt(base / sv, 0) + ' g' : ''}</small>`, scale(t, 1 / sv));
  for (const [label, m] of extraRows) rows += row(label, m);
  return `<table class="tot"><thead><tr><th></th><th>kcal</th><th>V, g</th><th>R, g</th><th>S, g</th></tr></thead><tbody>${rows}</tbody></table>`;
}
