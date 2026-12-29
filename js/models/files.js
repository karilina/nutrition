// Andmefailide ühine vorming: { version, items: [ { id, ... } ] }.
// Kõik failid (tooted, retseptid, päevik, profiil) on sama kujuga,
// nii et sünkroonimine saab nendega töötada ilma neid tundmata.

export const FORMAT_VERSION = 1;

export class DataError extends Error {}

// GitHubist loetud JSON → { items }. Vigase faili korral viskab vea,
// et me seda kogemata üle ei kirjutaks.
export function readFileData(path, data) {
  if (data == null) return { items: [] };
  if (Array.isArray(data)) data = { version: 1, items: data }; // väga vana kuju
  if (typeof data !== 'object' || !Array.isArray(data.items)) throw new DataError(`${path}: tundmatu vorming`);
  const v = Number(data.version || 1);
  if (v > FORMAT_VERSION) throw new DataError(`${path} on tehtud uuema rakenduse versiooniga. Värskenda rakendust.`);
  for (const it of data.items) {
    if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !it.id) throw new DataError(`${path}: kirje ilma id-ta`);
  }
  return { items: migrate(path, v, data.items) };
}

export function writeFileData(items) {
  return { version: FORMAT_VERSION, items };
}

// Siia tulevad tulevikus vormingu muudatused (v1 → v2 jne).
// Vana kuju muudetakse lugemisel uueks; vanu andmeid ei rikuta.
function migrate(path, version, items) {
  return items;
}

/* Muudatused on operatsioonid. Need on korduvrakendatavad: konflikti korral
   saab need GitHubi värskele versioonile uuesti peale panna. */
export function applyOp(items, op) {
  if (op.op === 'upsert') {
    const i = items.findIndex(x => x.id === op.item.id);
    if (i >= 0) items[i] = op.item; else items.push(op.item);
  } else if (op.op === 'delete') {
    const i = items.findIndex(x => x.id === op.id);
    if (i >= 0) items.splice(i, 1);
  }
  return items;
}

// Commiti sõnum mitmest muudatusest
export function commitMessage(ops) {
  const msgs = [...new Set(ops.map(o => o.msg).filter(Boolean))];
  if (!msgs.length) return 'Uuendus';
  return msgs.length === 1 ? msgs[0] : msgs.slice(0, 3).join('; ') + (msgs.length > 3 ? ` (+${msgs.length - 3})` : '');
}
