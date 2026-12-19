/**
 * Pixel-Wischen zwischen Szenen (Prompt 24): CONFIG.menus.wipeMs lang.
 * Erste Hälfte: das letzte Bild der alten Szene wird von Blöcken
 * (schräg von links oben) zugedeckt. Zweite Hälfte: die neue Szene läuft
 * schon und die Blöcke verschwinden wieder. Der Szenenwechsel selbst ist
 * sofort (Logik und Tests merken nichts davon), das Wischen ist nur Bild.
 */
import { CONFIG } from '../config.js';

const M = CONFIG.menus;

export class PixelWipe {
  constructor() {
    this.start = -1e9;
    /** @type {HTMLCanvasElement | OffscreenCanvas | null} letztes Bild der alten Szene */
    this.snap = null;
  }

  /**
   * Wischen starten; merkt sich das aktuelle Bild.
   * @param {HTMLCanvasElement | null} canvas Haupt-Canvas (null in Node-Tests)
   * @param {number} [now]
   */
  begin(canvas, now = performance.now()) {
    this.start = now;
    this.snap = null;
    if (!canvas || typeof document === 'undefined' || canvas.width === 0) return;
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    c.getContext('2d')?.drawImage(canvas, 0, 0);
    this.snap = c;
  }

  /** Läuft das Wischen? @param {number} [now] */
  active(now = performance.now()) {
    return now - this.start < M.wipeMs;
  }

  /**
   * Über die frisch gezeichnete Szene legen.
   * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} [now]
   */
  render(ctx, view, now = performance.now()) {
    const t = (now - this.start) / M.wipeMs;
    if (t < 0 || t >= 1) { this.snap = null; return; }
    let cover;
    if (t < 0.5) {
      if (this.snap) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(this.snap, 0, 0);
        ctx.restore();
      }
      cover = t / 0.5;
    } else {
      cover = 1 - (t - 0.5) / 0.5;
    }
    drawBlocks(ctx, view, cover);
  }
}

/**
 * Blöcke zeichnen: Anteil cover (0 … 1) des Bildschirms ist zu.
 * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} cover
 */
export function drawBlocks(ctx, view, cover) {
  if (cover <= 0) return;
  const s = M.wipeBlock;
  const cols = Math.ceil(view.width / s);
  const rows = Math.ceil(view.height / s);
  const span = cols + rows * 0.6;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const jitter = ((i * 7 + j * 13) % 10) / 10;
      const threshold = ((i + j * 0.6) / span) * 0.8 + jitter * 0.2;
      if (cover <= threshold) continue;
      const k = Math.min(1, (cover - threshold) * 8); // Block wächst kurz auf
      const size = Math.ceil(s * k);
      ctx.fillStyle = (i + j) % 2 ? '#120c08' : '#1c1209';
      ctx.fillRect(i * s + (s - size) / 2, j * s + (s - size) / 2, size, size);
    }
  }
}
