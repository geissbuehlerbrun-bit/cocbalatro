/**
 * Einzelne Effekt-Zeichnungen (Prompt 14): zuckender Blitz, Spawn-Portal
 * (Lichtkreis, dann fällt die Truppe hinein), Materialfarbe zerstörter
 * Gebäude. Alles in ganzen Pixeln, Welt-Koordinaten.
 */
import { CONFIG } from '../../config.js';
import { MAT } from '../palette.js';

/**
 * Pixel-Linie (Bresenham), w Pixel breit.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} [w]
 */
export function pixelLine(ctx, x0, y0, x1, y1, w = 1) {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  const o = Math.floor(w / 2);
  for (let guard = 0; guard < 2000; guard++) {
    ctx.fillRect(ax - o, ay - o, w, w);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; ax += sx; }
    if (e2 <= dx) { err += dx; ay += sy; }
  }
}

/**
 * Blitz als zuckende Linie: jedes Bild neue Knicke, aussen blau, innen weiss.
 * @param {CanvasRenderingContext2D} ctx @param {{x: number, y: number}} a @param {{x: number, y: number}} b
 * @param {number} k Alter 0..1
 */
export function drawBeam(ctx, a, b, k) {
  const n = 6;
  /** @type {Array<[number, number]>} */
  const pts = [[a.x, a.y]];
  const nx = -(b.y - a.y);
  const ny = b.x - a.x;
  const len = Math.hypot(nx, ny) || 1;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const off = (Math.random() * 2 - 1) * 6;
    pts.push([a.x + (b.x - a.x) * t + (nx / len) * off, a.y + (b.y - a.y) * t + (ny / len) * off]);
  }
  pts.push([b.x, b.y]);
  ctx.globalAlpha = 1 - k * 0.6;
  for (const [w, c] of /** @type {Array<[number, string]>} */ ([[3, 'rgba(120, 170, 255, 0.6)'], [1, '#ffffff']])) {
    ctx.fillStyle = c;
    for (let i = 0; i + 1 < pts.length; i++) pixelLine(ctx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w);
  }
  ctx.globalAlpha = 1;
}

/**
 * Spawn-Portal: Lichtkreis öffnet sich (k 0..1), danach (k 1..2) fällt die
 * Truppe hinein und der Kreis schliesst sich.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} k
 * @param {readonly string[]} team @param {number} ms
 */
export function drawPortal(ctx, x, y, k, team, ms) {
  const open = k <= 1 ? Math.min(1, k * 1.6) : Math.max(0, 2 - k);
  if (open <= 0) return;
  const rx = Math.round(3 + 7 * open);
  const ry = Math.max(1, Math.round(rx / 2));
  const cx = Math.round(x);
  const cy = Math.round(y);
  ctx.globalAlpha = 0.35 * open;
  ctx.fillStyle = team[0];
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.round(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
    ctx.fillRect(cx - w, cy + dy, 2 * w, 1);
  }
  ctx.globalAlpha = 0.9 * open;
  // leuchtender Ring aus Pixeln, die sich drehen
  const steps = 20;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2 + ms / 300;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : team[1];
    ctx.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1);
  }
  // Lichtsäule beim Öffnen
  if (k < 1) {
    ctx.globalAlpha = 0.25 * open;
    ctx.fillStyle = '#e8f4ff';
    ctx.fillRect(cx - Math.round(rx / 2), cy - 22, Math.round(rx), 22);
  }
  ctx.globalAlpha = 1;
}

/**
 * Materialfarbe (4 Töne) eines Gebäudes für die Trümmer.
 * @param {string} type @param {number} level
 * @returns {readonly string[]}
 */
export function materialOf(type, level) {
  const def = CONFIG.buildings[type];
  if (def?.kobold) return level % 2 ? MAT.fur : MAT.woodDark;
  if (type === 'mauer') return [MAT.wood, MAT.fieldstone, MAT.stone, MAT.basalt, MAT.stone][Math.min(4, level - 1)];
  if (level >= 5) return MAT.gold;
  if (level >= 4) return MAT.basalt;
  if (level >= 2) return MAT.stone;
  return MAT.wood;
}
