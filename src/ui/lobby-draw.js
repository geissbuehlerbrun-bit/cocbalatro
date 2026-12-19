/**
 * Zeichnen der Lobby (Prompt 19–22): Menüs, Eingabe, Fehler und Raum.
 * Die Knöpfe gehören der Lobby-Szene; hier werden sie nur platziert.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { UI, drawHeart, pixelPanel } from './pixel-ui.js';
import { renderRoom } from './lobby-room.js';
import { canStart } from '../net/room.js';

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

/** @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {string} text */
export function drawMessage(s, ctx, text) {
  const { width, height } = s.scenes.view;
  const dots = '.'.repeat(1 + Math.floor(performance.now() / 400) % 3);
  pixelText(ctx, text.replace(/ …$/, ''), width / 2, height / 2, { size: 8, align: 'center' });
  pixelText(ctx, dots, width / 2, height / 2 + 16, { size: 8, align: 'center', color: UI.gold });
}

/** @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {number} t */
export function drawError(s, ctx, t) {
  const { width, height } = s.scenes.view;
  pixelText(ctx, s.error, width / 2, height / 2 - 30, { size: 6, align: 'center', color: UI.red });
  s.b.retry.place(width / 2 - 80, height / 2 + 10, 140, t);
  s.b.back.place(width / 2 + 80, height / 2 + 10, 140, t);
}

/**
 * Eingabe mit Kacheln.
 * @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {number} t @param {string} title
 * @param {import('./lobby-keypad.js').TileKeypad} pad @param {string} shown
 */
export function drawKeys(s, ctx, t, title, pad, shown) {
  const { width, height } = s.scenes.view;
  pixelText(ctx, title, width / 2, 18, { size: 8, align: 'center', color: UI.gold });
  const fw = Math.min(width - 40, 300);
  pixelPanel(ctx, width / 2 - fw / 2, 30, fw, 30);
  pixelText(ctx, shown, width / 2, 46, { size: 12, align: 'center' });
  const bottom = s.buttons.length ? t + 16 : 8;
  pad.layout(12, 68, width - 24, height - 68 - bottom, t);
  pad.render(ctx);
  s.b.back.place(70, height - t / 2 - 6, 120, t);
}

/** @param {any} s Lobby @param {CanvasRenderingContext2D} ctx @param {number} t */
export function drawRoom(s, ctx, t) {
  const { width, height } = s.scenes.view;
  const db = /** @type {import('../net/db.js').NetDb} */ (s.db);
  const b = s.b;
  const room = s.room;
  const by = height - t / 2 - 8;
  if (!room) { drawMessage(s, ctx, 'Lade Raum …'); b.leave.place(width / 2, by, 160, t); return; }
  const w = Math.min(width - 24, 460);
  s.hits = renderRoom(ctx, { x: width / 2 - w / 2, y: 8, w, h: height - t - 24 }, room, db.uid, (uid) => s.fakes.has(uid), t);
  if (room.meta.state === 'playing') {
    s.hits = null;
    pixelPanel(ctx, width / 2 - 150, by - t - 34, 300, 28, UI.greenDark, UI.green);
    pixelText(ctx, 'Match läuft …', width / 2, by - t - 20, { size: 6, align: 'center' });
    b.leave.place(width / 2, by, 160, t);
    return;
  }
  const host = room.meta.hostId === db.uid;
  const ready = canStart(room);
  b.start.visible = host && ready;
  b.share.place(width / 2 - 170, by, 150, t);
  b.start.place(width / 2, by, 150, t);
  b.leave.place(width / 2 + 170, by, 150, t);
  if (!b.start.visible) {
    const wait = host ? 'Warte auf alle Spieler …' : 'Warte auf den Host …';
    pixelText(ctx, wait, width / 2, by, { size: 6, align: 'center', color: UI.dim });
  }
}
