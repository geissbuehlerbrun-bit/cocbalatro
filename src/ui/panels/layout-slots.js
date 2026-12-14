/**
 * «Layout speichern / laden» mit 3 Plätzen, lokal im Gerät (localStorage).
 * Gespeichert werden Typ und Position jedes platzierten Gebäudes. Beim
 * Laden bekommen die heutigen Gebäude eines Typs der Reihe nach die
 * gespeicherten Plätze dieses Typs (neue Gebäude ohne Platz bleiben stehen).
 * Geladen wird mit einer «arrange»-Aktion über den actionSink; das ist ein
 * Verschieben und damit rückgängig machbar.
 */
import { CONFIG } from '../../config.js';
import { UI } from '../pixel-ui.js';

const KEY = 'koboldRaid.layouts.v1';

/**
 * @typedef {{savedAt: string, count: number, items: Array<{type: string, x: number, y: number}>}} SavedLayout
 */

/** @param {Storage | null} store @returns {Array<SavedLayout | null>} */
export function readSlots(store) {
  const n = CONFIG.buildUi.layoutSlots;
  try {
    const raw = store ? JSON.parse(store.getItem(KEY) ?? '[]') : [];
    return Array.from({ length: n }, (_, i) => (raw[i] && Array.isArray(raw[i].items) ? raw[i] : null));
  } catch {
    return Array.from({ length: n }, () => null);
  }
}

/**
 * Layout eines Dorfs als speicherbare Liste.
 * @param {import('../../core/village-base.js').Village} vil
 * @param {string} [savedAt] Anzeige-Text
 * @returns {SavedLayout}
 */
export function captureLayout(vil, savedAt = '') {
  const items = vil.buildings.filter((b) => b.x !== null && b.y !== null)
    .sort((a, b) => a.id - b.id)
    .map((b) => ({ type: b.type, x: /** @type {number} */ (b.x), y: /** @type {number} */ (b.y) }));
  return { savedAt, count: items.length, items };
}

/**
 * Gespeichertes Layout auf das heutige Dorf übertragen.
 * @param {import('../../core/village-base.js').Village} vil @param {SavedLayout} saved
 * @returns {Array<{id: number, x: number, y: number}>} Positionen für «arrange»
 */
export function positionsFor(vil, saved) {
  /** @type {Map<string, Array<{x: number, y: number}>>} */
  const spots = new Map();
  for (const it of saved.items) {
    if (!spots.has(it.type)) spots.set(it.type, []);
    /** @type {Array<{x: number, y: number}>} */ (spots.get(it.type)).push({ x: it.x, y: it.y });
  }
  /** @type {Array<{id: number, x: number, y: number}>} */
  const out = [];
  for (const b of [...vil.buildings].sort((a, c) => a.id - c.id)) {
    const list = spots.get(b.type);
    const spot = list?.shift();
    if (spot) out.push({ id: b.id, x: spot.x, y: spot.y });
  }
  return out;
}

/**
 * Dialog mit den Plätzen öffnen.
 * @param {{village: () => any, dialog: import('./dialog.js').Dialog, toast: (t: string, e?: boolean) => void,
 *   load: (positions: Array<{id: number, x: number, y: number}>) => boolean, store?: Storage | null}} host
 */
export function openLayoutSlots(host) {
  const store = host.store !== undefined ? host.store : (typeof localStorage !== 'undefined' ? localStorage : null);
  const slots = readSlots(store);
  /** @param {number} i */
  const save = (i) => {
    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}. `
      + `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    slots[i] = captureLayout(host.village(), stamp);
    try { store?.setItem(KEY, JSON.stringify(slots)); } catch { host.toast('Speichern nicht möglich.'); return; }
    host.dialog.close();
    host.toast(`Layout in Platz ${i + 1} gespeichert.`, false);
  };
  /** @param {number} i */
  const load = (i) => {
    const s = slots[i];
    if (!s) return;
    const ok = host.load(positionsFor(host.village(), s));
    host.dialog.close();
    if (ok) host.toast(`Layout ${i + 1} geladen.`, false);
  };
  host.dialog.show({
    title: 'Layouts',
    lines: slots.map((s, i) => `Platz ${i + 1}: ${s ? `${s.count} Gebäude, ${s.savedAt}` : 'leer'}`),
    buttons: slots.flatMap((s, i) => [
      { label: `Speichern ${i + 1}`, row: i, onPress: () => save(i), fill: '#3a5a8a' },
      { label: `Laden ${i + 1}`, row: i, onPress: () => load(i), disabled: !s, fill: UI.greenDark },
    ]),
    width: 360,
  });
}
