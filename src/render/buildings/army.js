/**
 * Militär-Gebäude (Prompt 13): Kaserne (6 Stufen), Armeelager (6 Stufen), Labor.
 *   Kaserne: Zelt → Holzhaus → Steinhaus → mit Übungsplatz → Banner → Gold
 *   Armeelager: Lagerfeuer mit Zelten, pro Stufe ein Zelt mehr
 *   Labor: Holzhütte mit Flaschen → Turm mit blubbernden Kesseln
 */
import { MAT, TEAM } from '../palette.js';
import { pad } from './common.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */
/** @typedef {import('./kit.js').Kit} Kit */

/**
 * Haus mit Satteldach.
 * @param {Kit} k @param {number} x @param {number} y @param {number} hw @param {number} h
 * @param {readonly string[]} wall @param {readonly string[]} roof
 * @param {{bricks?: boolean, door?: string}} [opt]
 */
export function house(k, x, y, hw, h, wall, roof, opt = {}) {
  k.box(x, y, 0, hw, h, wall);
  if (opt.bricks) k.bricks(x, y, 0, hw, h, 4, wall[3]);
  else k.planks(x, y, 0, hw, h, 4, wall[3]);
  // Tür auf der linken Fläche
  const dx = x - hw / 2;
  const dy = y + hw / 4;
  k.rect(dx - 2, dy - 8, 5, 8, opt.door ?? '#2a1a10');
  k.px(dx + 1, dy - 4, MAT.gold[1]);
  // Fenster rechts
  k.rect(x + hw / 2 - 1, y + hw / 4 - h + 4, 3, 3, '#f5d58a');
  k.gable(x, y, h, hw + 2, Math.round(hw * 0.7), roof);
}

/**
 * Zelt (Pyramide aus Leinen).
 * @param {Kit} k @param {number} x @param {number} y @param {number} hw @param {number} h
 * @param {readonly string[]} cloth @param {readonly string[] | null} [stripe]
 * @returns {number} Spitze (y)
 */
function tent(k, x, y, hw, h, cloth, stripe = null) {
  const tip = k.pyramid(x, y, 0, hw, h, cloth);
  k.poly([[x - hw / 2 - 1, y + hw / 4], [x - hw / 4, y + hw / 8 - h / 2], [x, y + hw / 4 + 1]], '#2a1a10');
  if (stripe) {
    k.line(x - hw * 0.7, y - h * 0.3, x, y + hw * 0.35 - h * 0.3, stripe[1]);
    k.line(x, y + hw * 0.35 - h * 0.3, x + hw * 0.7, y - h * 0.3, stripe[2]);
  }
  k.line(x, tip, x, tip - 2, MAT.woodDark[1]);
  return tip;
}

/**
 * Übungspuppe aus Stroh.
 * @param {Kit} k @param {number} x @param {number} y
 */
function dummy(k, x, y) {
  k.thick(x, y, x, y - 14, 2, MAT.woodDark[1]);
  k.line(x - 5, y - 10, x + 5, y - 10, MAT.woodDark[2]);
  k.ellipse(x, y - 9, 3, 4, MAT.rope[1]);
  k.rect(x, y - 12, 3, 6, MAT.rope[2]);
  k.ellipse(x, y - 15, 2, 2, MAT.rope[0]);
  // Zielscheibe
  k.ellipse(x - 12, y - 6, 4, 5, MAT.canvas[1]);
  k.ellipse(x - 12, y - 6, 2, 3, MAT.roofRed[1]);
  k.px(x - 12, y - 6, MAT.canvas[0]);
  k.line(x - 12, y - 1, x - 12, y + 1, MAT.woodDark[2]);
}

/** Flaschen auf einem Brett. @param {Kit} k @param {number} x @param {number} y */
function flasks(k, x, y) {
  k.rect(x - 1, y, 12, 1, MAT.woodDark[2]);
  const cols = ['#7be06a', '#e05ad0', '#5ab8f0', '#f0c040'];
  for (let i = 0; i < 4; i++) {
    k.rect(x + i * 3, y - 3, 2, 3, cols[i]);
    k.px(x + i * 3, y - 4, '#e8f0f0');
  }
}

/** Kessel mit grüner Brühe. @param {Kit} k @param {number} x @param {number} y @param {readonly string[]} t */
function kettle(k, x, y, t) {
  k.thick(x - 4, y, x - 4, y - 3, 1, MAT.woodDark[2]);
  k.px(x - 1, y - 1, '#ff9a3a');
  k.px(x + 1, y - 1, '#ffd060');
  const top = k.cyl(x, y, 2, 5, 5, t);
  k.ellipse(x, top, 4, 2, '#5fd04a');
  k.px(x - 1, top - 1, '#b8ff9a');
}

/** Kessel-Positionen des Labors ab Stufe 3 (relativ zum Bodenmittelpunkt). */
const KETTLES = [[-23, 7], [21, 8]];

/** Zelt-Plätze des Armeelagers (hinten nach vorne). */
const CAMP = [[-18, -15], [20, -13], [-36, 2], [36, 2], [-20, 16], [20, 17], [0, 26]];

/** @type {Record<string, ArtDef>} */
export const ARMY = {
  kaserne: {
    top: 70,
    height: (L) => (L <= 1 ? 28 : 36),
    draw(k, L, o) {
      pad(k, Math.min(5, L), 40);
      if (L <= 1) {
        tent(k, 0, 0, 26, 30, MAT.canvas);
        k.line(-26, -1, -34, 3, MAT.rope[2]);
        k.line(26, -1, 34, 3, MAT.rope[2]);
        return;
      }
      const training = L >= 4;
      const hx = training ? -6 : 0;
      const hy = training ? -5 : 0;
      if (L === 2) {
        house(k, hx, hy, 22, 17, MAT.wood, MAT.woodDark);
        return;
      }
      const wall = L >= 5 ? MAT.basalt : MAT.stone;
      const roof = L >= 5 ? MAT.roofSlate : MAT.roofRed;
      house(k, hx, hy, 22, 19, wall, roof, { bricks: true, door: L >= 6 ? MAT.gold[2] : undefined });
      if (training) dummy(k, 24, 12);
      if (L >= 5) k.banner(hx - 23, hy + 2, 30, o.team);
      if (L >= 6) {
        // Goldfirst und Goldbeschläge
        const b = hy - 19; // Unterkante des Dachs; First wie in Kit.gable (hw 24, Höhe 15)
        k.line(hx - 12, b - 21, hx + 12, b - 9, MAT.gold[1]);
        k.line(hx - 12, b - 20, hx + 12, b - 8, MAT.gold[2]);
        k.shine(hx - 10, b - 20);
        k.rect(hx - 22, hy - 19, 2, 19, MAT.gold[1]);
        k.rect(hx + 20, hy - 19, 2, 19, MAT.gold[2]);
      }
    },
  },

  armeelager: {
    top: 46,
    height: () => 16,
    draw(k, L, o) {
      pad(k, Math.min(L, 5), 54);
      const n = Math.min(CAMP.length, L + 1);
      const front = [];
      const draw = (/** @type {number} */ i) => {
        const [x, y] = CAMP[i];
        const cloth = L >= 4 ? MAT.canvas : MAT.canvas;
        const tip = tent(k, x, y, 12, 15, cloth, L >= 4 ? TEAM[o.team] : null);
        if (L >= 6) { k.rect(x - 1, tip - 3, 2, 2, MAT.gold[1]); k.shine(x - 1, tip - 3); }
      };
      for (let i = 0; i < n; i++) if (CAMP[i][1] < 0) draw(i); else front.push(i);
      // Feuerstelle
      if (L >= 2) {
        for (let a = 0; a < 8; a++) {
          const x = Math.round(Math.cos((a * Math.PI) / 4) * 9);
          const y = Math.round(Math.sin((a * Math.PI) / 4) * 4.5);
          k.rect(x - 1, y - 1, 3, 2, L >= 4 ? MAT.basalt[1] : MAT.stone[1]);
          k.px(x - 1, y - 1, L >= 4 ? MAT.basalt[0] : MAT.stone[0]);
        }
      }
      k.line(-4, 1, 4, -2, MAT.woodDark[1]);
      k.line(-4, -2, 4, 1, MAT.woodDark[2]);
      if (L >= 3) {
        // Waffenständer
        k.thick(-6, -20, 6, -14, 2, L >= 4 ? MAT.darkMetal[1] : MAT.woodDark[1]);
        for (const x of [-4, 0, 4]) k.line(x, -17 - x / 2, x, -23 - x / 2, MAT.metal[0]);
      }
      if (L >= 5) k.banner(-2, -22, 24, o.team);
      for (const i of front) draw(i);
    },
    live(f) {
      // Flackerndes Lagerfeuer
      const n = Math.floor(f.t / 100);
      const ctx = f.ctx;
      for (let i = 0; i < 5; i++) {
        const r = (n * 3 + i * 7 + f.id) % 5;
        const h = 2 + ((n + i) % 3) + (i === 2 ? 2 : 0);
        ctx.fillStyle = i === 2 ? '#fff1a8' : r % 2 ? '#ffb347' : '#f2662e';
        ctx.fillRect(Math.round(f.x - 3 + i * 1.5), Math.round(f.y - 1 - h), 1, h);
      }
    },
  },

  labor: {
    top: 74,
    height: (L) => (L <= 2 ? 26 : 46),
    draw(k, L, o) {
      pad(k, L, 40);
      if (L <= 2) {
        const z0 = L === 2 ? 4 : 0;
        if (L === 2) {
          k.box(0, 0, 0, 22, 4, MAT.stone);
          k.bricks(0, 0, 0, 22, 4, 2, MAT.stone[3]);
        }
        k.box(0, -z0, 0, 19, 16, MAT.wood);
        k.planks(0, -z0, 0, 19, 16, 4, MAT.wood[3]);
        k.gable(0, -z0, 16, 21, 13, MAT.woodDark);
        if (L === 2) {
          k.rect(-19, -z0 - 16, 2, 16, MAT.metal[1]);
          k.rect(17, -z0 - 16, 2, 16, MAT.metal[2]);
        }
        k.rect(-14, -z0 - 9, 3, 5, '#2a1a10');
        flasks(k, 3, -z0 + 3);
        k.rect(7, -z0 - 12, 3, 3, '#a8f0a0');
        return;
      }
      const stone = L >= 4 ? MAT.basalt : MAT.stone;
      const top = k.cyl(0, -5, 0, 14, 34, stone);
      for (let z = 6; z < 34; z += 6) k.rect(-14, -5 - z, 28, 1, stone[3]);
      k.rect(-5, -5 - 25, 3, 5, '#a8f0a0');
      k.rect(-9, -5 - 9, 5, 9, '#2a1a10');
      if (L >= 5) {
        k.ellipse(0, top - 2, 14, 11, MAT.gold[2]);
        k.ellipse(-2, top - 4, 10, 8, MAT.gold[1]);
        k.px(-6, top - 8, MAT.gold[0]);
        k.shine(-5, top - 9);
        k.rect(0, top - 17, 1, 4, MAT.gold[2]);
      } else {
        const tip = k.cone(0, -5, 34, 16, 18, L >= 4 ? MAT.roofSlate : MAT.roofRed);
        if (L >= 4) k.banner(0, tip + 1, 9, o.team);
      }
      for (const [x, y] of KETTLES) kettle(k, x, y, L >= 4 ? MAT.darkMetal : MAT.metal);
      flasks(k, -5, 18);
    },
    live(f) {
      if (f.L < 3) return;
      // Blubbernde Kessel: Blasen steigen auf und platzen
      const ctx = f.ctx;
      for (let i = 0; i < KETTLES.length; i++) {
        const [kx, ky] = KETTLES[i];
        for (let j = 0; j < 2; j++) {
          const p = ((f.t + i * 430 + j * 700 + f.id * 97) % 1400) / 1400;
          const x = f.x + kx + ((j * 3 + i) % 4) - 2;
          const y = f.y + ky - 9 - p * 9;
          ctx.fillStyle = p > 0.85 ? '#e8ffe0' : '#8fe87a';
          if (p > 0.85) {
            ctx.fillRect(Math.round(x - 1), Math.round(y), 1, 1);
            ctx.fillRect(Math.round(x + 1), Math.round(y), 1, 1);
          } else ctx.fillRect(Math.round(x), Math.round(y), p > 0.4 ? 2 : 1, p > 0.4 ? 2 : 1);
        }
      }
    },
  },
};
