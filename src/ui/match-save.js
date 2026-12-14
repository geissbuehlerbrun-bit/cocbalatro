/**
 * Spielstand des Einzelspieler-Matches im Gerät (localStorage). Gesichert
 * wird nach jedem Phasenwechsel; beim Fortsetzen beginnt die gespeicherte
 * Phase von vorne. Ein fertiges Match wird gelöscht.
 */

export const SAVE_KEY = 'koboldRaid.match.v1';
const DEV_KEY = 'koboldRaid.dev';
const SAVE_VERSION = 1;

/** @returns {Storage | null} */
export function defaultStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {Storage | null} store
 * @param {object} state
 */
export function saveMatch(store, state) {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, ...state }));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {Storage | null} store
 * @returns {any | null}
 */
export function loadMatch(store) {
  try {
    const raw = store?.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s.version !== SAVE_VERSION || !s.match || !s.options || s.match.phase === 'finished') return null;
    return s;
  } catch {
    return null;
  }
}

/** @param {Storage | null} store */
export function clearMatch(store) {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    // ignorieren
  }
}

/** Entwicklermodus (Sandbox im Titel sichtbar). @param {Storage | null} store */
export function devMode(store) {
  try {
    return store?.getItem(DEV_KEY) === '1';
  } catch {
    return false;
  }
}

/** @param {Storage | null} store @param {boolean} on */
export function setDevMode(store, on) {
  try {
    if (on) store?.setItem(DEV_KEY, '1');
    else store?.removeItem(DEV_KEY);
  } catch {
    // ignorieren
  }
}

const OPTIONS_KEY = 'koboldRaid.options';

/** Zuletzt gewählte Match-Optionen (oder null). @param {Storage | null} store */
export function loadOptions(store) {
  try {
    const raw = store?.getItem(OPTIONS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** @param {Storage | null} store @param {object} options */
export function saveOptions(store, options) {
  try {
    store?.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // ignorieren
  }
}
