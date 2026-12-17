/**
 * Konfetti für den Sieg-Bildschirm (Prompt 24): kleine Pixel-Rechtecke, die
 * von oben fallen, flattern und am Boden verschwinden. Reine Grafik, darum
 * darf hier Math.random verwendet werden (nicht in src/core).
 * Die Menge richtet sich nach CONFIG.menus.confetti × Grafikqualität.
 */
import { CONFIG } from '../../config.js';

const COLORS = ['#ffd23f', '#ff6b6b', '#5ad1ff', '#8fe39a', '#c58fff', '#ffffff'];

/**
 * @typedef {object} ConfettiBit
 * @property {number} x @property {number} y
 * @property {number} vx @property {number} vy
 * @property {number} phase Flatter-Phase
 * @property {number} size
 * @property {string} color
 */

export class Confetti {
  constructor() {
    /** @type {ConfettiBit[]} */
    this.bits = [];
    this.last = 0;
  }

  /**
   * Neuer Schwall über die ganze Breite.
   * @param {number} width @param {number} [share] Anteil (Grafikqualität)
   */
  burst(width, share = 1) {
    const count = Math.round(CONFIG.menus.confetti * share);
    this.bits = [];
    for (let i = 0; i < count; i++) {
      this.bits.push({
        x: Math.random() * width,
        y: -10 - Math.random() * 220,
        vx: (Math.random() - 0.5) * 30,
        vy: 30 + Math.random() * 50,
        phase: Math.random() * Math.PI * 2,
        size: 2 + Math.floor(Math.random() * 3),
        color: COLORS[i % COLORS.length],
      });
    }
    this.last = 0;
  }

  /** @returns {boolean} läuft noch */
  get active() {
    return this.bits.length > 0;
  }

  /**
   * Bewegen und zeichnen.
   * @param {CanvasRenderingContext2D} ctx @param {number} height @param {number} now ms
   */
  render(ctx, height, now) {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    ctx.save();
    for (const b of this.bits) {
      b.phase += dt * 6;
      b.x += (b.vx + Math.sin(b.phase) * 18) * dt;
      b.y += b.vy * dt;
      // Flattern: die Breite schwankt, wie ein drehendes Papierstück
      const w = Math.max(1, Math.round(b.size * Math.abs(Math.cos(b.phase))));
      ctx.fillStyle = b.color;
      ctx.fillRect(Math.round(b.x), Math.round(b.y), w, b.size);
    }
    ctx.restore();
    this.bits = this.bits.filter((b) => b.y < height + 8);
  }
}
