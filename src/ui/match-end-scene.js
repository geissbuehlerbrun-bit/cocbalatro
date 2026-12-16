/**
 * Match-Ende: Sieg/Niederlage gross, Statistik (Antes, PvP-Sterne, beste
 * Truppe, längster Angriff), Knöpfe «Nochmal» (gleiche Optionen, neues
 * Dorf-Glück) und «Menü».
 */
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, drawHeart, minTouch, pixelPanel } from './pixel-ui.js';
import { playSfx } from '../audio/sfx.js';
import { music } from './scene-audio.js';

const TITLE = { win: 'Sieg!', loss: 'Niederlage', draw: 'Unentschieden' };
const COLOR = { win: UI.gold, loss: UI.red, draw: UI.text };

export class MatchEndScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    /** @type {any} */
    this.summary = null;
    this.again = () => {};
    this.menu = () => {};
    this.againButton = new PixelButton('Nochmal', () => this.again());
    this.menuButton = new PixelButton('Menü', () => this.menu(), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.at = 0;
  }

  /** @param {{summary: any, again: () => void, menu: () => void, againLabel?: string}} p */
  enter(p) {
    this.summary = p.summary;
    this.again = p.again;
    this.menu = p.menu;
    this.againButton.label = p.againLabel ?? 'Nochmal';
    this.at = performance.now();
    music(null);
    const o = p.summary?.outcome;
    playSfx(o === 'win' ? 'victory' : o === 'loss' ? 'defeat' : 'ready');
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (performance.now() - this.at < 600) return; // kein versehentliches Weitertippen
    if (this.againButton.handle(e)) return;
    this.menuButton.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const s = this.summary;
    const t = minTouch(view);
    const age = performance.now() - this.at;
    ctx.fillStyle = s.outcome === 'loss' ? '#160808' : THEME.background;
    ctx.fillRect(0, 0, width, height);
    const pop = Math.min(1, age / 350);
    const size = Math.round(20 + 20 * pop);
    pixelText(ctx, TITLE[/** @type {'win'} */ (s.outcome)], width / 2, 44, { size, align: 'center', color: COLOR[/** @type {'win'} */ (s.outcome)] });
    pixelText(ctx, s.versus ?? `gegen KI (${s.difficulty})`, width / 2, 78, { size: 8, align: 'center', color: UI.dim });
    // Leben beider Seiten
    const max = s.options.lives;
    for (let side = 0; side < 2; side++) {
      const cx = width / 2 + (side === 0 ? -1 : 1) * 110;
      pixelText(ctx, side === 0 ? 'Du' : s.opponent ?? 'KI', cx, 100, { size: 8, align: 'center' });
      for (let i = 0; i < max; i++) drawHeart(ctx, cx + (i - (max - 1) / 2) * 16, 116, 2, i < s.lives[side]);
    }
    const w = Math.min(width - 40, 360);
    const x = width / 2 - w / 2;
    const y = 134;
    const rows = [
      ['Antes gespielt', String(s.antes)],
      ['PvP-Sterne', `${s.pvpStars} : ${s.aiStars}`],
      ['Beste Truppe', s.bestTroop],
      ['Längster Angriff', `${s.longestSeconds} s`],
    ];
    pixelPanel(ctx, x, y, w, rows.length * 20 + 12);
    rows.forEach(([k, v], i) => {
      const ry = y + 16 + i * 20;
      pixelText(ctx, k, x + 12, ry, { size: 8, color: UI.dim });
      pixelText(ctx, v, x + w - 12, ry, { size: 8, align: 'right' });
    });
    const by = height - t / 2 - 16;
    this.menuButton.place(width / 2 - 90, by, 140, t);
    this.againButton.place(width / 2 + 90, by, 160, t);
    this.menuButton.render(ctx);
    this.againButton.render(ctx);
  }
}
