/**
 * Bilder der Anleitung «Wie spielt man?» (Prompt 24): eine Zeichenfunktion
 * pro Seite, alles per Code aus der Spiel-Pixel-Art (Truppen, Gebäude,
 * Symbole). Jede Funktion zeichnet in das Rechteck {x, y, w, h}.
 */
import { CONFIG } from '../../config.js';
import { pixelText } from '../pixel-font.js';
import { drawIcon } from '../pixel-icons.js';
import { UI, drawBitmap, drawHeart, drawResource } from '../pixel-ui.js';
import { TEXT } from '../texts.js';
import { counterRows } from './lookup-data.js';
import { PARCHMENT, inkText, parchment } from './menu-style.js';

const H = TEXT.howto;

/** Blutmond (Kreis aus Pixeln mit Kratern). */
const MOON = ['..oooo..', '.o####o.', 'o##x###o', 'o######o', 'o###xx#o', 'o#x###.o', '.o####o.', '..oooo..'];

/** @typedef {{x: number, y: number, w: number, h: number}} Box */
/** @typedef {{renderer: import('../../render/scene-renderer.js').SceneRenderer, now: number}} Art */

/** Pfeil nach rechts aus Pixeln. @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} len */
function arrow(ctx, x, y, len) {
  ctx.fillStyle = UI.gold;
  ctx.fillRect(Math.round(x), Math.round(y) - 1, Math.round(len - 4), 2);
  for (let i = 0; i < 4; i++) ctx.fillRect(Math.round(x + len - 4 + i), Math.round(y) - 3 + i, 1, 6 - 2 * i);
}

/** Seite 1: Ablauf einer Ante als Kette. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function anteFlow(ctx, b, art) {
  const steps = H.pages[0].steps ?? [];
  const n = steps.length;
  const cw = Math.min(84, (b.w - 20 - (n - 1) * 18) / n);
  const total = n * cw + (n - 1) * 18;
  const x0 = b.x + (b.w - total) / 2;
  const cy = b.y + b.h / 2 - 6;
  const active = Math.floor(art.now / 900) % n;
  steps.forEach((label, i) => {
    const x = x0 + i * (cw + 18);
    const raid = i % 2 === 0;
    const lift = i === active ? -4 : 0;
    parchment(ctx, x, cy - 34 + lift, cw, 68);
    if (i === n - 1) {
      drawIcon(ctx, 'sword', x + cw / 2 - 6, cy - 10 + lift, 3);
      drawIcon(ctx, 'sword', x + cw / 2 + 6, cy - 10 + lift, 3);
    } else {
      drawIcon(ctx, raid ? 'sword' : 'hammer', x + cw / 2, cy - 10 + lift, 3);
    }
    inkText(ctx, label, x + cw / 2, cy + 20 + lift, { size: 6, align: 'center', color: i === n - 1 ? PARCHMENT.red : PARCHMENT.ink });
    if (i < n - 1) arrow(ctx, x + cw + 3, cy, 13);
  });
}

/** Seite 2: Gold und Energie und wofür. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function resources(ctx, b, art) {
  const p = /** @type {any} */ (H.pages[1]);
  const r = art.renderer;
  const half = b.w / 2;
  for (const side of [0, 1]) {
    const cx = b.x + half * side + half / 2;
    const gold = side === 0;
    const bob = Math.round(Math.sin(art.now / 400 + side) * 2);
    drawResource(ctx, gold ? 'gold' : 'energy', cx - 50, b.y + 40 + bob, 6);
    pixelText(ctx, gold ? p.gold : p.energy, cx - 50, b.y + 76, { size: 8, align: 'center', color: gold ? UI.gold : UI.energy });
    arrow(ctx, cx - 26, b.y + 40, 20);
    const uses = gold ? p.goldUses : p.energyUses;
    uses.forEach((/** @type {string} */ u, i) => {
      const ux = cx + 16 + i * 46;
      if (gold) r.buildingIcon(ctx, i === 0 ? 'kanone' : 'rathaus', i === 0 ? 2 : 3, ux, b.y + 56, i === 0 ? 0.8 : 0.6);
      else if (i === 0) r.troops.icon(ctx, 'krieger', 2, 'blau', ux, b.y + 60, 1.4);
      else drawIcon(ctx, 'flask', ux, b.y + 42, 3);
      pixelText(ctx, u, ux, b.y + 76, { size: 6, align: 'center' });
    });
  }
}

/** Seite 3: Tabelle Truppe → Ziel → gefährlich. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function counters(ctx, b, art) {
  const rows = counterRows();
  const rh = Math.min(22, (b.h - 18) / rows.length);
  const head = H.pages[2].head ?? [];
  const x = b.x + 4;
  const w = b.w - 8;
  const col = [x + 30, x + w * 0.36, x + w * 0.6];
  parchment(ctx, x, b.y + 2, w, rh * rows.length + 16);
  inkText(ctx, head[0], col[0], b.y + 9, { size: 6, color: PARCHMENT.inkDim });
  inkText(ctx, head[1], col[1], b.y + 9, { size: 6, color: PARCHMENT.inkDim });
  inkText(ctx, head[2], col[2], b.y + 9, { size: 6, color: PARCHMENT.red });
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, b.y + 2, w, rh * rows.length + 16);
  ctx.clip();
  rows.forEach((row, i) => {
    const y = b.y + 16 + i * rh + rh / 2;
    if (i % 2 === 1) { ctx.fillStyle = 'rgba(160, 120, 60, 0.15)'; ctx.fillRect(x + 2, Math.round(y - rh / 2), w - 4, Math.round(rh)); }
    const big = (CONFIG.troops[row.id]?.slots ?? 1) >= 5;
    art.renderer.troops.icon(ctx, row.id, 1, 'blau', x + 14, y + rh / 2 - 2, Math.min(big ? 0.5 : 0.8, rh / 30));
    inkText(ctx, row.name, col[0], y, { size: 6 });
    inkText(ctx, row.target, col[1], y, { size: 6, color: row.air ? '#2a4a8a' : PARCHMENT.ink });
    inkText(ctx, row.counter, col[2], y, { size: 6, color: PARCHMENT.red });
  });
  ctx.restore();
}

/** Seite 4: Verteidigungen, Mauer, Falle. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function defenses(ctx, b, art) {
  const list = ['kanone', 'bogenturm', 'moerser', 'luftabwehr', 'blitzturm', 'mauer', 'bombe'];
  const step = b.w / list.length;
  list.forEach((type, i) => {
    const cx = b.x + step * (i + 0.5);
    const lvl = 1 + ((Math.floor(art.now / 1500) + i) % 3);
    const s = Math.min(0.9, step / 90);
    art.renderer.buildingIcon(ctx, type, lvl, cx, b.y + b.h * 0.62, CONFIG.buildings[type].size === 1 ? s * 1.6 : s);
    pixelText(ctx, CONFIG.buildings[type].name, cx, b.y + b.h * 0.62 + 26, { size: 6, align: 'center' });
  });
}

/** Seite 5: zwei Dörfer, Herzen, Blutmond. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function pvp(ctx, b, art) {
  const cy = b.y + b.h * 0.55;
  art.renderer.buildingIcon(ctx, 'rathaus', 3, b.x + b.w * 0.2, cy + 10, 0.7, 'blau');
  art.renderer.buildingIcon(ctx, 'rathaus', 3, b.x + b.w * 0.55, cy + 10, 0.7, 'rot');
  const swing = Math.round(Math.sin(art.now / 250) * 3);
  drawIcon(ctx, 'sword', b.x + b.w * 0.375 - 6 + swing, cy - 20, 3);
  drawIcon(ctx, 'sword', b.x + b.w * 0.375 + 6 - swing, cy - 20, 3);
  const lives = CONFIG.match.lives.default;
  const lost = Math.floor(art.now / 1200) % (lives + 1);
  for (let i = 0; i < lives; i++) drawHeart(ctx, b.x + b.w * 0.375 + (i - (lives - 1) / 2) * 20, cy + 30, 2, i >= lost);
  const glow = 0.5 + 0.5 * Math.sin(art.now / 500);
  ctx.fillStyle = `rgba(232, 69, 60, ${(0.15 + 0.2 * glow).toFixed(3)})`;
  ctx.fillRect(Math.round(b.x + b.w * 0.82 - 30), Math.round(b.y + 14), 60, 60);
  drawBitmap(ctx, MOON, b.x + b.w * 0.82 - 24, b.y + 20, 6, { o: '#5a0f0a', '#': UI.red, x: '#a8231c' });
  pixelText(ctx, `Ante ${CONFIG.match.bloodMoonFromAnte}+`, b.x + b.w * 0.82, b.y + 84, { size: 8, align: 'center', color: UI.red });
}

/** Seite 6: zwei gegen zwei, gemeinsames Dorf, Ping. @param {CanvasRenderingContext2D} ctx @param {Box} b @param {Art} art */
function team(ctx, b, art) {
  const cy = b.y + b.h * 0.6;
  const r = art.renderer;
  r.buildingIcon(ctx, 'rathaus', 2, b.x + b.w * 0.25, cy, 0.6, 'blau');
  r.buildingIcon(ctx, 'rathaus', 2, b.x + b.w * 0.75, cy, 0.6, 'rot');
  const walk = Math.round(Math.sin(art.now / 300) * 4);
  r.troops.icon(ctx, 'krieger', 2, 'blau', b.x + b.w * 0.15, cy + 30, 1.3);
  r.troops.icon(ctx, 'magier', 2, 'blau', b.x + b.w * 0.33, cy + 30 + walk, 1.3);
  r.troops.icon(ctx, 'krieger', 2, 'rot', b.x + b.w * 0.67, cy + 30, 1.3);
  r.troops.icon(ctx, 'bogenschuetze', 2, 'rot', b.x + b.w * 0.85, cy + 30 - walk, 1.3);
  // Ping «Hier angreifen»
  const k = (art.now % 1500) / 1500;
  ctx.strokeStyle = `rgba(255, 210, 63, ${(1 - k).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(b.x + b.w * 0.5, b.y + 30, 6 + k * 16, 3 + k * 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  drawIcon(ctx, 'sword', b.x + b.w * 0.5, b.y + 22, 2);
}

/** Zeichenfunktionen der 6 Seiten in Reihenfolge. */
export const PAGE_ART = [anteFlow, resources, counters, defenses, pvp, team];
