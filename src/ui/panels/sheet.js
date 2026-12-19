/**
 * Gemeinsame Teile der Bau-Panels: Tafel am unteren Rand mit Titel und
 * Schliessen-Knopf, waagrecht scrollbare Kartenreihe, Zeilenumbruch.
 */
import { pixelText, pixelWidth } from '../pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from '../pixel-ui.js';
import { CONFIG } from '../../config.js';

/**
 * Text in Zeilen umbrechen, die höchstens maxW breit sind.
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} maxW @param {number} size
 * @returns {string[]}
 */
export function wrapText(ctx, text, maxW, size) {
  const words = text.split(' ');
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && pixelWidth(ctx, next, size) > maxW) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Tafel am unteren Bildrand (Bauen, Armee, Forschung). */
export class Sheet {
  /** @param {string} title @param {() => void} onClose */
  constructor(title, onClose) {
    this.title = title;
    this.closeButton = new PixelButton('X', onClose, { fill: '#5a4a3a', light: '#9a8a7a' });
    /** @type {{x: number, y: number, w: number, h: number}} */
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
  }

  /**
   * Fläche berechnen und Rahmen zeichnen.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   * @param {number} h gewünschte Höhe
   * @param {string} [subtitle]
   */
  draw(ctx, view, h, subtitle) {
    const t = minTouch(view);
    const r = { x: 4, y: view.height - h - 4, w: view.width - 8, h };
    this.rect = r;
    pixelPanel(ctx, r.x, r.y, r.w, r.h);
    pixelText(ctx, this.title, r.x + 10, r.y + 12, { size: 8, color: UI.gold });
    if (subtitle) pixelText(ctx, subtitle, r.x + 18 + pixelWidth(ctx, this.title, 8), r.y + 12, { size: 6, color: UI.dim });
    this.closeButton.place(r.x + r.w - t / 2 - 4, r.y + t / 2 + 2, t, t);
    this.closeButton.render(ctx);
  }

  /** @param {number} px @param {number} py */
  contains(px, py) {
    const r = this.rect;
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }
}

/**
 * Waagrecht scrollbare Reihe von Karten mit Tippen, Halten und
 * «aus der Tafel ziehen». Die Karten selbst zeichnet der Aufrufer.
 */
export class CardRow {
  constructor() {
    this.scroll = 0;
    this.maxScroll = 0;
    /** @type {{x: number, y: number, w: number, h: number}} */
    this.area = { x: 0, y: 0, w: 1, h: 1 };
    this.cardW = 100;
    this.gap = 6;
    this.count = 0;
    /** @type {{id: number, x: number, y: number, startX: number, startY: number, index: number, mode: 'press'|'scroll'|'out', at: number, scroll0: number} | null} */
    this.press = null;
  }

  /**
   * @param {{x: number, y: number, w: number, h: number}} area
   * @param {number} cardW @param {number} count
   */
  layout(area, cardW, count) {
    this.area = area;
    this.cardW = cardW;
    this.count = count;
    this.maxScroll = Math.max(0, count * (cardW + this.gap) - this.gap - area.w);
    this.scroll = Math.max(0, Math.min(this.maxScroll, this.scroll));
  }

  /** Linke Kante der Karte i (Bildschirm). @param {number} i */
  cardX(i) {
    return this.area.x + i * (this.cardW + this.gap) - this.scroll;
  }

  /** @param {number} px @param {number} py @returns {number} Index oder -1 */
  indexAt(px, py) {
    const a = this.area;
    if (px < a.x || px > a.x + a.w || py < a.y || py > a.y + a.h) return -1;
    const i = Math.floor((px - a.x + this.scroll) / (this.cardW + this.gap));
    const inCard = px - this.cardX(i) <= this.cardW;
    return i >= 0 && i < this.count && inCard ? i : -1;
  }

  /**
   * @param {import('../pointer.js').GamePointerEvent} e
   * @param {{tap?: (i: number, x: number, y: number) => void, out?: (i: number, e: any) => boolean,
   *   hold?: (i: number) => void, release?: () => void}} cb
   *   out: Finger verlässt die Tafel nach oben (true = übernommen)
   * @returns {boolean}
   */
  handle(e, cb) {
    const tol = CONFIG.input.tapMoveTolerance;
    if (e.type === 'down') {
      const a = this.area;
      if (e.x < a.x || e.x > a.x + a.w || e.y < a.y || e.y > a.y + a.h) return false;
      this.press = { id: e.id, x: e.x, y: e.y, startX: e.x, startY: e.y, index: this.indexAt(e.x, e.y), mode: 'press',
        at: performance.now(), scroll0: this.scroll };
      return true;
    }
    const p = this.press;
    if (!p || p.id !== e.id) return false;
    if (e.type === 'move') {
      p.x = e.x;
      p.y = e.y;
      if (p.mode === 'press') {
        const dx = e.x - p.startX;
        const dy = e.y - p.startY;
        if (Math.abs(dx) > tol && Math.abs(dx) >= Math.abs(dy)) p.mode = 'scroll';
        else if (dy < -tol * 2 && e.y < this.area.y && p.index >= 0 && cb.out?.(p.index, e)) {
          p.mode = 'out';
          this.press = null;
          cb.release?.();
          return true;
        }
      }
      if (p.mode === 'scroll') this.scroll = Math.max(0, Math.min(this.maxScroll, p.scroll0 - (e.x - p.startX)));
      return true;
    }
    this.press = null;
    cb.release?.();
    if (e.type === 'up' && p.mode === 'press' && p.index >= 0 && p.index === this.indexAt(e.x, e.y)) cb.tap?.(p.index, e.x, e.y);
    return true;
  }

  /** Gedrückte Karte (für Halten), sonst -1. */
  heldIndex() {
    return this.press && this.press.mode === 'press' ? this.press.index : -1;
  }

  /** Bildlauf-Anzeige. @param {CanvasRenderingContext2D} ctx */
  drawScrollbar(ctx) {
    if (this.maxScroll <= 0) return;
    const a = this.area;
    const total = this.maxScroll + a.w;
    const w = Math.max(16, (a.w * a.w) / total);
    const x = a.x + (this.scroll / this.maxScroll) * (a.w - w);
    ctx.fillStyle = UI.ink;
    ctx.fillRect(a.x, a.y + a.h + 2, a.w, 3);
    ctx.fillStyle = UI.dim;
    ctx.fillRect(Math.round(x), a.y + a.h + 2, Math.round(w), 3);
  }
}

/**
 * Kleiner Knopf-Bereich in einer Karte (gross genug zum Tippen).
 * @param {number} cx @param {number} cy @param {number} t Tippfläche
 */
export function hitBox(cx, cy, t) {
  return { x: cx - t / 2, y: cy - t / 2, w: t, h: t };
}

/** @param {{x: number, y: number, w: number, h: number}} r @param {number} px @param {number} py */
export function inRect(r, px, py) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
