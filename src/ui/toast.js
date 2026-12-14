/**
 * Kurze Hinweis-Nachrichten oben («Nicht genug Gold.»), mit Vibration bei
 * Fehlern. Nur Anzeige.
 */
import { CONFIG } from '../config.js';
import { pixelText, pixelWidth } from './pixel-font.js';
import { UI, pixelPanel } from './pixel-ui.js';

export class Toasts {
  constructor() {
    /** @type {{text: string, error: boolean, at: number}[]} */
    this.list = [];
  }

  /**
   * @param {string} text
   * @param {boolean} [error] Fehler: rot und kurze Vibration
   */
  show(text, error = true) {
    const now = performance.now();
    this.list = this.list.filter((t) => t.text !== text).slice(-1);
    this.list.push({ text, error, at: now });
    if (error && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(CONFIG.buildUi.vibrateMs);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} cx Mitte
   * @param {number} y Oberkante
   */
  render(ctx, cx, y) {
    const now = performance.now();
    const ms = CONFIG.buildUi.toastMs;
    this.list = this.list.filter((t) => now - t.at < ms);
    this.list.forEach((t, i) => {
      const age = now - t.at;
      const alpha = Math.min(1, age / 120, (ms - age) / 300);
      const w = pixelWidth(ctx, t.text, 8) + 20;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      const yy = y + i * 26 - (1 - Math.min(1, age / 120)) * 8;
      pixelPanel(ctx, cx - w / 2, yy, w, 22, t.error ? UI.redDark : '#2c5e3b', t.error ? '#e88' : '#8fe39a');
      pixelText(ctx, t.text, cx, yy + 12, { size: 8, align: 'center' });
      ctx.restore();
    });
  }
}
