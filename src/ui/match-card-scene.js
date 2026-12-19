/**
 * Zwischenkarte im Match: «Ante 2 – Kobold-Lager: Sumpflager», «PvP!»,
 * «Blutmond! …» mit rotem Mond. Verschwindet nach CONFIG.singlePlayer.cardMs
 * oder beim Tippen; «hold»-Karten bleiben, bis der Controller weiterschaltet.
 */
import { CONFIG } from '../config.js';
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { UI } from './pixel-ui.js';

/** Roter Pixel-Mond (Kreis aus Quadraten mit Kratern). */
const MOON = [
  '....oooo....',
  '..oo####oo..',
  '.o###++###o.',
  '.o##+##xx##o',
  'o#########xo',
  'o###xx#####o',
  'o###xx#####o',
  'o#########+o',
  '.o###+####o.',
  '.o#######xo.',
  '..oo####oo..',
  '....oooo....',
];

export class MatchCardScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    /** @type {import('./match-controller.js').Card} */
    this.card = { title: '' };
    this.onDone = () => {};
    this.at = 0;
    this.done = false;
  }

  /** @param {{card: import('./match-controller.js').Card, onDone: () => void}} p */
  enter(p) {
    this.card = p.card;
    this.onDone = p.onDone;
    this.at = performance.now();
    this.done = false;
  }

  finish() {
    if (this.done || this.card.hold) return;
    this.done = true;
    this.onDone();
  }

  tick() {
    // Knirps erklärt gerade etwas: Karte bleibt stehen
    if (this.scenes.overlay?.active) { this.at = Math.max(this.at, performance.now() - CONFIG.singlePlayer.cardMs + 800); return; }
    if (performance.now() - this.at >= CONFIG.singlePlayer.cardMs) this.finish();
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    // kurz warten, damit ein Tippen aus der Szene davor die Karte nicht überspringt
    if (e.type === 'up' && performance.now() - this.at > 300) this.finish();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const { width, height } = this.scenes.view;
    const c = this.card;
    const age = performance.now() - this.at;
    ctx.fillStyle = c.moon ? '#1a0606' : THEME.background;
    ctx.fillRect(0, 0, width, height);
    const k = Math.min(1, age / 250);
    ctx.save();
    ctx.globalAlpha = k;
    let y = height * 0.42;
    if (c.moon) {
      const s = 7;
      const glow = 0.25 + 0.1 * Math.sin(age / 300);
      ctx.fillStyle = `rgba(232,69,60,${glow})`;
      ctx.beginPath();
      ctx.arc(width / 2, height * 0.26, s * 10, 0, Math.PI * 2);
      ctx.fill();
      MOON.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const ch = row[i];
          if (ch === '.') continue;
          ctx.fillStyle = ch === 'o' ? '#5a0e0a' : ch === '+' ? '#ff8a7a' : ch === 'x' ? '#a82a22' : UI.red;
          ctx.fillRect(Math.round(width / 2 + (i - 6) * s), Math.round(height * 0.26 + (j - 6) * s), s, s);
        }
      });
      y = height * 0.58;
    }
    const rise = (1 - k) * 12;
    pixelText(ctx, c.title, width / 2, y + rise, { size: 32, align: 'center', color: c.moon ? UI.red : UI.gold });
    if (c.text) pixelText(ctx, c.text, width / 2, y + 40 + rise, { size: 12, align: 'center' });
    if (c.hold) {
      const dots = '.'.repeat(1 + Math.floor(age / 400) % 3);
      pixelText(ctx, dots, width / 2, y + 70, { size: 12, align: 'center', color: UI.dim });
    } else {
      pixelText(ctx, 'Tippen zum Weiter', width / 2, height - 24, { size: 8, align: 'center', color: UI.dim });
    }
    ctx.restore();
  }
}
