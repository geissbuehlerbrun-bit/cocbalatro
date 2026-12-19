/**
 * Einstellungen der Darstellung und Bedienung (Prompt 14, Prompt 24),
 * gespeichert im Browser (localStorage), wenn vorhanden. Nur Grafik und
 * Bedienung, nie Spiellogik.
 *   shake       Bildschirmwackeln bei grossen Explosionen (Standard an)
 *   numbers     Schadenszahlen (Standard aus)
 *   quality     Grafikqualität 'hoch' | 'mittel' | 'sparsam' (CONFIG.menus.quality)
 *   leftHanded  Linkshänder-Modus: Truppenleiste und Knöpfe gespiegelt
 * Ton, Lautstärken und Vibration liegen in src/audio/engine.js.
 */
import { setArtRes } from '../render/art-res.js';
import { CONFIG } from '../config.js';

const KEY = 'koboldraid.settings';

/** @typedef {'hoch' | 'mittel' | 'sparsam'} Quality */
/** @typedef {{shake: boolean, numbers: boolean, quality: Quality, leftHanded: boolean}} Settings */

export const QUALITIES = /** @type {Quality[]} */ (Object.keys(CONFIG.menus.quality));

/**
 * @param {Storage | null | undefined} [store]
 * @returns {Settings}
 */
export function loadSettings(store = globalThis.localStorage) {
  /** @type {Settings} */
  const base = { shake: true, numbers: false, quality: 'hoch', leftHanded: false };
  try {
    const raw = store?.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      for (const k of /** @type {const} */ (['shake', 'numbers', 'leftHanded'])) if (typeof s[k] === 'boolean') base[k] = s[k];
      if (QUALITIES.includes(s.quality)) base.quality = s.quality;
    }
  } catch {
    // kein Speicher (privater Modus): Standardwerte
  }
  return base;
}

/** Gemeinsames Objekt; Effekt-Regisseur, Renderer und Szenen lesen es direkt. */
export const SETTINGS = loadSettings();
// Abgeleitete Werte für den Renderer (nicht gespeichert, nicht aufzählbar)
Object.defineProperties(SETTINGS, {
  particles: { get: () => qualityLevel().particles },
  glow: { get: () => qualityLevel().glow },
});

function save() {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(SETTINGS));
  } catch {
    // ignorieren
  }
}

/**
 * An/Aus-Einstellung umschalten und speichern.
 * @param {'shake' | 'numbers' | 'leftHanded'} key
 * @returns {boolean} neuer Wert
 */
export function toggleSetting(key) {
  SETTINGS[key] = !SETTINGS[key];
  save();
  return SETTINGS[key];
}

/** Grafikqualität weiterschalten (Hoch → Mittel → Sparsam → Hoch). @returns {Quality} */
export function cycleQuality() {
  SETTINGS.quality = QUALITIES[(QUALITIES.indexOf(SETTINGS.quality) + 1) % QUALITIES.length];
  save();
  if (typeof window !== 'undefined') applyArtRes();
  return SETTINGS.quality;
}

/** HD-Grafik passend zur Qualität einstellen (nur im Browser; Tests bleiben bei Pixel-Art). */
export function applyArtRes() {
  setArtRes(qualityLevel().artRes ?? 1);
}

/** Werte der aktuellen Qualitätsstufe. @returns {{particles: number, glow: boolean, fps: number, artRes?: number, pixelRatio?: number}} */
export function qualityLevel() {
  return CONFIG.menus.quality[SETTINGS.quality] ?? CONFIG.menus.quality.hoch;
}

/**
 * x-Position spiegeln, wenn der Linkshänder-Modus an ist.
 * @param {number} cx Mittelpunkt für Rechtshänder
 * @param {number} width Bildschirmbreite
 */
export function handX(cx, width) {
  return SETTINGS.leftHanded ? width - cx : cx;
}
