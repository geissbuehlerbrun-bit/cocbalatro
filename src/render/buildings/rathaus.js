/**
 * Rathaus (Prompt 13): 5 Stufen mit eigener Silhouette:
 *   Holzhaus → Steinhaus → Turm → Burg → Festung
 */
import { MAT } from '../palette.js';
import { pad } from './common.js';
import { house } from './army.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */
/** @typedef {import('./kit.js').Kit} Kit */

/**
 * Zinnen auf der Oberkante eines Quaders.
 * @param {Kit} k @param {number} x @param {number} y @param {number} z @param {number} hw
 * @param {readonly string[]} t
 */
function crenels(k, x, y, z, hw, t) {
  const L = [x - hw + 2, y];
  const F = [x, y + hw / 2 - 1];
  const R = [x + hw - 2, y];
  const B = [x, y - hw / 2 + 1];
  const n = Math.max(2, Math.round(hw / 6));
  // hintere Kanten zuerst, dann vordere
  for (const [a, b] of [[B, L], [B, R], [L, F], [R, F]]) {
    for (let i = 0; i <= n; i += 2) {
      const f = i / n;
      k.box(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, z, 2, 3, t);
    }
  }
}

/**
 * Rundturm mit Kegeldach.
 * @param {Kit} k @param {number} x @param {number} y @param {number} r @param {number} h
 * @param {readonly string[]} wall @param {readonly string[]} roof
 * @returns {number} Dachspitze (y)
 */
function roundTower(k, x, y, r, h, wall, roof) {
  k.cyl(x, y, 0, r, h, wall);
  for (let z = 5; z < h; z += 5) k.rect(x - r, y - z, 2 * r, 1, wall[3]);
  k.rect(x - 2, y - h + 6, 2, 3, '#1a120c');
  return k.cone(x, y, h, r + 2, r + 8, roof);
}

/** @type {Record<string, ArtDef>} */
export const RATHAUS = {
  rathaus: {
    top: 118,
    height: (L) => [0, 36, 42, 62, 64, 72][L],
    draw(k, L, o) {
      pad(k, L, 54);
      if (L === 1) {
        house(k, 0, 0, 32, 22, MAT.wood, MAT.roofRed);
        k.box(16, -12, 22, 3, 16, MAT.stone);
        k.line(-32, 2, -32, -12, MAT.rope[2]);
        return;
      }
      if (L === 2) {
        k.box(0, 0, 0, 38, 3, MAT.stone);
        house(k, 0, 0, 34, 26, MAT.stone, MAT.roofSlate, { bricks: true });
        k.box(18, -14, 26, 3, 18, MAT.stone);
        for (const s of [-34, 32]) k.rect(s, -26, 2, 26, MAT.metal[s < 0 ? 1 : 2]);
        return;
      }
      if (L === 3) {
        // Turm: breiter Sockelbau, darauf ein hoher Turm mit Spitzdach
        k.box(0, 0, 0, 38, 16, MAT.stone);
        k.bricks(0, 0, 0, 38, 16, 4, MAT.stone[3]);
        k.rect(-21, -1, 6, 10, '#2a1a10');
        k.box(0, -8, 16, 17, 32, MAT.stone);
        k.bricks(0, -8, 16, 17, 32, 4, MAT.stone[3]);
        k.rect(-10, -8 - 16 - 20, 3, 6, '#f5d58a');
        k.rect(7, -8 - 16 - 20, 3, 6, '#c9a65a');
        k.pyramid(0, -8, 48, 21, 26, MAT.roofRed);
        return;
      }
      const wall = MAT.basalt;
      if (L === 4) {
        // Burg: Bergfried mit Zinnen, zwei Rundtürme, Tor
        roundTower(k, 0, -30, 9, 42, wall, MAT.roofSlate);
        k.box(0, 0, 0, 30, 30, wall);
        k.bricks(0, 0, 0, 30, 30, 4, wall[3]);
        crenels(k, 0, 0, 30, 30, wall);
        k.poly([[-19, 9], [-11, 13], [-11, 1], [-15, -3], [-19, -2]], '#140d08');
        k.rect(-19, -3, 8, 1, MAT.darkMetal[0]);
        const lt = roundTower(k, -34, 4, 9, 44, wall, MAT.roofSlate);
        const rt = roundTower(k, 34, 4, 9, 44, wall, MAT.roofSlate);
        k.banner(-26, lt + 1, 10, o.team);
        k.banner(26, rt + 1, 10, o.team, true);
        return;
      }
      // Festung: Ringmauer, hoher Bergfried, vier Türme mit Golddächern
      roundTower(k, 0, -38, 8, 40, wall, MAT.gold);
      roundTower(k, -40, 0, 8, 40, wall, MAT.gold);
      roundTower(k, 40, 0, 8, 40, wall, MAT.gold);
      k.box(0, 0, 0, 40, 14, wall);
      k.bricks(0, 0, 0, 40, 14, 4, wall[3]);
      crenels(k, 0, 0, 14, 40, wall);
      k.box(0, -5, 14, 21, 36, wall);
      k.bricks(0, -5, 14, 21, 36, 4, wall[3]);
      k.rect(-12, -5 - 14 - 22, 3, 7, '#ffe28a');
      k.rect(8, -5 - 14 - 22, 3, 7, '#d8b060');
      const keepTop = k.pyramid(0, -5, 50, 23, 22, MAT.gold);
      k.shine(-8, keepTop + 10);
      k.banner(0, keepTop + 1, 12, o.team);
      k.poly([[-22, 10], [-13, 14], [-13, 1], [-17, -3], [-22, -2]], '#140d08');
      k.rect(-22, -3, 9, 1, MAT.gold[1]);
      const ft = roundTower(k, 0, 38, 8, 36, wall, MAT.gold);
      k.banner(0, ft + 1, 9, o.team);
      k.shine(-3, ft + 6);
    },
  },
};
