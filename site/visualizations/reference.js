// Reference sheet: the print button and the mastery checklist. Ticks are kept in this browser's localStorage under
// one key, on this device only; nothing is sent anywhere.
export const STORAGE_KEY = 'enee630-mastery-v1';

/** Parse the stored value into a set of ticked ids, ignoring anything malformed. */
export function parseTicks(raw) {
  try { const v = JSON.parse(raw ?? '[]'); return new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : []); } catch { return new Set(); }
}
export const serializeTicks = ticks => JSON.stringify([...ticks].sort());

function init() {
  const $ = id => document.getElementById(id), boxes = [...document.querySelectorAll('input[data-mastery]')];
  let store = null; try { store = window.localStorage; store.getItem(STORAGE_KEY); } catch { store = null; }
  const ticks = parseTicks(store ? store.getItem(STORAGE_KEY) : null);
  const count = () => { $('mastery-count').textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} ticked${store ? '' : ' (this browser is not saving ticks)'}`; };
  const save = () => { if (!store) return; try { store.setItem(STORAGE_KEY, serializeTicks(new Set(boxes.filter(b => b.checked).map(b => b.dataset.mastery)))); } catch { /* storage full or blocked */ } };
  for (const b of boxes) { b.checked = ticks.has(b.dataset.mastery); b.addEventListener('change', () => { save(); count(); }); }
  $('mastery-clear').addEventListener('click', () => { for (const b of boxes) b.checked = false; if (store) try { store.removeItem(STORAGE_KEY); } catch { /* ignore */ } count(); });
  $('ref-print').addEventListener('click', () => window.print());
  count();
}
if (typeof document !== 'undefined') init();
