/**
 * Ruinen (Prompt 13): zerstörte Gebäude werden zu einem Trümmerhaufen,
 * aus dem Rauch aufsteigt (Rauch als Live-Effekt).
 */
import { MAT } from '../palette.js';
import { smokePuffs } from './defenses-guns.js';

/** @typedef {import('./kit.js').Kit} Kit */

/**
 * Trümmerhaufen in der Grösse des Gebäudes.
 * @param {Kit} k
 * @param {number} size Felder
 * @param {boolean} kobold Holz und Fell statt Stein
 */
export function drawRuin(k, size, kobold) {
  const hw = size * 9;
  k.ellipse(0, 0, hw + 3, (hw + 3) / 2, MAT.dirt[2]);
  k.ellipse(-2, -1, hw - 2, (hw - 2) / 2, '#5a4430');
  let s = size * 31 + 7;
  const n = size * 9;
  for (let i = 0; i < n; i++) {
    s = (s * 53 + 17) % 211;
    const x = (s % (2 * hw)) - hw;
    const y = ((s >> 2) % hw) - hw / 2;
    const r = 1 + (s % 4);
    const t = kobold ? MAT.woodDark : i % 3 === 0 ? MAT.fieldstone : MAT.stone;
    const lift = Math.max(0, hw / 2 - Math.abs(x) / 2 - Math.abs(y)) * 1.1;
    k.rect(x - r, y - r - lift, 2 * r, r + 1, t[1]);
    k.rect(x, y - r - lift, r, r + 1, t[2]);
    k.rect(x - r, y - r - lift, 2 * r, 1, t[0]);
  }
  // verkohlte Balken
  k.thick(-hw / 2, -2, hw / 3, -hw / 4, 2, '#2a1c14');
  k.thick(hw / 4, 2, -hw / 5, -hw / 3, 2, '#3a2618');
  if (kobold) {
    k.rect(-4, -6, 6, 3, MAT.fur[2]);
    k.line(4, -3, 9, -5, MAT.bone[1]);
  }
}

/**
 * Rauch über der Ruine (Live-Effekt, Endlosschleife mit Versatz).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y Bodenmittelpunkt
 * @param {number} t ms @param {number} seed
 * @param {number} size
 */
export function ruinSmoke(ctx, x, y, t, seed, size) {
  const life = 2600;
  for (let i = 0; i < 2; i++) {
    const age = (t + seed * 331 + i * (life / 2)) % life;
    smokePuffs(ctx, x + (i ? size * 3 : -size * 3), y - 4, age, life, seed + i);
  }
}
