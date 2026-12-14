/**
 * Fertige Partikel-Ausbrüche (Prompt 14): Staub, Funken, Explosionen,
 * Trümmer in Materialfarbe, Heil-Kreuze, Schadenszahlen, Flammen, Rauch.
 * Alle Positionen in Welt-Koordinaten (Bodenpunkt) plus Höhe z.
 */
import { MAT } from '../palette.js';
import { P, rand } from './particles.js';

/** @typedef {import('./particles.js').ParticlePool} ParticlePool */

const DUST = ['#c9b48e', '#a99474', '#8c7a5e'];
const SMOKE = ['#6e665e', '#8a8279', '#4e4842'];

/**
 * Zufälliges Element.
 * @template T @param {readonly T[]} a @returns {T}
 */
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}

/**
 * Staubwolke am Boden.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} [n] @param {number} [spread]
 */
export function dust(pool, x, y, n = 6, spread = 10) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(spread * 0.6, spread * 1.6);
    pool.spawn({ kind: P.smoke, x: x + rand(-2, 2), y: y + rand(-1, 1), z: rand(0, 3), vx: Math.cos(a) * v,
      vy: Math.sin(a) * v * 0.5, vz: rand(4, 12), drag: 2.5, life: rand(450, 750), size: rand(1.5, 2.5), grow: 4,
      color: pick(DUST) });
  }
}

/**
 * Funken (Treffer auf Metall oder Stein).
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z @param {number} [n]
 */
export function sparks(pool, x, y, z, n = 6) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(30, 70);
    pool.spawn({ kind: P.streak, x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: rand(10, 50),
      g: 160, life: rand(180, 320), color: pick(['#fff6c0', '#ffd36a', '#ffffff']), color2: MAT.fire[2] });
  }
}

/**
 * Explosion: Blitz, Feuerbälle, Rauch, Funken. size ~ Radius in Pixeln.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z @param {number} size
 */
export function explosion(pool, x, y, z, size) {
  pool.spawn({ kind: P.flash, x, y, z, life: 240, size: size * 0.9, grow: size * 3, color: '#fff6c0', color2: MAT.fire[1] });
  const n = Math.round(6 + size * 0.8);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(size * 0.8, size * 2.2);
    pool.spawn({ kind: P.square, x, y, z: z + rand(0, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5,
      vz: rand(10, 40), g: 30, drag: 2, life: rand(250, 450), size: rand(2, 4), grow: -3,
      color: pick([MAT.fire[0], MAT.fire[1]]), color2: MAT.fire[2] });
  }
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(size * 0.4, size * 1.2);
    pool.spawn({ kind: P.smoke, x, y, z: z + rand(2, 8), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5,
      vz: rand(8, 22), drag: 1.5, life: rand(600, 1100), size: rand(2, 3.5), grow: 3, color: pick(SMOKE) });
  }
  sparks(pool, x, y, z + 2, Math.round(size / 3));
}

/**
 * Trümmer in Materialfarbe (Gebäude zerstört): Stücke springen, prallen ab.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {readonly string[]} mat 4 Töne
 * @param {number} size Feldgrösse des Gebäudes
 */
export function debris(pool, x, y, mat, size) {
  const n = 6 + size * 4;
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(15, 30 + size * 8);
    pool.spawn({ kind: P.chunk, x: x + rand(-size * 4, size * 4), y: y + rand(-size * 2, size * 2), z: rand(4, 12 + size * 4),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: rand(20, 60), g: 220, life: rand(700, 1200),
      size: rand(1, 3), color: pick([mat[0], mat[1], mat[2], mat[3]]) });
  }
  dust(pool, x, y, 4 + size * 2, 10 + size * 4);
}

/**
 * Grüne Heil-Kreuze steigen auf.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z @param {number} [n]
 */
export function healCrosses(pool, x, y, z, n = 2) {
  for (let i = 0; i < n; i++) {
    pool.spawn({ kind: P.cross, x: x + rand(-5, 5), y: y + rand(-2, 2), z: z + rand(2, 10), vx: rand(-3, 3), vz: rand(14, 22),
      life: rand(650, 900), color: pick(['#5fd35a', '#7be86a']) });
  }
}

/**
 * Kleine aufsteigende Schadenszahl.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z @param {number} amount
 * @param {boolean} [heal]
 */
export function damageNumber(pool, x, y, z, amount, heal = false) {
  pool.spawn({ kind: P.text, x: x + rand(-3, 3), y, z: z + 4, vz: 18, drag: 0.5, life: 750,
    text: `${heal ? '+' : ''}${Math.round(amount)}`, color: heal ? '#8dff7a' : '#ffe08a' });
}

/**
 * Flammenkegel: Feuer-Partikel in Richtung (dx, dy) (Welt, Einheitsvektor).
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z
 * @param {number} dx @param {number} dy @param {number} reach Weite in Pixeln
 */
export function flameCone(pool, x, y, z, dx, dy, reach) {
  for (let i = 0; i < 18; i++) {
    const spread = rand(-0.45, 0.45);
    const c = Math.cos(spread);
    const s = Math.sin(spread);
    const vx = (dx * c - dy * 2 * s);
    const vy = (dx * s / 2 + dy * c);
    const v = rand(reach * 2.2, reach * 3.6);
    pool.spawn({ kind: i % 4 === 3 ? P.smoke : P.square, x, y, z, vx: vx * v, vy: vy * v, vz: rand(-4, 10), drag: 3,
      life: rand(380, 560), size: rand(2, 3.5), grow: 6, color: i % 4 === 3 ? '#5a504a' : pick([MAT.fire[0], MAT.fire[1]]),
      color2: MAT.fire[2] });
  }
}

/**
 * Rauch hinter Rakete, Feuerball oder Ruine.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {number} z @param {string} [color]
 */
export function puff(pool, x, y, z, color) {
  pool.spawn({ kind: P.smoke, x: x + rand(-1, 1), y, z, vz: rand(2, 6), drag: 2, life: rand(300, 500), size: 1.2,
    grow: 3, color: color ?? pick(SMOKE) });
}

/**
 * Spannfeder der Federfalle und Funkeln beim Portal.
 * @param {ParticlePool} pool @param {number} x @param {number} y @param {string} color @param {number} [n]
 */
export function twinkle(pool, x, y, color, n = 8) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    pool.spawn({ kind: P.square, x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 4, z: rand(0, 4), vz: rand(15, 35),
      life: rand(300, 550), size: 1, color });
  }
}
