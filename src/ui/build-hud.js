/**
 * Anzeige der Bauphase (Querformat):
 *   oben       Gold und Energie mit Lagergrenze als dünnem Balken,
 *              Phase + Timer (unter 15 s rot), Leben beider Seiten, Ante
 *   unten links  Bauen (Hammer), Armee (Schwert), Forschung (Kolben),
 *              Rückgängig, Layouts
 *   unten rechts «Bereit» (grün) → «Warte auf Gegner» + Abbrechen;
 *              grau mit Hinweis, solange etwas fehlt
 * Nur Zeichnen und Knöpfe; die Szene entscheidet, was sie tun.
 */
import { CONFIG } from '../config.js';
import { drawIcon } from './pixel-icons.js';
import { pixelText, pixelWidth } from './pixel-font.js';
import { PixelButton, UI, drawHeart, drawResource, minTouch, pixelPanel } from './pixel-ui.js';
import { SETTINGS } from './settings.js';

/** Knopf mit Symbol und kleiner Beschriftung darunter. */
export class IconButton extends PixelButton {
  /**
   * @param {string} label @param {string} icon @param {() => void} onPress
   * @param {{fill?: string, light?: string}} [colors]
   */
  constructor(label, icon, onPress, colors = { fill: '#5a4a3a', light: '#9a8a7a' }) {
    super(label, onPress, colors);
    this.icon = icon;
    this.enabled = true;
    this.active = false;
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    if (!this.visible) return;
    const o = this.pressedBy !== null ? 2 : 0;
    const fill = !this.enabled ? '#3a3430' : this.active ? UI.goldDark : this.fill;
    ctx.save();
    this.squash(ctx);
    pixelPanel(ctx, this.x, this.y + o, this.w, this.h, fill, this.active ? UI.gold : this.light);
    ctx.save();
    if (!this.enabled) ctx.globalAlpha = 0.45;
    drawIcon(ctx, /** @type {any} */ (this.icon), this.x + this.w / 2, this.y + this.h * 0.4 + o, Math.max(1.5, this.h / 22));
    pixelText(ctx, this.label, this.x + this.w / 2, this.y + this.h - 6 + o, { size: 5, align: 'center' });
    ctx.restore();
    ctx.restore();
  }
}

/**
 * @typedef {object} BuildHudState
 * @property {number} gold @property {number} goldCap
 * @property {number} energy @property {number} energyCap
 * @property {string} phaseLabel
 * @property {number} secondsLeft
 * @property {[number, number]} lives  [du, Gegner]
 * @property {number} ante
 * @property {number} timeMs
 */

/**
 * Obere Leiste zeichnen.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{width: number, height: number, scale: number}} view
 * @param {BuildHudState} s
 */
export function drawTopBar(ctx, view, s) {
  const h = 30;
  // Gold und Energie
  resource(ctx, 6, 4, 'gold', s.gold, s.goldCap);
  resource(ctx, 112, 4, 'energy', s.energy, s.energyCap);
  // Phase und Timer
  const cx = view.width / 2;
  const warn = s.secondsLeft <= CONFIG.buildUi.warnSeconds;
  const pulse = warn && Math.floor(s.timeMs / 250) % 2 === 0;
  const mm = Math.floor(s.secondsLeft / 60);
  const ss = String(s.secondsLeft % 60).padStart(2, '0');
  pixelPanel(ctx, cx - 64, 3, 128, h, warn ? UI.redDark : UI.panel, warn ? '#e88' : UI.panelLight);
  pixelText(ctx, s.phaseLabel, cx, 11, { size: 6, align: 'center', color: UI.dim });
  pixelText(ctx, `${mm}:${ss}`, cx, 24, { size: 10, align: 'center', color: warn ? (pulse ? '#fff' : UI.red) : UI.text });
  // Leben und Ante
  const right = view.width - 6;
  const ante = `Ante ${s.ante}`;
  const aw = pixelWidth(ctx, ante, 6) + 12;
  pixelPanel(ctx, right - aw, 3, aw, 14);
  pixelText(ctx, ante, right - aw / 2, 10, { size: 6, align: 'center', color: UI.gold });
  const lives = (/** @type {string} */ label, /** @type {number} */ n, /** @type {number} */ y) => {
    const lw = pixelWidth(ctx, label, 5);
    const w = lw + 14 + n * 10;
    pixelPanel(ctx, right - w, y, w, 12);
    pixelText(ctx, label, right - w + 5, y + 6, { size: 5, color: UI.dim });
    for (let i = 0; i < n; i++) drawHeart(ctx, right - w + lw + 13 + i * 10, y + 6, 1, true);
  };
  lives('Du', s.lives[0], 20);
  lives('Gegner', s.lives[1], 35);
}

/**
 * Ressource mit Wert und dünnem Lagerbalken.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y
 * @param {'gold'|'energy'} res @param {number} value @param {number} cap
 */
function resource(ctx, x, y, res, value, cap) {
  const w = 100;
  pixelPanel(ctx, x, y, w, 26);
  drawResource(ctx, res, x + 11, y + 10, 1.8);
  const color = res === 'gold' ? UI.gold : UI.energy;
  pixelText(ctx, String(value), x + 22, y + 10, { size: 8, color });
  const bx = x + 5;
  const bw = w - 10;
  ctx.fillStyle = UI.ink;
  ctx.fillRect(bx, y + 19, bw, 4);
  ctx.fillStyle = res === 'gold' ? UI.goldDark : UI.energyDark;
  ctx.fillRect(bx + 1, y + 20, Math.round((bw - 2) * Math.min(1, value / Math.max(1, cap))), 2);
  if (value >= cap) pixelText(ctx, 'voll', x + w - 5, y + 10, { size: 5, align: 'right', color: UI.red });
}

/** Knöpfe unten (links Werkzeuge, rechts Bereit). */
export class BuildButtons {
  /**
   * @param {{build: () => void, army: () => void, research: () => void, undo: () => void, layouts: () => void,
   *   ready: () => void, cancelReady: () => void}} on
   */
  constructor(on) {
    this.build = new IconButton('Bauen', 'hammer', on.build);
    this.army = new IconButton('Armee', 'sword', on.army);
    this.research = new IconButton('Forschung', 'flask', on.research);
    this.undo = new IconButton('Zurück', 'undo', on.undo);
    this.layouts = new IconButton('Layouts', 'layout', on.layouts);
    this.ready = new PixelButton('Bereit', on.ready, { fill: UI.green, light: '#8fe39a' });
    this.cancel = new PixelButton('Abbrechen', on.cancelReady, { fill: UI.redDark, light: '#e88' });
    this.left = [this.build, this.army, this.research, this.undo, this.layouts];
    /** rechte Kante der linken Knöpfe, linke Kante von «Bereit» (für die Info-Leiste) */
    this.leftEdge = 0;
    this.rightEdge = 0;
    this.top = 0;
  }

  all() {
    return [...this.left, this.ready, this.cancel];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  handle(e) {
    for (const b of this.all()) if (b.handle(e)) return true;
    return false;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   * @param {{ready: 'blocked' | 'open' | 'waiting', hint: string, undo: boolean, research: boolean, open: string}} s
   */
  render(ctx, view, s) {
    const t = Math.max(minTouch(view), 40);
    const y = view.height - t / 2 - 6;
    this.top = view.height - t - 6;
    this.undo.visible = s.undo;
    this.research.enabled = s.research;
    this.build.active = s.open === 'shop';
    this.army.active = s.open === 'army';
    this.research.active = s.open === 'research';
    // Linkshänder-Modus (Prompt 24): «Bereit» links, Werkzeuge rechts
    const flip = SETTINGS.leftHanded;
    const rw = Math.min(170, Math.max(120, view.width * 0.2));
    let x = flip ? view.width - 6 : 6;
    for (const b of this.left) {
      if (!b.visible) continue;
      b.place(flip ? x - t * 0.6 : x + t * 0.6, y, t * 1.2, t);
      b.render(ctx);
      x += (flip ? -1 : 1) * (t * 1.2 + 4);
    }
    const r = this.ready;
    r.place(flip ? rw / 2 + 6 : view.width - rw / 2 - 6, y, rw, t);
    this.leftEdge = flip ? rw + 10 : x;
    this.rightEdge = flip ? x : view.width - rw - 10;
    if (s.ready === 'waiting') {
      r.label = 'Warte auf Gegner';
      r.fill = '#8a7a3a';
      r.light = '#e8d88a';
    } else {
      r.label = 'Bereit';
      r.fill = s.ready === 'open' ? UI.green : '#5a5450';
      r.light = s.ready === 'open' ? '#8fe39a' : '#8a8480';
    }
    r.render(ctx);
    if (s.ready === 'waiting') {
      const dots = '.'.repeat(1 + (Math.floor(performance.now() / 400) % 3));
      pixelText(ctx, dots, r.x + r.w - 10, r.y + 8, { size: 6, align: 'center' });
    }
    this.cancel.visible = s.ready === 'waiting';
    this.cancel.place(r.x + r.w / 2, r.y - t * 0.45 - 4, rw * 0.7, t * 0.9);
    this.cancel.render(ctx);
    if (s.ready === 'blocked' && s.hint) {
      const w = pixelWidth(ctx, s.hint, 5) + 10;
      const hx = Math.max(6, Math.min(view.width - w - 6, r.x + r.w / 2 - w / 2));
      pixelPanel(ctx, hx, r.y - 16, w, 12, '#3a3430', '#6a6058');
      pixelText(ctx, s.hint, hx + w / 2, r.y - 10, { size: 5, align: 'center', color: UI.text });
    }
  }
}
