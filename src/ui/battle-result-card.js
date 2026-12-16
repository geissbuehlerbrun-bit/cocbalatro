/**
 * Ergebnis-Karte am Kampfende.
 *   Kobold: Sterne fliegen einzeln ein, Prozent und Beute zählen hoch, «Weiter».
 *   PvP:    du vs. Gegner nebeneinander, wer ein Leben verliert, dessen Herz
 *           zerbricht; «Replay ansehen», «Gegner ansehen», «Weiter».
 * Nur Anzeige; die Szene liefert die fertigen Zahlen.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, drawBrokenHeart, drawHeart, drawResource, drawStar, minTouch, pixelPanel } from './pixel-ui.js';

const UIC = CONFIG.battleUi;
export const STARS_AT = 350;

/**
 * @typedef {object} CardScore
 * @property {number} stars
 * @property {number} percent
 */

/**
 * @typedef {object} ResultInfo
 * @property {'kobold' | 'pvp'} mode
 * @property {string} title
 * @property {CardScore} mine
 * @property {{gold: number, energy: number}} [loot]
 * @property {CardScore} [opp]
 * @property {[number, number]} [livesBefore]
 * @property {[number, number]} [livesAfter]
 * @property {string} [verdict]   «Gewonnen», «Verloren», «Unentschieden»
 */

/** @param {number} t @param {number} start @param {number} dur */
function progress(t, start, dur) {
  return Math.min(1, Math.max(0, (t - start) / dur));
}

export class ResultCard {
  /**
   * @param {{onNext: () => void, onReplay: () => void, onOppReplay: () => void}} actions
   */
  constructor(actions) {
    this.next = new PixelButton('Weiter', actions.onNext);
    this.replay = new PixelButton('Replay ansehen', actions.onReplay, { fill: '#3b5d9d', light: '#8fb0ef' });
    this.oppReplay = new PixelButton('Gegner ansehen', actions.onOppReplay, { fill: '#6a4a9d', light: '#b79bef' });
    /** @type {ResultInfo | null} */
    this.info = null;
    this.shownAt = 0;
  }

  /** @param {ResultInfo} info @param {number} now */
  show(info, now) {
    this.info = info;
    this.shownAt = now;
    for (const b of this.buttons()) b.pressedBy = null;
    this.oppReplay.visible = info.mode === 'pvp';
  }

  hide() {
    this.info = null;
  }

  buttons() {
    return [this.next, this.replay, this.oppReplay];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  handle(e) {
    if (!this.info) return false;
    for (const b of this.buttons()) if (b.handle(e)) return true;
    return true; // Karte ist modal
  }

  /** Ende aller Animationen in ms nach dem Einblenden. */
  get duration() {
    return STARS_AT + 3 * UIC.starIntervalMs + UIC.countUpMs + UIC.heartBreakMs;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   * @param {number} now ms
   */
  render(ctx, view, now) {
    const info = this.info;
    if (!info) return;
    const t = now - this.shownAt;
    const pvp = info.mode === 'pvp';
    ctx.fillStyle = `rgba(10, 6, 4, ${0.55 * progress(t, 0, 250)})`;
    ctx.fillRect(0, 0, view.width, view.height);
    const touch = minTouch(view);
    const w = Math.min(view.width - 24, pvp ? 440 : 300);
    const h = Math.min(view.height - 16, (pvp ? 196 : 176) + touch);
    const slide = (1 - progress(t, 0, 250)) ** 2 * 60;
    const x = Math.round((view.width - w) / 2);
    const y = Math.round((view.height - h) / 2 + slide);
    pixelPanel(ctx, x, y, w, h);
    pixelText(ctx, info.verdict ?? 'Kampf vorbei', x + w / 2, y + 16, { size: 12, align: 'center', color: UI.gold });
    pixelText(ctx, info.title, x + w / 2, y + 34, { size: 8, align: 'center', color: UI.dim });
    if (pvp) {
      this.drawScore(ctx, x + w * 0.27, y + 70, 'Du', info.mine, t);
      pixelText(ctx, 'vs', x + w / 2, y + 78, { size: 10, align: 'center', color: UI.dim });
      this.drawScore(ctx, x + w * 0.73, y + 70, 'Gegner', /** @type {CardScore} */ (info.opp), t);
      this.drawLives(ctx, x + w / 2, y + 140, info, t, w);
    } else {
      this.drawScore(ctx, x + w / 2, y + 62, '', info.mine, t);
      if (info.loot) this.drawLoot(ctx, x + w / 2, y + 126, info.loot, t);
    }
    const by = y + h - touch / 2 - 8;
    const bw = Math.max(touch, pvp ? Math.floor((w - 40) / 3) : Math.floor((w - 30) / 2));
    const list = this.buttons().filter((b) => b.visible);
    list.forEach((b, i) => {
      b.place(x + w / 2 + (i - (list.length - 1) / 2) * (bw + 8), by, bw, touch);
      b.render(ctx);
    });
  }

  /**
   * Sterne (einzeln einfliegend) und hochzählende Prozent.
   * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} y
   * @param {string} label @param {CardScore} s @param {number} t
   */
  drawScore(ctx, cx, y, label, s, t) {
    if (label) pixelText(ctx, label, cx, y - 14, { size: 8, align: 'center' });
    for (let i = 0; i < 3; i++) {
      const sx = cx + (i - 1) * 30;
      const sy = y + 14 + (i === 1 ? -4 : 0);
      drawStar(ctx, sx, sy, 2.5, false);
      if (i >= s.stars) continue;
      const k = progress(t, STARS_AT + i * UIC.starIntervalMs, UIC.starIntervalMs * 0.8);
      if (k <= 0) continue;
      const e = 1 - (1 - k) ** 3;
      ctx.save();
      ctx.translate(sx + (1 - e) * (i - 1) * 60, sy - (1 - e) * 80);
      const sc = 1 + (1 - e) * 1.6;
      ctx.scale(sc, sc);
      ctx.rotate((1 - e) * 2.5);
      drawStar(ctx, 0, 0, 2.5, true);
      ctx.restore();
    }
    const p = progress(t, STARS_AT, UIC.countUpMs);
    pixelText(ctx, `${Math.floor(s.percent * p)} %`, cx, y + 44, { size: 12, align: 'center' });
  }

  /**
   * Beute zählt nach den Sternen hoch.
   * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} y
   * @param {{gold: number, energy: number}} loot @param {number} t
   */
  drawLoot(ctx, cx, y, loot, t) {
    const p = progress(t, STARS_AT + 3 * UIC.starIntervalMs, UIC.countUpMs);
    const e = 1 - (1 - p) ** 2;
    drawResource(ctx, 'gold', cx - 70, y, 3);
    pixelText(ctx, `+${Math.floor(loot.gold * e)}`, cx - 56, y + 1, { size: 10, color: UI.gold });
    drawResource(ctx, 'energy', cx + 14, y, 3);
    pixelText(ctx, `+${Math.floor(loot.energy * e)}`, cx + 26, y + 1, { size: 10, color: UI.energy });
  }

  /**
   * Leben beider Seiten; verlorene Herzen zerbrechen nacheinander.
   * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} y
   * @param {ResultInfo} info @param {number} t @param {number} w
   */
  drawLives(ctx, cx, y, info, t, w) {
    const before = info.livesBefore ?? [0, 0];
    const after = info.livesAfter ?? before;
    const start = STARS_AT + 3 * UIC.starIntervalMs + UIC.countUpMs * 0.5;
    [0, 1].forEach((side) => {
      const x0 = cx + (side === 0 ? -w * 0.23 : w * 0.23);
      const n = Math.max(before[side], 1);
      for (let i = 0; i < n; i++) {
        const hx = x0 + (i - (n - 1) / 2) * 20;
        const lost = i >= after[side] && i < before[side];
        if (i >= before[side]) drawHeart(ctx, hx, y, 2, false);
        else if (lost) drawBrokenHeart(ctx, hx, y, 2, progress(t, start + (before[side] - 1 - i) * 200, UIC.heartBreakMs));
        else drawHeart(ctx, hx, y, 2, true);
      }
      const lostCount = before[side] - after[side];
      if (lostCount > 0 && t > start) {
        pixelText(ctx, `-${lostCount} Leben`, x0, y + 20, { size: 8, align: 'center', color: UI.red });
      }
    });
  }
}
