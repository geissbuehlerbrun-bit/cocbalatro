/**
 * Bauphase-Effekt: Ein Gebäude, das neu gesetzt, verschoben oder verbessert
 * wurde, staucht sich kurz und federt nach (wie Gummi). Erkennt Änderungen
 * selbst durch Vergleich mit dem letzten Bild; nur Anzeige.
 */
import { CONFIG } from '../config.js';

export class BuildBounce {
  constructor() {
    /** @type {Map<number, string>} Gebäude → «Stufe:x:y» im letzten Bild */
    this.seen = new Map();
    /** @type {Map<number, number>} Gebäude → Start der Feder (ms) */
    this.started = new Map();
    this.primed = false;
  }

  /** Alles vergessen (neues Dorf, neue Szene): keine Feder für vorhandene Gebäude. */
  reset() {
    this.seen.clear();
    this.started.clear();
    this.primed = false;
  }

  /**
   * Dorf mit dem letzten Bild vergleichen.
   * @param {{buildings: Array<{id: number, level: number, x: number | null, y: number | null}>}} village
   * @param {number} now ms
   */
  update(village, now) {
    for (const b of village.buildings) {
      if (b.x === null || b.y === null) continue;
      const key = `${b.level}:${b.x}:${b.y}`;
      const old = this.seen.get(b.id);
      if (this.primed && old !== key) this.started.set(b.id, now);
      this.seen.set(b.id, key);
    }
    this.primed = true;
    for (const [id, t0] of this.started) if (now - t0 > CONFIG.juice.placeBounceMs) this.started.delete(id);
  }

  /**
   * Streck-Faktoren eines Gebäudes für dieses Bild (null = in Ruhe).
   * @param {number} id @param {number} now
   * @returns {{sx: number, sy: number} | null}
   */
  scaleOf(id, now) {
    const t0 = this.started.get(id);
    if (t0 === undefined) return null;
    const t = (now - t0) / CONFIG.juice.placeBounceMs;
    if (t < 0 || t >= 1) return null;
    const s = Math.sin(t * Math.PI * 2.5) * (1 - t) ** 1.5 * 0.22;
    return { sx: 1 + s * 0.6, sy: 1 - s };
  }
}
