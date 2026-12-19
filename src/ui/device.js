/**
 * Handy-Funktionen des Browsers (Prompt 25), alle nur wenn vorhanden:
 *  - Bildschirm bleibt an während eines Matches (Screen Wake Lock API);
 *    nach dem Zurückkehren in den Tab wird die Sperre neu angefordert.
 *  - Vollbild per Fullscreen API (Android, Desktop); auf dem iPhone gibt es
 *    das nicht – dort hilft nur «Zum Home-Bildschirm hinzufügen».
 *  - Sichtbarkeit des Tabs (visibilitychange) für die Spielschleife.
 */

import { CONFIG } from '../config.js';

/** Szenen, in denen ein Match läuft (Bildschirm bleibt an). */
const MATCH_SCENES = new Set(['battle', 'build', 'match-card', 'lobby', 'stress']);

/**
 * Höchstens so viele Bilder pro Sekunde (0 = so viele wie der Bildschirm kann).
 * Grafik «Sparsam» → 30; Bauphase ohne Eingabe und ohne Kamera-Bewegung →
 * CONFIG.performance.idleFps (Akku, Wärme). Die Logik läuft immer weiter.
 * @param {number} qualityFps aus der Grafikqualität (0 = frei)
 * @param {string} sceneName @param {number} msSinceInput @param {boolean} cameraMoving
 * @returns {number}
 */
export function frameCap(qualityFps, sceneName, msSinceInput, cameraMoving) {
  const P = CONFIG.performance;
  const calm = sceneName === 'build' && msSinceInput > P.idleAfterMs && !cameraMoving;
  const idle = calm ? P.idleFps : 0;
  if (qualityFps > 0 && idle > 0) return Math.min(qualityFps, idle);
  return qualityFps || idle;
}

/** @returns {boolean} läuft als installierte App (Home-Bildschirm) */
export function isStandalone() {
  const nav = /** @type {any} */ (globalThis.navigator ?? {});
  return Boolean(globalThis.matchMedia?.('(display-mode: fullscreen)').matches
    || globalThis.matchMedia?.('(display-mode: standalone)').matches || nav.standalone);
}

/** @returns {boolean} iPhone/iPad (auch iPadOS mit Desktop-Kennung) */
export function isIOS() {
  const nav = globalThis.navigator;
  if (!nav) return false;
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/** @returns {boolean} Fullscreen API vorhanden */
export function canFullscreen() {
  const d = /** @type {any} */ (globalThis.document);
  return Boolean(d?.documentElement?.requestFullscreen || d?.documentElement?.webkitRequestFullscreen);
}

/** @returns {boolean} gerade im Vollbild */
export function inFullscreen() {
  const d = /** @type {any} */ (globalThis.document);
  return Boolean(d?.fullscreenElement || d?.webkitFullscreenElement);
}

/**
 * Was der Vollbild-Knopf im Titel tun soll.
 * @returns {'button' | 'iosHint' | 'none'}
 */
export function fullscreenMode() {
  if (isStandalone() || inFullscreen()) return 'none';
  if (canFullscreen() && !isIOS()) return 'button';
  return isIOS() ? 'iosHint' : 'none';
}

/** Vollbild an (im Querformat, falls das Gerät es erlaubt). */
export async function enterFullscreen() {
  const el = /** @type {any} */ (document.documentElement);
  try {
    await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.());
    await /** @type {any} */ (screen).orientation?.lock?.('landscape');
  } catch {
    // abgelehnt oder nicht unterstützt: einfach weiterspielen
  }
}

export class DeviceManager {
  constructor() {
    /** @type {any} aktive Wake-Lock-Sperre */
    this.lock = null;
    this.wantLock = false;
    this.requesting = false;
    this.hidden = globalThis.document?.visibilityState === 'hidden';
    /** @type {Array<(hidden: boolean) => void>} */
    this.visibilityListeners = [];
    globalThis.document?.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      for (const l of this.visibilityListeners) l(this.hidden);
      if (!this.hidden && this.wantLock) this.lock = null; // Sperre fällt beim Verstecken weg
      this.sync();
    });
  }

  /**
   * Pro Bild: Match aktiv? Dann Bildschirm an lassen.
   * @param {string} sceneName @param {boolean} matchRunning Match-Controller aktiv
   */
  update(sceneName, matchRunning) {
    const want = matchRunning || MATCH_SCENES.has(sceneName);
    if (want === this.wantLock) return;
    this.wantLock = want;
    this.sync();
  }

  /** Sperre anfordern oder freigeben. */
  async sync() {
    const wl = /** @type {any} */ (globalThis.navigator)?.wakeLock;
    if (!wl) return;
    if (!this.wantLock || this.hidden) {
      const l = this.lock;
      this.lock = null;
      if (l && !this.hidden) await l.release?.().catch(() => {});
      return;
    }
    if (this.lock || this.requesting) return;
    this.requesting = true;
    try {
      this.lock = await wl.request('screen');
      this.lock.addEventListener?.('release', () => { this.lock = null; });
    } catch {
      this.lock = null; // z. B. Energiesparmodus: nicht schlimm
    }
    this.requesting = false;
  }
}

/** Gemeinsamer Zustand für das Spiel. */
export const DEVICE = new DeviceManager();
