// Reference sheet: the print button and the mastery checklist. Ticks are kept in this browser's localStorage under
// one key, on this device only; nothing is sent anywhere.
export const STORAGE_KEY = 'enee630-mastery-v1';

/** Parse the stored value into a set of ticked ids, ignoring anything malformed. */
export function parseTicks(raw) {
  try { const v = JSON.parse(raw ?? '[]'); return new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : []); } catch { return new Set(); }
}
export const serializeTicks = ticks => JSON.stringify([...ticks].sort());

if (typeof document !== 'undefined') document.getElementById('ref-print')?.addEventListener('click', () => window.print());
