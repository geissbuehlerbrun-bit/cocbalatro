/**
 * Match-Ende (Prompt 24): Sieg/Niederlage gross, Konfetti bei Sieg, Leben
 * beider Seiten und eine Statistik-Karte auf Pergament: Antes, PvP-Sterne,
 * Prozent pro PvP als kleine Balken, meistgenutzte Truppe, höchste
 * Rathaus-Stufe, längster Angriff. Knöpfe «Revanche» (Einzelspieler: neues
 * Match mit denselben Optionen; Netz: neuer Raum mit denselben Spielern,
 * siehe lobby-rematch.js) und «Menü».
 */
import { pixelFont, pixelText } from '../pixel-font.js';
import { UI, drawHeart, minTouch } from '../pixel-ui.js';
import { playSfx } from '../../audio/sfx.js';
import { music } from '../scene-audio.js';
import { SETTINGS } from '../settings.js';
import { TEXT } from '../texts.js';
import { Confetti } from './confetti.js';
import { BTN, MenuButton, PARCHMENT, drawMenuBackground, inkText, parchment, woodPanel } from './menu-style.js';

const T = TEXT.end;
const COLOR = { win: UI.gold, loss: UI.red, draw: UI.text };
const BAR = { win: PARCHMENT.green, loss: PARCHMENT.red, draw: PARCHMENT.inkDim };

export class MatchEndScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    /** @type {any} */
    this.summary = null;
    this.again = () => {};
    this.menu = () => {};
    this.againButton = new MenuButton(T.rematch, () => this.again(), BTN.green);
    this.menuButton = new MenuButton(T.menu, () => this.menu());
    this.confetti = new Confetti();
    this.at = 0;
  }

  /** @param {{summary: any, again: () => void, menu: () => void, againLabel?: string}} p */
  enter(p) {
    this.summary = p.summary;
    this.again = p.again;
    this.menu = p.menu;
    this.againButton.label = p.againLabel ?? T.rematch;
    for (const b of [this.againButton, this.menuButton]) b.pressedBy = null;
    this.at = performance.now();
    music(null);
    const o = p.summary?.outcome;
    playSfx(o === 'win' ? 'victory' : o === 'loss' ? 'defeat' : 'ready');
    if (o === 'win') this.confetti.burst(this.scenes.view.width, SETTINGS.particles);
    else this.confetti.bits = [];
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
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
    const now = performance.now();
    drawMenuBackground(ctx, view);
    if (s.outcome === 'loss') {
      ctx.fillStyle = 'rgba(60,0,0,0.35)';
      ctx.fillRect(0, 0, width, height);
    }
    const pop = Math.min(1, (now - this.at) / 350);
    const outcome = /** @type {'win' | 'loss' | 'draw'} */ (s.outcome);
    pixelText(ctx, T.titles[outcome], width / 2, 30, { size: Math.round(16 + 16 * pop), align: 'center', color: COLOR[outcome] });
    pixelText(ctx, s.versus ?? T.vsAi(s.difficulty), width / 2, 56, { size: 8, align: 'center', color: UI.dim });
    this.drawLives(ctx, width / 2, 76, s);
    const t = minTouch(view);
    const cardW = Math.min(width - 24, 460);
    const cardY = 96;
    const cardH = Math.max(120, height - cardY - t - 22);
    this.drawCard(ctx, width / 2 - cardW / 2, cardY, cardW, cardH, s);
    const by = height - t / 2 - 8;
    this.menuButton.place(width / 2 - 80, by, 140, t);
    this.againButton.place(width / 2 + 80, by, 150, t);
    this.menuButton.render(ctx);
    this.againButton.render(ctx);
    if (this.confetti.active) this.confetti.render(ctx, height, now);
  }

  /** Herzen beider Seiten. @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} y @param {any} s */
  drawLives(ctx, cx, y, s) {
    const max = s.options?.lives ?? Math.max(...s.lives);
    for (let side = 0; side < 2; side++) {
      const x = cx + (side === 0 ? -1 : 1) * 110;
      const name = side === 0 ? TEXT.common.you : s.opponent ?? TEXT.common.ai;
      const edge = max * 7 + 8;
      pixelText(ctx, name, side === 0 ? x - edge : x + edge, y, { size: 8, align: side === 0 ? 'right' : 'left' });
      for (let i = 0; i < max; i++) drawHeart(ctx, x + (i - (max - 1) / 2) * 14, y, 2, i < s.lives[side]);
    }
  }

  /**
   * Statistik-Karte: links Zahlen, rechts PvP-Balken.
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} w @param {number} h @param {any} s
   */
  drawCard(ctx, x, y, w, h, s) {
    woodPanel(ctx, x, y, w, h, { title: T.stats });
    const px = x + 9;
    const py = y + 11;
    const pw = w - 18;
    const ph = h - 20;
    parchment(ctx, px, py, pw, ph);
    const rows = [
      [T.antes, String(s.antes)],
      [T.stars, `${s.pvpStars} : ${s.aiStars}`],
      [T.bestTroop, s.bestTroop],
      [T.townHall, String(s.townHall ?? 1)],
      [T.longest, T.seconds(s.longestSeconds)],
    ];
    const split = Math.round(pw * 0.6); // links Zahlen, rechts PvP-Balken
    const colW = split - 16;
    const step = Math.min(18, (ph - 12) / rows.length);
    rows.forEach(([k, v], i) => {
      const ry = py + 12 + i * step;
      inkText(ctx, k, px + 8, ry, { color: PARCHMENT.inkDim });
      ctx.font = pixelFont(8);
      const tight = ctx.measureText(k).width + ctx.measureText(v).width + 10 > colW;
      inkText(ctx, v, px + 8 + colW, ry, { align: 'right', size: tight ? 6 : 8 });
    });
    ctx.fillStyle = PARCHMENT.shade; // Trennstrich
    ctx.fillRect(px + split, py + 6, 1, ph - 12);
    this.drawPvpBars(ctx, px + split + 8, py + 6, pw - split - 16, ph - 12, s.pvp ?? []);
  }

  /**
   * Prozent pro PvP als kleine Balken (Farbe = Ausgang der Ante).
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} w @param {number} h
   * @param {Array<{ante: number, stars: number, percent: number, outcome: 'win' | 'loss' | 'draw'}>} list
   */
  drawPvpBars(ctx, x, y, w, h, list) {
    inkText(ctx, T.perPvp, x + w / 2, y + 6, { align: 'center' });
    if (list.length === 0) {
      inkText(ctx, T.noPvp, x + w / 2, y + h / 2, { align: 'center', color: PARCHMENT.inkDim });
      return;
    }
    const top = y + 18;
    const step = Math.min(16, (h - 22) / list.length);
    const barX = x + 28;
    const barW = w - 28 - 32;
    list.forEach((p, i) => {
      const ry = Math.round(top + i * step);
      const bh = Math.max(3, Math.round(step) - 6);
      inkText(ctx, `A${p.ante}`, x + 2, ry + bh / 2, { color: PARCHMENT.inkDim });
      ctx.fillStyle = PARCHMENT.shade;
      ctx.fillRect(Math.round(barX), ry, Math.round(barW), bh);
      ctx.fillStyle = BAR[p.outcome] ?? PARCHMENT.inkDim;
      ctx.fillRect(Math.round(barX), ry, Math.round(barW * Math.min(100, p.percent) / 100), bh);
      inkText(ctx, `${p.percent}%`, x + w, ry + bh / 2, { align: 'right' });
    });
  }
}
