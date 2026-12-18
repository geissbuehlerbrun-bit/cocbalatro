/**
 * HD-Boden (Grafikqualität Mittel/Hoch): ruhige Wiese mit weichen Flecken,
 * feinen Halmen und geglätteter Schraffur der roten Zone.
 */
import { FIELD_SIZE } from '../core/grid.js';
import { diamondPath, fieldToIso } from './iso.js';
import { makeCanvas } from './sprites.js';
import { PAL, hash, inField, inVillage } from './ground-common.js';

/**
 * HD-Kachel: ruhige Grundfarbe ohne Schachbrett, feine Grashalme als
 * dünne Striche, Erde und Steine weich gezeichnet.
 * @param {CanvasRenderingContext2D} ctx @param {number} fx @param {number} fy @param {number} seed
 */
export function tileHd(ctx, fx, fy, seed) {
  const h = hash(fx, fy, seed);
  const field = inField(fx, fy);
  const color = !field ? PAL.forest[0] : inVillage(fx, fy) ? PAL.grass[1] : PAL.rim[1];
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  diamondPath(ctx, fx, fy);
  ctx.fill();
  ctx.stroke();
  const c = fieldToIso(fx + 0.5, fy + 0.5);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.45;
  const blades = 4 + ((h >>> 4) & 3);
  for (let i = 0; i < blades; i++) {
    const r = hash(fx * 7 + i, fy * 13 - i, seed);
    const px = c.x + ((r & 31) - 15.5) * 0.7;
    const py = c.y + (((r >>> 5) & 15) - 7.5) * 0.6;
    const lean = (((r >>> 9) & 7) - 3.5) * 0.35;
    ctx.strokeStyle = (r >>> 12) & 1 ? 'rgba(170, 210, 100, 0.55)' : 'rgba(60, 95, 35, 0.45)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + lean, py - 1.6 - ((r >>> 13) & 1));
    ctx.stroke();
  }
  if (!field) return;
  const roll = (h >>> 8) % 100;
  if (roll < 6) {
    const g = ctx.createRadialGradient(c.x, c.y, 0.5, c.x, c.y, 7);
    g.addColorStop(0, 'rgba(139, 106, 62, 0.85)');
    g.addColorStop(1, 'rgba(139, 106, 62, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (roll < 10) {
    const sx = c.x + ((h >>> 16) & 7) - 4;
    const sy = c.y + ((h >>> 20) & 3) - 2;
    ctx.fillStyle = 'rgba(40, 35, 20, 0.3)';
    ctx.beginPath();
    ctx.ellipse(sx + 0.6, sy + 0.9, 2.4, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(sx, sy - 1.5, sx, sy + 1);
    g.addColorStop(0, PAL.rockLight);
    g.addColorStop(1, PAL.stoneDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Weiche helle und dunkle Flecken über dem Gras (nur HD): wirkt wie
 * natürliche Wiese statt Kachelmuster.
 * @param {CanvasRenderingContext2D} ctx @param {number} seed
 */
export function softPatches(ctx, seed) {
  ctx.save();
  ctx.beginPath();
  diamondPath(ctx, 0, 0, FIELD_SIZE);
  ctx.clip();
  for (let i = 0; i < 70; i++) {
    const r = hash(i * 31, i * 17 + 5, seed);
    const p = fieldToIso((r & 255) / 255 * FIELD_SIZE, ((r >>> 8) & 255) / 255 * FIELD_SIZE);
    const rad = 22 + ((r >>> 16) & 31);
    const light = (r >>> 21) & 1;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
    g.addColorStop(0, light ? 'rgba(190, 225, 110, 0.16)' : 'rgba(40, 70, 20, 0.14)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rad, rad / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Feine, geglättete Schraffur in 4-facher Auflösung.
 * @param {CanvasRenderingContext2D} ctx
 * @returns {CanvasPattern | null}
 */
export function hatchPatternHd(ctx) {
  const k = 4;
  const { canvas, ctx: p } = makeCanvas(12 * k, 12 * k);
  p.fillStyle = 'rgba(210, 45, 30, 0.28)';
  p.fillRect(0, 0, 12 * k, 12 * k);
  p.strokeStyle = 'rgba(240, 80, 60, 0.75)';
  p.lineWidth = 1.3 * k;
  for (const o of [-12, 0, 12]) {
    p.beginPath();
    p.moveTo((o - 1) * k, 13 * k);
    p.lineTo((o + 13) * k, -1 * k);
    p.stroke();
  }
  const pat = ctx.createPattern(/** @type {any} */ (canvas), 'repeat');
  pat?.setTransform?.(new DOMMatrix().scale(1 / k));
  return pat;
}

/**
 * Runder Fels mit Licht von oben links (statt Pixel-Block).
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r
 */
export function rockHd(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(20, 18, 8, 0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y + 1, r + 2, r / 2 + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.4, y - r, r * 0.2, x, y - r * 0.4, r * 1.3);
  g.addColorStop(0, PAL.rockLight);
  g.addColorStop(1, PAL.stoneDark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.quadraticCurveTo(x - r * 1.05, y - r * 1.1, x - r * 0.1, y - r * 1.15);
  ctx.quadraticCurveTo(x + r * 1.1, y - r * 1.0, x + r, y);
  ctx.closePath();
  ctx.fill();
}

/**
 * Baum mit runden, schattierten Kronen-Stufen.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y
 * @param {number} height @param {string} leaf
 */
export function treeHd(ctx, x, y, height, leaf) {
  ctx.fillStyle = 'rgba(20, 18, 8, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y, 8, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAL.trunk;
  ctx.fillRect(x - 1, y - 6, 2.5, 6);
  for (let i = 0; i < 3; i++) {
    const w = 9 - i * 2.5;
    const base = y - 6 - i * (height / 3);
    const top = base - height / 3 - 2;
    const g = ctx.createLinearGradient(x - w, top, x + w, base);
    g.addColorStop(0, PAL.leafLight);
    g.addColorStop(0.55, leaf);
    g.addColorStop(1, '#1f3d1d');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w, base);
    ctx.quadraticCurveTo(x - w * 0.3, top + 2, x + 0.5, top);
    ctx.quadraticCurveTo(x + w * 0.4, top + 2, x + w + 1, base);
    ctx.quadraticCurveTo(x, base + 2, x - w, base);
    ctx.fill();
  }
}
