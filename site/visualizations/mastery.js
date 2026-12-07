import {STORAGE_KEY,parseTicks,serializeTicks} from './reference.js';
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
