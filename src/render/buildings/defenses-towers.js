/**
 * Verteidigung, Gruppe «Türme» (Prompt 13): Bogenturm, Flammenwerfer, Blitzturm.
 */
import { GLOW, MAT } from '../palette.js';
import { bodyMat, dirVec, pad, pedestal, perpVec, tube } from './common.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */
/** @typedef {import('./kit.js').Kit} Kit */

const SKIN = '#f0c090';
const COPPER = ['#f2a764', '#d8823a', '#a85a22', '#6e3510'];

/**
 * Bogenschütze (oben auf dem Turm).
 * @param {Kit} k @param {number} z Standhöhe
 */
function archer(k, z) {
  const y = -z;
  k.rect(-1, y - 2, 1, 2, MAT.woodDark[2]);
  k.rect(1, y - 2, 1, 2, MAT.woodDark[3]);
  k.rect(-2, y - 6, 4, 4, MAT.leaf[1]);
  k.rect(1, y - 6, 1, 4, MAT.leaf[2]);
  k.rect(-1, y - 9, 3, 3, SKIN);
  k.rect(-2, y - 10, 4, 1, MAT.leaf[2]);
  k.px(-2, y - 9, MAT.leaf[2]);
  // Bogen
  k.line(3, y - 10, 4, y - 7, MAT.woodDark[1]);
  k.line(4, y - 7, 3, y - 3, MAT.woodDark[1]);
  k.line(3, y - 10, 3, y - 3, '#efe6c8');
}

/**
 * Vier Holzpfosten (hinten zuerst).
 * @param {Kit} k @param {number} hw @param {number} z0 @param {number} h @param {readonly string[]} t
 */
function posts(k, hw, z0, h, t) {
  for (const [x, y] of [[0, -hw / 2], [-hw, 0], [hw, 0], [0, hw / 2]]) {
    k.thick(x, y - z0, x, y - z0 - h, 2, x > 0 ? t[2] : t[1]);
  }
}

/** @type {Record<string, ArtDef>} */
export const TOWERS = {
  bogenturm: {
    top: 100,
    height: (L) => (L <= 1 ? 30 : L === 2 ? 32 : 42),
    draw(k, L, o) {
      pad(k, L, 36);
      if (L <= 1) {
        posts(k, 12, 0, 26, MAT.wood);
        k.line(-12, -4, 0, -22, MAT.woodDark[1]);
        k.line(12, -4, 0, -22, MAT.woodDark[2]);
        k.line(-12, -22, 0, -4, MAT.woodDark[1]);
        k.box(0, 0, 26, 17, 3, MAT.wood);
        k.planks(0, 0, 26, 17, 3, 4, MAT.wood[3]);
        archer(k, 29);
        k.line(-17, -32, -17, -29, MAT.rope[1]);
        k.line(17, -32, 17, -29, MAT.rope[2]);
        return;
      }
      const stone = L <= 3 ? MAT.stone : MAT.basalt;
      const h = L === 2 ? 28 : 38;
      k.box(0, 0, 0, 14, h, stone);
      k.bricks(0, 0, 0, 14, h, 4, stone[3]);
      // Schiessscharte
      k.rect(-8, -h + 12, 2, 5, '#1a120c');
      const deck = L >= 4 ? MAT.darkMetal : MAT.wood;
      k.box(0, 0, h, 18, 3, deck);
      if (L === 2) {
        k.rect(-14, -h + 1, 14, 1, MAT.metal[1]);
        k.rect(0, -h + 1, 14, 1, MAT.metal[2]);
        archer(k, h + 3);
        return;
      }
      // Stufe 3+: Pfosten und Spitzdach
      posts(k, 14, h + 3, 16, L >= 4 ? MAT.darkMetal : MAT.woodDark);
      archer(k, h + 3);
      const roof = L >= 5 ? MAT.gold : L >= 4 ? MAT.roofSlate : MAT.roofRed;
      const tip = k.pyramid(0, 0, h + 19, 19, 16, roof);
      if (L >= 4) k.banner(0, tip + 1, 10, o.team);
      if (L >= 5) {
        k.rect(-1, tip - 4, 2, 5, MAT.gold[1]);
        k.px(0, tip - 4, MAT.gold[2]);
        k.shine(-1, tip - 3);
        k.line(-19, -h - 19, 0, -h - 19 + 10, MAT.gold[1]);
        k.line(0, -h - 19 + 10, 19, -h - 19, MAT.gold[2]);
      }
    },
  },

  flammenwerfer: {
    top: 48,
    height: (L) => (L <= 1 ? 6 : L === 2 ? 8 : 12) + 12,
    draw(k, L, o) {
      pad(k, L, 28);
      const z = pedestal(k, L, 19, o.team);
      const body = L <= 1 ? MAT.metal : bodyMat(L);
      if (L <= 1) {
        k.thick(-7, -z, -6, -z - 4, 2, MAT.woodDark[1]);
        k.thick(7, -z, 6, -z - 4, 2, MAT.woodDark[2]);
      }
      // Glut unter dem Kessel
      for (const [x, c] of [[-3, MAT.fire[2]], [-1, MAT.fire[1]], [1, MAT.fire[3]], [3, MAT.fire[2]]]) {
        k.px(/** @type {number} */ (x), -z - 1, /** @type {string} */ (c));
      }
      const top = k.cyl(0, 0, z + 2, 11, 11, body);
      k.ellipse(0, top, 7, 3.5, body[3]);
      k.ellipse(0, top, 4, 2, MAT.fire[2]);
      // Nieten bzw. Goldband
      const band = L >= 5 ? MAT.gold : MAT.darkMetal;
      k.rect(-11, top + 6, 11, 1, band[1]);
      k.rect(0, top + 6, 11, 1, band[2]);
      if (L >= 5) k.shine(-6, top + 6);
    },
    turret(k, L, o) {
      const z = (L <= 1 ? 6 : L === 2 ? 8 : 12) + 2;
      const [vx, vy] = dirVec(o.dir);
      const [qx, qy] = perpVec(o.dir);
      const offs = L >= 3 ? [-3, 3] : [0];
      for (const off of offs) {
        const x0 = qx * off + vx * 5;
        const y0 = qy * off + vy * 5 - z - 6;
        const x1 = x0 + vx * 10;
        const y1 = y0 + vy * 10 - 1;
        tube(k, x0, y0, x1, y1, 3, L >= 4 ? MAT.darkMetal : MAT.metal);
        k.rect(x1 - 2, y1 - 2, 4, 4, L >= 5 ? MAT.gold[1] : MAT.metal[2]);
        k.px(x1 - 1 + Math.round(vx), y1 - 1, MAT.fire[2]);
      }
    },
    live(f) {
      // Glimmende Glut unter dem Kessel
      const z = (f.L <= 1 ? 6 : f.L === 2 ? 8 : 12) + 1;
      const n = Math.floor(f.t / 120);
      for (let i = 0; i < 3; i++) {
        const r = (n * 7 + i * 13 + f.id) % 11;
        f.ctx.fillStyle = r % 3 === 0 ? MAT.fire[0] : MAT.fire[1];
        f.ctx.fillRect(Math.round(f.x - 4 + r * 0.8), Math.round(f.y - z - (r % 4)), 1, 1);
      }
    },
  },

  blitzturm: {
    top: 54,
    height: (L) => (L <= 1 ? 6 : L === 2 ? 8 : 12) + 26,
    draw(k, L, o) {
      pad(k, L, 28);
      const z = pedestal(k, L, 19, o.team);
      const xs = L >= 3 ? [-6, 6] : [0];
      for (const x of xs) {
        const y = x === 0 ? 0 : x < 0 ? -2 : 2;
        const pole = L <= 1 ? MAT.woodDark : L >= 4 ? MAT.darkMetal : MAT.metal;
        k.cyl(x, y, z, 2, 24, pole);
        for (let dz = 4; dz <= 20; dz += 3) {
          k.ellipse(x, y - z - dz, 5, 2, COPPER[2]);
          k.rect(x - 5, y - z - dz - 1, 5, 1, COPPER[1]);
          k.rect(x, y - z - dz - 1, 5, 1, COPPER[2]);
        }
        const ball = L >= 5 ? MAT.gold : MAT.metal;
        k.ellipse(x, y - z - 26, 3, 3, ball[1]);
        k.rect(x, y - z - 27, 3, 3, ball[2]);
        k.shine(x - 1, y - z - 28);
      }
    },
    live(f) {
      // Funken an der Spule
      const z = (f.L <= 1 ? 6 : f.L === 2 ? 8 : 12) + 26;
      const n = Math.floor(f.t / 70);
      if ((n + f.id) % 3 === 0) return;
      const xs = f.L >= 3 ? [-6, 6] : [0];
      const ctx = f.ctx;
      for (const x0 of xs) {
        let x = f.x + x0;
        let y = f.y - z;
        const dir = ((n * 5 + f.id + x0) % 4) - 1.5;
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i % 2 ? GLOW.spark : '#9fd8ff';
          ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
          x += dir;
          y += ((n + i) % 2 ? 1 : -1);
        }
      }
    },
  },
};
