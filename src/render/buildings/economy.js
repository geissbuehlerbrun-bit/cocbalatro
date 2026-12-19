/**
 * Wirtschaft (Prompt 13): Goldmine, Energiegenerator, Goldlager, Energiespeicher.
 * Gold ist gelb, Energie blau-violett. Lager zeigen den Füllstand (0..4).
 */
import { MAT } from '../palette.js';
import { pad } from './common.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */
/** @typedef {import('./kit.js').Kit} Kit */

const DARK = '#140d08';

/**
 * Lore mit Goldklumpen auf Schienen.
 * @param {Kit} k @param {number} x @param {number} y @param {number} L
 */
function cart(k, x, y, L) {
  k.line(x - 14, y - 3, x + 4, y + 6, MAT.metal[2]);
  k.line(x - 10, y - 5, x + 8, y + 4, MAT.metal[2]);
  for (let i = 0; i < 4; i++) k.line(x - 12 + i * 5, y - 5 + i * 2.5, x - 9 + i * 5, y - 5 + i * 2.5 + 3, MAT.woodDark[2]);
  k.box(x, y, 2, 5, 5, L >= 4 ? MAT.darkMetal : L >= 2 ? MAT.metal : MAT.woodDark);
  k.ellipse(x - 3, y + 1, 1.5, 1.5, DARK);
  k.ellipse(x + 3, y + 1, 1.5, 1.5, DARK);
  for (const [dx, dy, c] of [[-2, -10, 1], [1, -11, 0], [2, -9, 2], [-1, -12, 0]]) {
    k.rect(x + /** @type {number} */ (dx), y + /** @type {number} */ (dy), 2, 2, MAT.gold[/** @type {number} */ (c)]);
  }
}

/**
 * Inhalt eines offenen Lagers (Goldmünzen oder Energiekristalle) nach Füllstand.
 * @param {Kit} k @param {number} x @param {number} y Oberkante @param {number} hw
 * @param {number} fill 0..4 @param {'gold' | 'energy'} res
 */
function heap(k, x, y, hw, fill, res) {
  if (fill <= 0) return;
  const t = res === 'gold' ? MAT.gold : MAT.energy;
  for (let i = 0; i < fill; i++) {
    const w = hw - 2 - i * 2;
    k.ellipse(x, y - i * 2, w, w / 2.4, i % 2 ? t[2] : t[1]);
  }
  k.px(x - 2, y - fill * 2, t[0]);
  k.shine(x - 3, y - fill * 2 + 1);
}

/**
 * Kiste (Stufe 1–2): offen, mit Inhalt.
 * @param {Kit} k @param {number} L @param {number} fill @param {'gold' | 'energy'} res
 */
function chest(k, L, fill, res) {
  const hw = L === 1 ? 17 : 20;
  const z = L === 2 ? 5 : 0;
  if (L === 2) {
    k.box(0, 0, 0, hw + 3, 5, MAT.stone);
    k.bricks(0, 0, 0, hw + 3, 5, 3, MAT.stone[3]);
  }
  // Deckel hinten aufgeklappt
  k.poly([[-hw, -z - 10], [0, -z - 10 - hw / 2], [0, -z - 22 - hw / 2], [-hw, -z - 22]], MAT.woodDark[1]);
  k.poly([[0, -z - 10 - hw / 2], [hw, -z - 10], [hw, -z - 22], [0, -z - 22 - hw / 2]], MAT.woodDark[2]);
  const top = k.box(0, 0, z, hw, 10, MAT.wood).top;
  k.planks(0, 0, z, hw, 10, 5, MAT.wood[3]);
  k.poly([[-hw + 2, top], [0, top - hw / 2 + 1], [hw - 2, top], [0, top + hw / 2 - 1]], DARK);
  heap(k, 0, top + 1, hw - 1, fill, res);
  const band = L >= 2 ? MAT.metal : MAT.rope;
  for (const s of [-hw + 3, hw - 4]) k.rect(s, top + (s < 0 ? 1 : 1), 2, 10, band[s < 0 ? 1 : 2]);
  k.rect(-hw / 2 - 1, top + hw / 4 + 3, 3, 3, L >= 2 ? MAT.gold[1] : MAT.metal[1]);
}

/**
 * Silo (Stufe 3–5) mit Sichtfenster, das den Füllstand zeigt.
 * @param {Kit} k @param {number} L @param {number} fill @param {'gold' | 'energy'} res
 * @param {import('./common.js').TeamColor} team
 */
function silo(k, L, fill, res, team) {
  const wall = L >= 4 ? MAT.darkMetal : res === 'gold' ? MAT.stone : MAT.metal;
  k.box(0, 0, 0, 21, 4, L >= 4 ? MAT.basalt : MAT.stone);
  const top = k.cyl(0, 0, 4, 15, 32, wall);
  // Bänder
  const band = L >= 5 ? MAT.gold : MAT.darkMetal;
  for (const z of [10, 26]) {
    k.rect(-15, -4 - z, 15, 2, band[1]);
    k.rect(0, -4 - z, 15, 2, band[2]);
  }
  // Fenster mit Füllstand (unten voll, oben leer)
  const wh = 22;
  const wy = -4 - 5;
  k.rect(-6, wy - wh, 5, wh, DARK);
  const t = res === 'gold' ? MAT.gold : MAT.energy;
  const filled = Math.round((wh - 2) * (fill / 4));
  if (filled > 0) {
    k.rect(-5, wy - 1 - filled, 3, filled, t[1]);
    k.rect(-3, wy - 1 - filled, 1, filled, t[2]);
    k.px(-5, wy - 1 - filled, t[0]);
  }
  if (res === 'gold') {
    const roof = k.cone(0, 0, 36, 17, 16, L >= 4 ? MAT.roofSlate : MAT.roofRed);
    if (L >= 4) k.banner(0, roof + 1, 9, team);
    if (L >= 5) {
      k.rect(-1, roof - 4, 2, 5, MAT.gold[1]);
      k.shine(-1, roof - 3);
    }
  } else {
    // Energiespeicher: Glaskuppel
    k.ellipse(0, top - 2, 13, 10, MAT.energy[2]);
    k.ellipse(-2, top - 4, 9, 7, MAT.energy[1]);
    k.px(-6, top - 8, MAT.energy[0]);
    k.px(-5, top - 9, '#ffffff');
    if (L >= 4) k.banner(13, top + 8, 18, team);
    if (L >= 5) {
      k.rect(-1, top - 16, 2, 4, MAT.gold[1]);
      k.shine(-1, top - 15);
    }
  }
}

/** Kristall des Generators (Stufe 3+). @param {Kit} k @param {number} z */
function crystal(k, z) {
  const e = MAT.energy;
  k.poly([[-5, -z], [0, -z - 18], [0, -z + 3]], e[1]);
  k.poly([[0, -z + 3], [0, -z - 18], [5, -z]], e[2]);
  k.line(-2, -z - 4, -1, -z - 12, e[0]);
  k.px(-1, -z - 13, '#ffffff');
}

/** @type {Record<string, ArtDef>} */
export const ECONOMY = {
  goldmine: {
    top: 52,
    height: (L) => (L >= 3 ? 30 : 20),
    draw(k, L, o) {
      pad(k, L, 28);
      const rock = L <= 1 ? MAT.dirt : L >= 4 ? MAT.basalt : MAT.fieldstone;
      const big = L >= 3;
      k.pyramid(2, -3, 0, big ? 24 : 21, big ? 24 : 18, rock);
      // Stolleneingang mit Rahmen
      const fx = -10;
      const fy = 3;
      k.rect(fx - 3, fy - 10, 7, 10, DARK);
      const frame = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : L >= 2 ? MAT.metal : MAT.wood;
      k.rect(fx - 4, fy - 11, 2, 11, frame[1]);
      k.rect(fx + 3, fy - 11, 2, 11, frame[2]);
      k.rect(fx - 4, fy - 12, 9, 2, frame[0]);
      if (L >= 5) k.shine(fx - 3, fy - 12);
      if (big) {
        // Förderturm auf dem Hügel
        const tz = 14;
        k.thick(-2, -tz, 2, -tz - 14, 2, L >= 4 ? MAT.darkMetal[1] : MAT.woodDark[1]);
        k.thick(8, -tz, 4, -tz - 14, 2, L >= 4 ? MAT.darkMetal[2] : MAT.woodDark[2]);
        k.line(1, -tz - 14, 6, -tz - 14, MAT.woodDark[0]);
        k.ellipse(3, -tz - 15, 2, 2, MAT.metal[1]);
        k.line(3, -tz - 13, 3, -tz - 5, MAT.rope[1]);
      }
      if (L >= 4) k.banner(10, -8, 20, o.team);
      cart(k, 6, 10, L);
    },
    live(f) {
      // Goldglitzern an der Lore
      const n = Math.floor(f.t / 160);
      const ctx = f.ctx;
      for (let i = 0; i < 2; i++) {
        const r = (n * 5 + i * 3 + f.id) % 7;
        if (r > 3) continue;
        const x = Math.round(f.x + 4 + r);
        const y = Math.round(f.y - 2 - ((r + i) % 3));
        ctx.fillStyle = '#fffdf0';
        ctx.fillRect(x, y - 1, 1, 3);
        ctx.fillRect(x - 1, y, 3, 1);
      }
    },
  },

  energiegenerator: {
    top: 58,
    height: (L) => (L <= 2 ? 30 : 26),
    draw(k, L, o) {
      pad(k, L, 28);
      if (L <= 2) {
        // Windmühle (Flügel drehen sich live)
        if (L === 2) {
          k.box(0, 0, 0, 12, 5, MAT.stone);
          k.bricks(0, 0, 0, 12, 5, 3, MAT.stone[3]);
        }
        const z = L === 2 ? 5 : 0;
        k.poly([[-9, -z], [-5, -z - 24], [0, -z - 22], [0, -z + 4]], MAT.wood[1]);
        k.poly([[0, -z + 4], [0, -z - 22], [5, -z - 24], [9, -z]], MAT.wood[2]);
        k.planks(0, -z, 0, 8, 20, 4, MAT.wood[3]);
        k.cone(0, -z, 24, 7, 8, MAT.roofRed);
        k.rect(-4, -z - 6, 3, 6, DARK);
        if (L === 2) k.rect(-9, -z - 2, 18, 1, MAT.metal[1]);
        return;
      }
      const base = L >= 4 ? MAT.basalt : MAT.stone;
      k.box(0, 0, 0, 20, 6, base);
      k.bricks(0, 0, 0, 20, 6, 3, base[3]);
      // Rahmen mit vier Stützen
      const frame = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : MAT.metal;
      for (const [x, y] of [[0, -6], [-10, 0]]) k.thick(x, y - 6, x, y - 26, 2, frame[1]);
      crystal(k, 10);
      for (const [x, y] of [[10, 0], [0, 6]]) k.thick(x, y - 6, x, y - 26, 2, frame[2]);
      k.line(-10, -26, 0, -32, frame[0]);
      k.line(0, -32, 10, -26, frame[0]);
      k.line(-10, -26, 0, -20, frame[1]);
      k.line(0, -20, 10, -26, frame[2]);
      if (L >= 5) { k.shine(-10, -27); k.shine(0, -33); }
      if (L >= 4) k.banner(13, 2, 28, o.team);
    },
    live(f) {
      const ctx = f.ctx;
      if (f.L <= 2) {
        // Mühlenflügel
        const z = f.L === 2 ? 5 : 0;
        const cx = f.x - 3;
        const cy = f.y - z - 18;
        const a0 = (f.t / 900) % (Math.PI * 2);
        for (let i = 0; i < 4; i++) {
          const a = a0 + (i * Math.PI) / 2;
          for (let s = 1; s <= 11; s++) {
            const x = Math.round(cx + Math.cos(a) * s * 0.8);
            const y = Math.round(cy + Math.sin(a) * s);
            ctx.fillStyle = s > 4 ? MAT.canvas[s % 2 ? 1 : 2] : MAT.woodDark[1];
            ctx.fillRect(x, y, s > 4 ? 2 : 1, s > 4 ? 2 : 1);
          }
        }
        ctx.fillStyle = MAT.woodDark[3];
        ctx.fillRect(Math.round(cx - 1), Math.round(cy - 1), 2, 2);
        return;
      }
      // Pulsierendes Leuchten um den Kristall (nicht bei Grafikqualität «Sparsam»)
      if (f.glow === false) return;
      const p = 0.5 + 0.5 * Math.sin(f.t / 400 + f.id);
      const g = ctx.createRadialGradient(f.x, f.y - 20, 1, f.x, f.y - 20, 16 + p * 4);
      g.addColorStop(0, `rgba(170, 140, 255, ${0.35 + 0.25 * p})`);
      g.addColorStop(1, 'rgba(120, 90, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(f.x - 22, f.y - 42, 44, 44);
    },
  },

  goldlager: {
    top: 72,
    height: (L) => (L <= 2 ? 22 : 40),
    fill: true,
    draw(k, L, o) {
      pad(k, L, 40);
      if (L <= 2) chest(k, L, o.fill, 'gold');
      else silo(k, L, o.fill, 'gold', o.team);
    },
  },

  energiespeicher: {
    top: 72,
    height: (L) => (L <= 2 ? 22 : 40),
    fill: true,
    draw(k, L, o) {
      pad(k, L, 40);
      if (L <= 2) chest(k, L, o.fill, 'energy');
      else silo(k, L, o.fill, 'energy', o.team);
    },
  },
};

