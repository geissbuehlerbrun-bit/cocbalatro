/**
 * Allgemeiner Dialog im Pixel-Stil (modal): Titel, Textzeilen, optionaler
 * Schieberegler, Knöpfe in Reihen. Für Upgrade, «Alle Mauern», Entlassen,
 * Truppen-Info und Layout-Plätze.
 */
import { pixelText } from '../pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from '../pixel-ui.js';

/**
 * @typedef {object} DialogButton
 * @property {string} label
 * @property {() => void} onPress
 * @property {boolean} [disabled]
 * @property {string} [fill]
 * @property {number} [row]  Knopfreihe (0 = oberste)
 */

/**
 * @typedef {object} DialogSlider
 * @property {number} min
 * @property {number} max
 * @property {number} value
 * @property {(v: number) => string} label
 */

/**
 * @typedef {object} DialogSpec
 * @property {string} title
 * @property {string[]} [lines]
 * @property {DialogButton[]} buttons
 * @property {DialogSlider} [slider]
 * @property {(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) => number} [draw]
 *   eigene Zeichnung unter den Zeilen, gibt die benutzte Höhe zurück
 * @property {number} [width]
 * @property {'center' | 'bottom'} [align] bottom: Dorf bleibt oben sichtbar (Upgrade-Vorschau)
 * @property {boolean} [dim] Hintergrund abdunkeln (Standard: ja)
 */

export class Dialog {
  constructor() {
    /** @type {DialogSpec | null} */
    this.spec = null;
    /** @type {PixelButton[]} */
    this.buttons = [];
    this.closeButton = new PixelButton('Schliessen', () => this.close(), { fill: '#5a4a3a', light: '#9a8a7a' });
    /** @type {{x: number, y: number, w: number} | null} */
    this.sliderRect = null;
    /** @type {number | null} */
    this.sliderPointer = null;
  }

  get open() {
    return this.spec !== null;
  }

  /** @param {DialogSpec} spec */
  show(spec) {
    this.spec = spec;
    this.buttons = spec.buttons.map((b) => {
      const btn = new PixelButton(b.label, () => { if (!b.disabled) b.onPress(); }, b.fill ? { fill: b.fill } : {});
      if (b.disabled) { btn.fill = '#4a4038'; btn.light = '#6a6058'; }
      return btn;
    });
  }

  close() {
    this.spec = null;
    this.sliderPointer = null;
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    if (!this.spec) return false;
    const s = this.spec.slider;
    const r = this.sliderRect;
    if (s && r) {
      if (e.type === 'down' && e.y > r.y - 14 && e.y < r.y + 14 && e.x > r.x - 8 && e.x < r.x + r.w + 8) this.sliderPointer = e.id;
      if (this.sliderPointer === e.id) {
        const k = Math.min(1, Math.max(0, (e.x - r.x) / r.w));
        s.value = Math.round(s.min + (s.max - s.min) * k);
        if (e.type === 'up' || e.type === 'cancel') this.sliderPointer = null;
        return true;
      }
    }
    for (const b of [...this.buttons, this.closeButton]) if (b.handle(e)) return true;
    return true;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    const spec = this.spec;
    if (!spec) return;
    const t = minTouch(view);
    if (spec.dim !== false) {
      ctx.fillStyle = 'rgba(10, 6, 4, 0.55)';
      ctx.fillRect(0, 0, view.width, view.height);
    }
    const w = Math.min(view.width - 20, spec.width ?? 340);
    const lines = spec.lines ?? [];
    const rows = Math.max(0, ...spec.buttons.map((b) => (b.row ?? 0) + 1));
    const customH = spec.draw ? 70 : 0;
    const h = Math.min(view.height - 12, 34 + lines.length * 13 + customH + (spec.slider ? 34 : 0) + rows * (t + 6) + t + 14);
    const x = Math.round((view.width - w) / 2);
    const y = spec.align === 'bottom' ? Math.round(view.height - h - 6) : Math.round((view.height - h) / 2);
    pixelPanel(ctx, x, y, w, h);
    pixelText(ctx, spec.title, x + w / 2, y + 14, { size: 10, align: 'center', color: UI.gold });
    let yy = y + 32;
    for (const line of lines) {
      pixelText(ctx, line, x + w / 2, yy, { size: 6, align: 'center' });
      yy += 13;
    }
    if (spec.draw) yy += spec.draw(ctx, x, yy, w);
    if (spec.slider) {
      const s = spec.slider;
      const sx = x + 24;
      const sw = w - 48;
      this.sliderRect = { x: sx, y: yy + 16, w: sw };
      ctx.fillStyle = UI.ink;
      ctx.fillRect(sx - 1, yy + 14, sw + 2, 5);
      ctx.fillStyle = UI.gold;
      const k = s.max > s.min ? (s.value - s.min) / (s.max - s.min) : 0;
      ctx.fillRect(sx, yy + 15, Math.round(sw * k), 3);
      ctx.fillStyle = UI.energy;
      ctx.fillRect(sx + Math.round(sw * k), yy + 15, sw - Math.round(sw * k), 3);
      pixelPanel(ctx, sx + sw * k - 5, yy + 9, 10, 15, UI.text, '#fff');
      pixelText(ctx, s.label(s.value), x + w / 2, yy + 2, { size: 6, align: 'center' });
      yy += 34;
    } else {
      this.sliderRect = null;
    }
    for (let row = 0; row < rows; row++) {
      const inRow = spec.buttons.map((b, i) => ({ b, i })).filter(({ b }) => (b.row ?? 0) === row);
      const bw = (w - 16 - (inRow.length - 1) * 6) / Math.max(1, inRow.length);
      inRow.forEach(({ i }, k) => {
        this.buttons[i].place(x + 8 + bw / 2 + k * (bw + 6), yy + t / 2, bw, t);
        this.buttons[i].render(ctx);
      });
      yy += t + 6;
    }
    this.closeButton.place(x + w / 2, y + h - 8 - t / 2, Math.min(w - 16, 140), t);
    this.closeButton.render(ctx);
  }
}
