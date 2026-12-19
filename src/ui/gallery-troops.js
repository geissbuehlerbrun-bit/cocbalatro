/**
 * Galerie-Teil «Truppen» (Prompt 14): jede Truppe in allen 5
 * Forschungsstufen, laufend im Kreis (so sieht man alle 8 Richtungen).
 * Umschaltbar: laufen, angreifen, sterben, stehen; dazu der 2vs2-Farbring.
 */
import { CONFIG } from '../config.js';
import { AIR_HEIGHT, TROOP_ART } from '../render/troops/index.js';
import { TEAM } from '../render/palette.js';
import { dirOf } from '../render/buildings/common.js';

export const TROOP_MODES = Object.freeze(['laufen', 'angreifen', 'sterben', 'stehen']);
const COL = 110;
const RX = 24;
const RY = 12;

/** @typedef {{text: string, x: number, y: number, big?: boolean}} Label */

export class TroopShowcase {
  /**
   * @param {number} x0 linker Rand (Welt) @param {number} y0 oberer Rand (Welt)
   */
  constructor(x0, y0) {
    /** @type {Array<{type: string, level: number, x: number, y: number, id: number}>} */
    this.slots = [];
    /** @type {Label[]} */
    this.labels = [{ text: 'Truppen: alle 5 Forschungsstufen', x: x0, y: y0, big: true }];
    let y = y0 + 20;
    let id = 1;
    for (const type of Object.keys(TROOP_ART)) {
      const art = TROOP_ART[type];
      const h = Math.round(art.box.ay * (art.scale ?? 1) * 0.75) + (CONFIG.troops[type].air ? AIR_HEIGHT : 0);
      const rowY = y + h + RY;
      this.labels.push({ text: CONFIG.troops[type].name, x: x0, y: rowY, big: true });
      for (let L = 1; L <= 5; L++) {
        const cx = x0 + 110 + (L - 1) * COL + COL / 2;
        this.slots.push({ type, level: L, x: cx, y: rowY, id: id++ });
        if (type === 'krieger') this.labels.push({ text: `St. ${L}`, x: cx, y: y0 + 8 });
      }
      y = rowY + RY + 18;
    }
    this.bounds = { x0, y0, x1: x0 + 110 + 5 * COL, y1: y };
  }

  /**
   * Alle Truppen zeichnen (Welt-Koordinaten).
   * @param {CanvasRenderingContext2D} ctx @param {import('../render/troops/troop-artist.js').TroopArtist} artist
   * @param {number} t ms @param {string} mode @param {'blau'|'rot'} color @param {boolean} ring
   */
  draw(ctx, artist, t, mode, color, ring) {
    for (const s of this.slots) {
      const air = CONFIG.troops[s.type].air;
      const speed = (CONFIG.troops[s.type].speed ?? 1) * 0.6;
      const a = (t / 1000) * speed + s.id * 0.7;
      const walk = mode === 'laufen';
      const x = s.x + (walk ? Math.cos(a) * RX : 0);
      const y = s.y + (walk ? Math.sin(a) * RY : 0);
      // Laufrichtung = Tangente; sonst langsam im Kreis drehen
      const dir = walk ? dirOf(-Math.sin(a) * RX, Math.cos(a) * RY) : Math.floor(t / 900 + s.id) % 8;
      /** @type {'idle'|'walk'|'attack'|'die'} */
      let anim = 'idle';
      let frame = Math.floor((t + s.id * 131) / 480) % 2;
      if (walk) {
        anim = 'walk';
        frame = Math.floor((t + s.id * 97) / 130) % 4;
      } else if (mode === 'angreifen') {
        anim = 'attack';
        const c = (t + s.id * 77) % 900;
        frame = c < 260 ? 0 : c < 400 ? 1 : c < 640 ? 2 : 0;
      } else if (mode === 'sterben') {
        anim = 'die';
        frame = Math.min(2, Math.floor(((t + s.id * 50) % 1500) / 150));
      }
      const lift = air ? AIR_HEIGHT + Math.round(Math.sin(t / 320 + s.id) * 1.5) : 0;
      const gx = Math.round(x);
      const gy = Math.round(y);
      const r = Math.max(4, Math.round(TROOP_ART[s.type].box.w / 7));
      artist.shadow(ctx, gx, gy, air ? r - 1 : r, air ? 0.18 : 0.3);
      if (ring) artist.ring(ctx, gx, gy, r + 1, TEAM[color], s.level % 2 === 1);
      artist.sheets.draw(ctx, s.type, s.level, color, dir, anim, frame, gx, gy - lift);
    }
  }
}
