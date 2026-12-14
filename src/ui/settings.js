/**
 * Einstellungen der Darstellung (Prompt 14): Bildschirmwackeln bei grossen
 * Explosionen (Standard an) und Schadenszahlen (Standard aus). Gespeichert
 * im Browser (localStorage), wenn vorhanden. Nur Grafik, nie Spiellogik.
 */

const KEY = 'koboldraid.settings';

/** @typedef {{shake: boolean, numbers: boolean}} Settings */

/** @returns {Settings} */
function load() {
  /** @type {Settings} */
  const base = { shake: true, numbers: false };
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.shake === 'boolean') base.shake = s.shake;
      if (typeof s.numbers === 'boolean') base.numbers = s.numbers;
    }
  } catch {
    // kein Speicher (privater Modus): Standardwerte
  }
  return base;
}

/** Gemeinsames Objekt; der Effekt-Regisseur liest es direkt. */
export const SETTINGS = load();

/**
 * Einstellung umschalten und speichern.
 * @param {keyof Settings} key
 * @returns {boolean} neuer Wert
 */
export function toggleSetting(key) {
  SETTINGS[key] = !SETTINGS[key];
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(SETTINGS));
  } catch {
    // ignorieren
  }
  return SETTINGS[key];
}
