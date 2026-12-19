/**
 * Haptik (Prompt 23): kurze Vibrationen für Fehler, verlorenes Leben und
 * grosse Explosionen. In den Einstellungen abschaltbar (gilt auch, wenn
 * das Gerät nicht vibrieren kann: dann passiert einfach nichts).
 */
import { CONFIG } from '../config.js';
import { AUDIO } from './engine.js';

/** @typedef {'error' | 'lifeLost' | 'bigExplosion'} HapticKind */

/**
 * Vibrieren, falls erlaubt.
 * @param {HapticKind} kind
 * @param {{settings: {haptics: boolean}}} [engine]
 * @param {any} [nav] navigator (Tests)
 * @returns {boolean} ausgelöst?
 */
export function buzz(kind, engine = AUDIO, nav = globalThis.navigator) {
  if (!engine.settings.haptics || typeof nav?.vibrate !== 'function') return false;
  try {
    return nav.vibrate(CONFIG.audio.haptics[kind]) !== false;
  } catch {
    return false;
  }
}

/**
 * Beliebige kurze Vibration (z. B. Tipp in die rote Zone), falls erlaubt.
 * @param {number | number[]} pattern ms
 * @param {{settings: {haptics: boolean}}} [engine] @param {any} [nav]
 */
export function vibrate(pattern, engine = AUDIO, nav = globalThis.navigator) {
  if (!engine.settings.haptics || typeof nav?.vibrate !== 'function') return false;
  try {
    return nav.vibrate(pattern) !== false;
  } catch {
    return false;
  }
}
