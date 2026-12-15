/**
 * Einblendungen der Kampf-Szene: Countdown, «Wirklich aufgeben?» und
 * «Warte auf den Gegner …» (Netz-PvP, bis der Host ausgewertet hat).
 */
import { CONFIG } from '../config.js';
import { UI, minTouch, pixelPanel } from './pixel-ui.js';
import { pixelText } from './pixel-font.js';

const UIC = CONFIG.battleUi;

/**
 * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} now
 */
export function drawWaiting(ctx, view, now) {
  const w = Math.min(view.width - 24, 280);
  const x = (view.width - w) / 2;
  const y = view.height / 2 - 30;
  pixelPanel(ctx, x, y, w, 50);
  pixelText(ctx, 'Warte auf den Gegner', view.width / 2, y + 18, { size: 8, align: 'center' });
  pixelText(ctx, '.'.repeat(1 + Math.floor(now / 400) % 3), view.width / 2, y + 34, { size: 8, align: 'center', color: UI.gold });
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
