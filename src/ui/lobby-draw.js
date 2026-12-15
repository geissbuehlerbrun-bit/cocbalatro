/**
 * Zeichnen der Lobby-Menüs (Prompt 19/20): Hauptmenü und «Raum erstellen».
 * Die Knöpfe gehören der Lobby-Szene; hier werden sie nur platziert.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { UI, drawHeart, pixelPanel } from './pixel-ui.js';

const LIVES = CONFIG.match.lives;
const GREY = { fill: '#4a4038', light: '#6a6058' };
const ON = { fill: UI.green, light: '#8fe39a' };

/**
 * Menü: Raum erstellen, Beitreten, Name ändern, Zurück.
 * @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {number} t
 */
export function drawMenu(s, ctx, t) {
  const { width, height } = s.scenes.view;
  pixelText(ctx, 'Mehrspieler', width / 2, 26, { size: 16, align: 'center', color: UI.gold });
  pixelText(ctx, `Hallo ${s.name}!`, width / 2, 48, { size: 8, align: 'center', color: UI.dim });
  const top = height * 0.3;
  [s.b.create, s.b.join, s.b.rename, s.b.back].forEach((b, i) => b.place(width / 2, top + i * (t + 8) + t / 2, 200, t));
}

/**
 * Optionen beim Erstellen: Modus, Leben, Tutorial.
 * @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {number} t
 */
export function drawCreate(s, ctx, t) {
  const { width, height } = s.scenes.view;
  const b = s.b;
  const o = s.options;
  pixelText(ctx, 'Raum erstellen', width / 2, 22, { size: 12, align: 'center', color: UI.gold });
  const w = Math.min(width - 40, 420);
  const x = width / 2 - w / 2;
  const rowH = t + 14;
  const top = 40;
  pixelPanel(ctx, x, top, w, rowH * 3 + 12);
  const right = x + 110;
  const cw = (x + w - 12 - right) / 2;
  const cy = (/** @type {number} */ row) => top + 6 + rowH * (row + 0.5);
  const label = (/** @type {string} */ s, /** @type {number} */ row) => pixelText(ctx, s, x + 12, cy(row), { size: 8, color: UI.dim });
  label('Modus', 0);
  [b.m1, b.m2].forEach((k, i) => { Object.assign(k, (i === 0 ? '1v1' : '2v2') === o.mode ? ON : GREY); k.place(right + cw * (i + 0.5), cy(0), cw - 6, t); });
  label('Leben', 1);
  b.minus.place(right + t / 2, cy(1), t, t);
  b.plus.place(x + w - 12 - t / 2, cy(1), t, t);
  const span = x + w - 12 - t - (right + t);
  for (let i = 0; i < LIVES.max; i++) drawHeart(ctx, right + t + span * ((i + 0.5) / LIVES.max), cy(1), 3, i < o.lives);
  label('Tutorial', 2);
  [b.tn, b.tk].forEach((k, i) => { Object.assign(k, (i === 0 ? 'normal' : 'kurz') === o.tutorial ? ON : GREY); k.place(right + cw * (i + 0.5), cy(2), cw - 6, t); });
  const by = height - t / 2 - 10;
  b.back.place(width / 2 - 100, by, 140, t);
  b.open.place(width / 2 + 90, by, 180, t);
}
