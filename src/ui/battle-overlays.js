/**
 * Einblendungen der Kampf-Szene: Countdown, «Wirklich aufgeben?» und
 * «Warte auf den Gegner …» (Netz-PvP, bis der Host ausgewertet hat) bzw.
 * «Warte auf Partner …» (Lockstep), dazu der Inhalt der Ergebnis-Karte.
 */
import { CONFIG } from '../config.js';
import { UI, minTouch, pixelPanel } from './pixel-ui.js';
import { pixelText } from './pixel-font.js';
import { pvpLoser } from '../core/match-results.js';

const UIC = CONFIG.battleUi;

/**
 * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} now
 * @param {string} [text]
 */
export function drawWaiting(ctx, view, now, text = 'Warte auf den Gegner') {
  const w = Math.min(view.width - 24, 280);
  const x = (view.width - w) / 2;
  const y = view.height / 2 - 30;
  pixelPanel(ctx, x, y, w, 50);
  pixelText(ctx, text, view.width / 2, y + 18, { size: 8, align: 'center' });
  pixelText(ctx, '.'.repeat(1 + Math.floor(now / 400) % 3), view.width / 2, y + 34, { size: 8, align: 'center', color: UI.gold });
}

/**
 * Band «Zuschauer» (Prompt 22: nach dem Wiederverbinden bzw. wenn man
 * selbst als getrennt gilt).
 * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view
 */
export function drawSpectator(ctx, view) {
  const w = Math.min(view.width - 24, 360);
  const y = view.height - 74;
  pixelPanel(ctx, (view.width - w) / 2, y, w, 22, UI.energyDark, UI.energy);
  pixelText(ctx, 'Zuschauer – ab dem nächsten Kampf spielst du wieder mit', view.width / 2, y + 11, { size: 6, align: 'center' });
}

/**
 * «3, 2, 1, Los!».
 * @param {any} s Kampf-Szene @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} now
 */
export function drawCountdown(s, ctx, view, now) {
  let text = 'Los!';
  let k = (now - s.phaseStart) / UIC.goMs;
  if (s.phase === 'countdown') {
    const ms = now - s.phaseStart;
    text = String(UIC.countdownSeconds - Math.floor(ms / 1000));
    k = (ms % 1000) / 1000;
  }
  const scale = 1 + 1.2 * (1 - Math.min(1, k * 3)) ** 2;
  ctx.save();
  ctx.globalAlpha = k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
  ctx.translate(Math.round(view.width / 2), Math.round(view.height / 2 - 10));
  ctx.scale(scale, scale);
  pixelText(ctx, text, 0, 0, { size: 40, align: 'center', color: text === 'Los!' ? UI.gold : UI.text });
  ctx.restore();
}

/**
 * «Wirklich aufgeben?».
 * @param {any} s Kampf-Szene @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view
 */
export function drawConfirm(s, ctx, view) {
  const t = minTouch(view);
  ctx.fillStyle = 'rgba(10, 6, 4, 0.55)';
  ctx.fillRect(0, 0, view.width, view.height);
  const w = Math.min(view.width - 24, 300);
  const h = 70 + t;
  const x = (view.width - w) / 2;
  const y = (view.height - h) / 2;
  pixelPanel(ctx, x, y, w, h);
  pixelText(ctx, 'Wirklich aufgeben?', x + w / 2, y + 20, { size: 10, align: 'center' });
  pixelText(ctx, 'Der Kampf endet sofort.', x + w / 2, y + 38, { size: 6, align: 'center', color: UI.dim });
  const bw = (w - 30) / 2;
  s.confirmYes.place(x + 10 + bw / 2, y + h - 10 - t / 2, bw, t);
  s.confirmNo.place(x + w - 10 - bw / 2, y + h - 10 - t / 2, bw, t);
  s.confirmYes.render(ctx);
  s.confirmNo.render(ctx);
}

/**
 * Inhalt der Ergebnis-Karte (Raid oder PvP; Netz: Auswertung des Hosts).
 * @param {any} sc Kampf-Szene
 * @returns {import('./battle-result-card.js').ResultInfo}
 */
export function resultInfoOf(sc) {
  const r = sc.battle.result;
  const mine = { stars: r.stars, percent: r.percent };
  if (!sc.setup.pvp) {
    const verdict = r.stars > 0 ? 'Raid geschafft!' : 'Raid vorbei';
    return { mode: 'kobold', title: sc.setup.title, mine, loot: r.loot, verdict };
  }
  const official = sc.setup.pvp.official;
  if (official) {
    const verdict = official.outcome === 'draw' ? 'Unentschieden' : official.outcome === 'loss' ? 'Verloren' : 'Gewonnen!';
    return { mode: 'pvp', title: `gegen ${sc.setup.title}`, mine: official.mine, opp: official.opp,
      livesBefore: official.livesBefore, livesAfter: official.livesAfter, verdict };
  }
  const opp = sc.setup.pvp.opponent.result;
  const loser = pvpLoser({ ...mine, ticksUsed: r.ticksUsed }, opp);
  const blood = sc.setup.ante >= CONFIG.match.bloodMoonFromAnte;
  const loss = blood ? CONFIG.match.lifeLoss.bloodMoon : CONFIG.match.lifeLoss.normal;
  const before = sc.setup.pvp.lives;
  /** @type {[number, number]} */
  const after = [0, 1].map((s) => Math.max(0, before[s] - (loser === null ? loss.draw : loser === s ? loss.loser : 0)));
  const verdict = loser === null ? 'Unentschieden' : loser === 0 ? 'Verloren' : 'Gewonnen!';
  return { mode: 'pvp', title: `gegen ${sc.setup.title}`, mine, opp: { stars: opp.stars, percent: opp.percent },
    livesBefore: before, livesAfter: after, verdict };
}
