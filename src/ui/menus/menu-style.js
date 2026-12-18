/**
 * Einheitlicher Pixel-Stil der Menüs (Prompt 24):
 *   - Hintergrund aus dunklen Holzplanken
 *   - Holzrahmen-Tafeln mit Eisennieten (woodPanel)
 *   - Pergament für Texte (parchment) mit dunkler Tinte (inkText)
 *   - MenuButton: Knopf mit Druck-Animation (einsinken, beim Loslassen
 *     federnd zurück) und Klick-Sound (über UI_EVENTS.press, siehe button.js)
 * Alles per Code aus Rechtecken, keine Bilddateien.
 */
import { CONFIG } from '../../config.js';
import { pixelFont, pixelText } from '../pixel-font.js';
import { PixelButton, UI } from '../pixel-ui.js';
import { Button } from '../button.js';

export const WOOD = Object.freeze({
  dark: '#2b1a0e',
  mid: '#5b3a1e',
  light: '#7a5130',
  grain: '#4a2e16',
  edge: '#9a6a3e',
  nail: '#c9c2b0',
  nailDark: '#5a564c',
});

export const PARCHMENT = Object.freeze({
  paper: '#ecd8a8',
  shade: '#d6bb82',
  edge: '#a8854a',
  ink: '#3a2412',
  inkDim: '#7a5a34',
  red: '#9c2a1c',
  green: '#2f6b2a',
});

/** Farbsätze der Menüknöpfe. */
export const BTN = Object.freeze({
  green: { fill: UI.green, light: '#8fe39a' },
  gold: { fill: '#c08a1e', light: '#ffd23f' },
  wood: { fill: WOOD.light, light: '#b08458' },
  red: { fill: UI.redDark, light: '#e88' },
  blue: { fill: '#3b5d9d', light: '#8fb0ef' },
  grey: { fill: '#4a4038', light: '#6a6058' },
});

/**
 * Kleine feste Zufallszahl (Maserung, Pergament-Rand) – nur Grafik.
 * @param {number} n
 */
function noise(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Hintergrund: waagrechte Holzplanken mit Maserung und Fugen.
 * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view
 */
export function drawMenuBackground(ctx, view) {
  const { width, height } = view;
  ctx.fillStyle = WOOD.dark;
  ctx.fillRect(0, 0, width, height);
  const plank = 24;
  for (let row = 0; row * plank < height; row++) {
    const y = row * plank;
    ctx.fillStyle = row % 2 ? '#35210f' : '#3a2412';
    ctx.fillRect(0, y, width, plank - 2);
    ctx.fillStyle = '#1c1008';
    ctx.fillRect(0, y + plank - 2, width, 2);
    // Stösse der Planken versetzt
    const off = (row % 3) * 70;
    for (let x = off; x < width; x += 210) ctx.fillRect(Math.round(x), y, 2, plank - 2);
    // Maserung
    ctx.fillStyle = '#2a190c';
    for (let k = 0; k < width / 40; k++) {
      const gx = Math.round(noise(row * 31 + k) * width);
      const gy = y + 4 + Math.round(noise(row * 17 + k * 3) * (plank - 10));
      ctx.fillRect(gx, gy, 8 + Math.round(noise(k + row) * 20), 1);
    }
  }
  // Vignette an den Rändern
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, width, 6);
  ctx.fillRect(0, height - 6, width, 6);
}

/**
 * Holzrahmen-Tafel: Rahmen aus Brettern mit Nieten, innen dunkler Grund.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {{title?: string, inner?: string}} [o]
 */
export function woodPanel(ctx, x, y, w, h, o = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const f = 5; // Rahmenbreite
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(x + 3, y + 3, w, h);
  ctx.fillStyle = UI.ink;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = WOOD.mid;
  ctx.fillRect(x, y, w, h);
  // Kanten hell/dunkel
  ctx.fillStyle = WOOD.edge;
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = WOOD.grain;
  ctx.fillRect(x, y + h - 1, w, 1);
  ctx.fillRect(x + w - 1, y, 1, h);
  // Maserung im Rahmen
  ctx.fillStyle = WOOD.grain;
  for (let k = 8; k < w - 8; k += 23) ctx.fillRect(x + k, y + 2, 9, 1);
  for (let k = 12; k < w - 8; k += 29) ctx.fillRect(x + k, y + h - 3, 7, 1);
  // Innenfläche
  ctx.fillStyle = UI.ink;
  ctx.fillRect(x + f - 1, y + f - 1, w - 2 * f + 2, h - 2 * f + 2);
  ctx.fillStyle = o.inner ?? '#2a1c10';
  ctx.fillRect(x + f, y + f, w - 2 * f, h - 2 * f);
  // Nieten in den Ecken
  for (const [nx, ny] of [[x + 2, y + 2], [x + w - 4, y + 2], [x + 2, y + h - 4], [x + w - 4, y + h - 4]]) {
    ctx.fillStyle = WOOD.nailDark;
    ctx.fillRect(nx, ny, 2, 2);
    ctx.fillStyle = WOOD.nail;
    ctx.fillRect(nx, ny, 1, 1);
  }
  if (o.title) {
    ctx.font = pixelFont(8);
    const tw = ctx.measureText(o.title).width + 16;
    const tx = Math.round(x + w / 2 - tw / 2);
    parchment(ctx, tx, y - 8, tw, 15);
    inkText(ctx, o.title, x + w / 2, y, { size: 8, align: 'center' });
  }
}

/**
 * Pergament mit ausgefranstem Rand.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h
 */
export function parchment(ctx, x, y, w, h) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x + 2, y + 2, w, h);
  ctx.fillStyle = PARCHMENT.edge;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PARCHMENT.paper;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = PARCHMENT.shade;
  ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
  // ausgefranste Kanten: einzelne Pixel heller/dunkler
  for (let k = 2; k < w - 2; k += 3) {
    const n = noise(k + x * 0.3 + y);
    if (n < 0.35) { ctx.fillStyle = PARCHMENT.shade; ctx.fillRect(x + k, y + 1, 2, 1); }
    if (n > 0.7) { ctx.fillStyle = PARCHMENT.edge; ctx.fillRect(x + k, y + h - 1, 2, 1); }
  }
  for (let k = 2; k < h - 2; k += 3) {
    if (noise(k * 7 + x) < 0.4) { ctx.fillStyle = PARCHMENT.shade; ctx.fillRect(x + 1, y + k, 1, 2); ctx.fillRect(x + w - 2, y + k + 1, 1, 2); }
  }
}

/**
 * Tinte auf Pergament (ohne helle Kontur).
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} x @param {number} y
 * @param {{size?: number, color?: string, align?: CanvasTextAlign}} [o]
 */
export function inkText(ctx, text, x, y, o = {}) {
  pixelText(ctx, text, x, y, { size: o.size ?? 8, color: o.color ?? PARCHMENT.ink, outline: PARCHMENT.paper, align: o.align });
}

/**
 * Text in Zeilen umbrechen (Pixel-Schrift).
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} maxW @param {number} size
 * @returns {string[]}
 */
export function wrapText(ctx, text, maxW, size) {
  ctx.font = pixelFont(size);
  /** @type {string[]} */
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** Menüknopf mit Druck-Animation (gleiche Bedienung wie PixelButton). */
export class MenuButton extends PixelButton {
  /**
   * @param {string} label @param {() => void} onPress
   * @param {{fill?: string, light?: string}} [colors] Standard: Holz
   */
  constructor(label, onPress, colors = BTN.wood) {
    super(label, onPress, colors);
    /** ms des letzten Loslassens (für das Nachfedern) */
    this.releasedAt = -1e9;
    this.enabled = true;
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    if (!this.enabled && e.type === 'down') return this.visible && this.contains(e.x, e.y);
    const was = this.pressedBy !== null;
    const used = super.handle(e);
    if (was && this.pressedBy === null) this.releasedAt = performance.now();
    return used;
  }

  /** Versatz nach unten und Breitenfaktor der Animation. @returns {{dy: number, k: number}} */
  motion() {
    if (this.pressedBy !== null) return { dy: 3, k: 0.96 };
    const t = (performance.now() - this.releasedAt) / CONFIG.menus.pressMs;
    if (t >= 1 || t < 0) return { dy: 0, k: 1 };
    const spring = Math.sin(t * Math.PI) * (1 - t); // kurz über die Ruhelage hinaus
    return { dy: Math.round(-2 * spring), k: 1 + 0.04 * spring };
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    if (!this.visible) return;
    Button.drawn.push(this);
    const { dy, k } = this.motion();
    const w = Math.round(this.w * k);
    const h = Math.round(this.h * (2 - k));
    const x = Math.round(this.x + (this.w - w) / 2);
    const y = Math.round(this.y + (this.h - h) / 2 + dy);
    const pressed = this.pressedBy !== null;
    // Sockel (der Knopf sinkt in ihn hinein)
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(Math.round(this.x) + 1, Math.round(this.y) + 4, Math.round(this.w), Math.round(this.h));
    ctx.fillStyle = UI.ink;
    ctx.fillRect(x - 1, y, w + 2, h);
    ctx.fillRect(x, y - 1, w, h + 2);
    ctx.fillStyle = this.enabled ? this.fill : '#4a4440';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = this.enabled ? this.light : '#6a6460';
    if (!pressed) { ctx.fillRect(x + 1, y + 1, w - 2, 2); ctx.fillRect(x + 1, y + 1, 1, h - 3); }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
    let size = 8;
    ctx.font = pixelFont(size);
    if (ctx.measureText(this.label).width > w - 10) size = 6;
    pixelText(ctx, this.label, x + w / 2, y + h / 2 + 1, { size, align: 'center', color: this.enabled ? UI.text : UI.dim });
  }
}
