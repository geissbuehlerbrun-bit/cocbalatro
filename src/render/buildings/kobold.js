/**
 * Kobold-Gebäude (Prompt 13): eigener Stil – schiefes Zimmerwerk, Fell,
 * Knochen, giftgrüne Banner. Kobold-Goldlager als Sackhaufen mit Münzen.
 * Die Stufe (= Ante) bringt mehr Knochen und Banner.
 */
import { MAT } from '../palette.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */
/** @typedef {import('./kit.js').Kit} Kit */

const DARK = '#140d08';

/**
 * Schiefe Hütte: Wände mit Neigung, zerzaustes Felldach.
 * @param {Kit} k @param {number} x @param {number} y @param {number} hw @param {number} h
 * @param {number} lean Neigung nach rechts (Pixel)
 */
function crookedHut(k, x, y, hw, h, lean) {
  const w = MAT.woodDark;
  const hh = hw / 2;
  k.poly([[x - hw, y], [x, y + hh], [x + lean, y + hh - h], [x - hw + lean, y - h - 2]], w[1]);
  k.poly([[x, y + hh], [x + hw, y], [x + hw + lean, y - h + 1], [x + lean, y + hh - h]], w[2]);
  // schiefe Bretter
  for (let s = 4; s < hw; s += 5) {
    k.line(x - hw + s, y + s / 2 - 1, x - hw + s + lean, y + s / 2 - h, w[3]);
    k.line(x + s, y + hh - s / 2 - 1, x + s + lean, y + hh - s / 2 - h + 1, w[3]);
  }
  k.rect(x - hw / 2 - 2, y + hh / 2 - 8, 5, 8, DARK);
  // Felldach
  const f = MAT.fur;
  const ax = x + lean + 2;
  const ay = y - h - hw * 0.9;
  k.poly([[x - hw - 3 + lean, y - h - 1], [ax, ay], [x + lean, y + hh - h + 3]], f[1]);
  k.poly([[x + lean, y + hh - h + 3], [ax, ay], [x + hw + 3 + lean, y - h + 2]], f[2]);
  for (let s = 0; s <= hw + 2; s += 3) {
    k.px(x - hw - 2 + lean + s, y - h + s / 2 + 1, f[3]);
    k.px(x + lean + s, y + hh - h + 3 - s / 2 + 1, f[3]);
  }
  k.line(ax, ay, ax - 3, ay + 8, f[0]);
  return { ax, ay };
}

/** Gekreuzte Knochen. @param {Kit} k @param {number} x @param {number} y */
function bones(k, x, y) {
  const b = MAT.bone;
  k.line(x - 4, y - 2, x + 4, y + 2, b[1]);
  k.line(x - 4, y + 2, x + 4, y - 2, b[2]);
  for (const [dx, dy] of [[-4, -2], [4, 2], [-4, 2], [4, -2]]) k.rect(x + dx - 1, y + dy - 1, 2, 2, b[0]);
}

/** Schädel auf einem Pfahl. @param {Kit} k @param {number} x @param {number} y @param {number} h */
function skullPole(k, x, y, h) {
  k.thick(x, y, x + 1, y - h, 2, MAT.woodDark[1]);
  k.rect(x - 2, y - h - 5, 5, 4, MAT.bone[1]);
  k.rect(x - 1, y - h - 1, 3, 1, MAT.bone[2]);
  k.px(x - 1, y - h - 4, DARK);
  k.px(x + 1, y - h - 4, DARK);
}

/**
 * Sack mit Kordel.
 * @param {Kit} k @param {number} x @param {number} y @param {number} s Grösse
 */
function sack(k, x, y, s) {
  const c = MAT.canvas;
  k.ellipse(x, y - s, s, s, c[2]);
  k.ellipse(x - 1, y - s - 1, s - 1, s - 1, c[1]);
  k.rect(x - 2, y - 2 * s - 2, 4, 3, c[2]);
  k.rect(x - 2, y - 2 * s, 4, 1, MAT.rope[3]);
  k.px(x - s + 2, y - s - 2, c[0]);
}

/** @type {Record<string, ArtDef>} */
export const KOBOLD = {
  kobold_rathaus: {
    top: 96,
    height: () => 40,
    draw(k, L) {
      k.ellipse(0, 0, 52, 24, MAT.dirt[2]);
      if (L >= 2) skullPole(k, -40, -2, 18);
      const { ax, ay } = crookedHut(k, 0, 0, 34, 28, 4);
      bones(k, -16, -18);
      k.banner(ax, ay + 1, 12, 'kobold');
      if (L >= 3) k.banner(36, 2, 28, 'kobold', true);
      if (L >= 4) skullPole(k, 42, 4, 20);
      if (L >= 5) { k.rect(ax - 2, ay - 4, 4, 3, MAT.gold[1]); k.shine(ax - 2, ay - 4); }
    },
  },
  kobold_huette: {
    top: 52,
    height: () => 30,
    draw(k, L) {
      k.ellipse(0, 0, 27, 13, MAT.dirt[2]);
      const { ax, ay } = crookedHut(k, 0, 0, 19, 15, 2);
      if (L >= 3) bones(k, -9, -8);
      if (L >= 4) k.banner(ax, ay + 1, 8, 'kobold');
    },
  },
  kobold_goldlager: {
    top: 40,
    height: () => 18,
    fill: true,
    draw(k, L, o) {
      k.ellipse(0, 0, 38, 18, MAT.dirt[2]);
      const n = 3 + Math.min(4, o.fill);
      const spots = [[-13, -5, 9], [11, -6, 9], [0, -12, 8], [-21, 5, 8], [19, 5, 8], [-5, 8, 9], [8, 13, 7]];
      for (let i = 0; i < n; i++) sack(k, spots[i][0], spots[i][1], spots[i][2]);
      // Münzen, die herausquellen
      const coins = 4 + o.fill * 3;
      for (let i = 0; i < coins; i++) {
        const x = ((i * 13) % 46) - 23;
        const y = ((i * 7) % 13) + 3;
        k.rect(x, y, 2, 1, MAT.gold[i % 3]);
      }
      k.shine(-2, 4);
      if (L >= 3) skullPole(k, 28, -2, 14);
      if (L >= 4) k.banner(-30, 0, 20, 'kobold');
    },
  },
  kobold_energiespeicher: {
    top: 44,
    height: () => 20,
    fill: true,
    draw(k, L, o) {
      k.ellipse(0, 0, 38, 18, MAT.dirt[2]);
      const barrels = [[-12, -4], [12, -4], [0, 7]];
      for (let i = 0; i < barrels.length; i++) {
        const [x, y] = barrels[i];
        const top = k.cyl(x, y, 0, 9, 16 - i, MAT.woodDark);
        k.rect(x - 9, y - 4, 18, 1, MAT.metal[2]);
        k.rect(x - 9, y - 12 + i, 18, 1, MAT.metal[2]);
        const full = i < 1 + Math.ceil(o.fill / 2);
        k.ellipse(x, top, 7, 3.5, full ? MAT.energy[1] : DARK);
        if (full) k.px(x - 2, top - 1, MAT.energy[0]);
      }
      bones(k, 22, 10);
      if (L >= 3) k.banner(-26, 4, 22, 'kobold');
      if (L >= 5) skullPole(k, 28, -6, 16);
    },
  },
};

