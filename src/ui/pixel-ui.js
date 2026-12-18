/**
 * Pixel-Bausteine der Kampf-Oberfläche: Tafeln, Knöpfe, Herzen, Sterne,
 * Beute-Symbole. Alles per Code aus kleinen Bitmaps gezeichnet.
 */
import { Button } from './button.js';
import { CONFIG } from '../config.js';
import { pixelFont, pixelText } from './pixel-font.js';

export const UI = Object.freeze({
  ink: '#120c08',
  panel: '#2a2018',
  panelLight: '#4a3a2a',
  text: '#f3e2c0',
  dim: '#a8957a',
  gold: '#ffd23f',
  goldDark: '#b8860b',
  energy: '#9b7bff',
  energyDark: '#5a3fc0',
  red: '#e8453c',
  redDark: '#8c1f1a',
  green: '#4fbf5a',
  greenDark: '#2c6e33',
  star: '#ffd23f',
  starEmpty: '#3a3028',
});

/** Bitmaps: «#» Füllung, «o» Kontur, «+» Glanz. */
const HEART = ['.oo.oo.', 'o##o+#o', 'o#####o', 'o#####o', '.o###o.', '..o#o..', '...o...'];
const STAR = ['....o....', '...o#o...', '...o#o...', 'oooo#oooo', 'o#######o', '.o#####o.',
  '..o###o..', '.o##o##o.', 'o#o...o#o', 'oo.....oo'];
const COIN = ['.ooo.', 'o#+#o', 'o#+#o', 'o###o', '.ooo.'];
const BOLT = ['..oo', '.o#o', 'o##o', 'oo#o', '.o#o', '.oo.'];

/**
 * Zeichnet eine Bitmap.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string[]} rows
 * @param {number} x linke obere Ecke
 * @param {number} y
 * @param {number} s Pixelgrösse
 * @param {Record<string, string>} colors
 */
export function drawBitmap(ctx, rows, x, y, s, colors) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = colors[row[i]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x + i * s), Math.round(y + j * s), Math.ceil(s), Math.ceil(s));
    }
  });
}

/**
 * Herz (voll oder leer), Mittelpunkt cx/cy.
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} cy
 * @param {number} s @param {boolean} full
 */
export function drawHeart(ctx, cx, cy, s, full) {
  const fill = full ? UI.red : UI.starEmpty;
  drawBitmap(ctx, HEART, cx - 3.5 * s, cy - 3.5 * s, s, { o: UI.ink, '#': fill, '+': full ? '#ffb0a8' : fill });
}

/**
 * Zerbrechendes Herz: zwei Hälften kippen auseinander und fallen.
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} cy
 * @param {number} s @param {number} t 0..1
 */
export function drawBrokenHeart(ctx, cx, cy, s, t) {
  if (t <= 0) { drawHeart(ctx, cx, cy, s, true); return; }
  const shake = t < 0.25 ? Math.round(Math.sin(t * 90) * s * 0.6) : 0;
  const k = Math.max(0, (t - 0.25) / 0.75);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.globalAlpha = 1 - k * 0.8;
    ctx.translate(cx + shake + side * k * 6 * s, cy + k * k * 14 * s);
    ctx.rotate(side * k * 0.6);
    ctx.beginPath();
    ctx.rect(side < 0 ? -4 * s : 0, -4 * s, 4 * s, 8 * s);
    ctx.clip();
    drawHeart(ctx, 0, 0, s, true);
    // Riss im Zickzack
    ctx.fillStyle = UI.ink;
    for (let j = 0; j < 6; j++) ctx.fillRect(Math.round(((j % 2) - 0.5) * s), Math.round((j - 3) * s), s, s);
    ctx.restore();
  }
}

/**
 * Stern (gefüllt oder leerer Platz), Mittelpunkt cx/cy.
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} cy
 * @param {number} s @param {boolean} full
 */
export function drawStar(ctx, cx, cy, s, full) {
  drawBitmap(ctx, STAR, cx - 4.5 * s, cy - 5 * s, s,
    { o: full ? UI.ink : '#5a4a3a', '#': full ? UI.star : UI.starEmpty });
}

/**
 * Gold-Münze bzw. Energie-Blitz.
 * @param {CanvasRenderingContext2D} ctx @param {'gold'|'energy'} res
 * @param {number} cx @param {number} cy @param {number} s
 */
export function drawResource(ctx, res, cx, cy, s) {
  if (res === 'gold') drawBitmap(ctx, COIN, cx - 2.5 * s, cy - 2.5 * s, s, { o: UI.goldDark, '#': UI.gold, '+': '#fff4b0' });
  else drawBitmap(ctx, BOLT, cx - 2 * s, cy - 3 * s, s, { o: UI.energyDark, '#': UI.energy });
}

/**
 * Pixel-Tafel: dunkle Kontur, helle Oberkante, Schatten.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {string} [fill] @param {string} [light]
 */
export function pixelPanel(ctx, x, y, w, h, fill = UI.panel, light = UI.panelLight) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + 2, y + 2, w, h);
  ctx.fillStyle = UI.ink;
  ctx.fillRect(x - 1, y, w + 2, h);
  ctx.fillRect(x, y - 1, w, h + 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = light;
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  ctx.fillRect(x + 1, y + 1, 1, h - 3);
}

/**
 * Kleinste Tippfläche in Spieleinheiten (44 pt, unabhängig vom Massstab).
 * @param {{scale: number}} view
 * @returns {number}
 */
export function minTouch(view) {
  return Math.ceil(CONFIG.battleUi.minTouchPt / Math.max(0.01, view.scale));
}

/** Knopf im Pixel-Stil (gleiche Bedienung wie Button). */
export class PixelButton extends Button {
  /**
   * @param {string} label
   * @param {() => void} onPress
   * @param {{fill?: string, light?: string}} [colors]
   */
  constructor(label, onPress, colors = {}) {
    super(label, onPress);
    this.fill = colors.fill ?? UI.green;
    this.light = colors.light ?? '#8fe39a';
    this.visible = true;
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  handle(e) {
    return this.visible ? super.handle(e) : false;
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    if (!this.visible) return;
    Button.drawn.push(this);
    const pressed = this.pressedBy !== null;
    const o = pressed ? 2 : 0;
    ctx.save();
    this.squash(ctx);
    pixelPanel(ctx, this.x, this.y + o, this.w, this.h, pressed ? UI.greenDark : this.fill, this.light);
    let size = 8;
    ctx.font = pixelFont(size);
    if (ctx.measureText(this.label).width > this.w - 10) size = 6;
    pixelText(ctx, this.label, this.x + this.w / 2, this.y + this.h / 2 + o + 1, { size, align: 'center' });
    ctx.restore();
  }
}
