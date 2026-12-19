/**
 * Verteidigung, Gruppe «Geschütze» (Prompt 13): Kanone, Mörser, Luftabwehr,
 * Ballista. Drehbare Aufbauten werden als eigene Schicht pro Richtung
 * (8 Richtungen) gezeichnet; der Renderer verschiebt sie beim Rückstoss.
 */
import { MAT } from '../palette.js';
import { bodyMat, dirVec, pad, pedestal, perpVec, tube } from './common.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */

/** Höhe der Sockel-Oberseite je Stufe (wie pedestal()). @param {number} L */
const deckZ = (L) => (L <= 1 ? 6 : L === 2 ? 8 : 12);

/**
 * Rauchwölkchen (Mörser nach dem Schuss, Ruinen).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y Startpunkt
 * @param {number} age ms seit Beginn @param {number} life ms
 * @param {number} seed
 */
export function smokePuffs(ctx, x, y, age, life, seed) {
  if (age < 0 || age > life) return;
  const k = age / life;
  for (let i = 0; i < 4; i++) {
    const kk = Math.min(1, k + i * 0.08);
    const r = 2 + kk * 5;
    const dx = Math.sin(seed + i * 2.1) * 3 + kk * 6;
    const dy = -kk * 18 - i * 3;
    ctx.globalAlpha = (1 - kk) * 0.55;
    ctx.fillStyle = i % 2 ? '#8a8279' : '#b2aba2';
    ctx.fillRect(Math.round(x + dx - r), Math.round(y + dy - r / 1.4), Math.round(2 * r), Math.round(r * 1.4));
  }
  ctx.globalAlpha = 1;
}

/** @type {Record<string, ArtDef>} */
export const GUNS = {
  kanone: {
    top: 46,
    height: (L) => deckZ(L) + 12,
    draw(k, L, o) {
      pad(k, L, 40);
      pedestal(k, L, 28, o.team);
    },
    turret(k, L, o) {
      const z = deckZ(L);
      const [vx, vy] = dirVec(o.dir);
      const [qx, qy] = perpVec(o.dir);
      const body = bodyMat(L);
      const len = L >= 3 ? 20 : 17;
      const barrels = L >= 3 ? [-2.5, 2.5] : [0];
      const barrel = () => {
        for (const off of barrels) {
          const x0 = qx * off * 2;
          const y0 = qy * off * 2 - z - 9;
          const x1 = x0 + vx * len;
          const y1 = y0 + vy * len - 3;
          tube(k, x0, y0, x1, y1, 5, L <= 1 ? MAT.darkMetal : body);
          const muzzle = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : MAT.metal;
          k.rect(x1 - 3, y1 - 3, 5, 5, muzzle[1]);
          k.px(x1 - 1, y1 - 1, muzzle[3]);
          k.px(x1, y1 - 1, muzzle[3]);
          if (L >= 5) k.shine(x1 - 2, y1 - 2);
        }
      };
      if (vy < 0) barrel();
      if (L <= 1) {
        k.box(0, 0, z, 12, 6, MAT.woodDark);
        k.ellipse(-7, -z + 1, 3, 3, MAT.woodDark[3]);
        k.ellipse(7, -z + 3, 3, 3, MAT.woodDark[3]);
      } else {
        k.cyl(0, 0, z, 12, 7, L === 2 ? MAT.metal : body);
        if (L === 2) for (const dx of [-8, 0, 8]) k.px(dx, -z - 3 + (dx === 0 ? 5 : 2), MAT.metal[3]);
        if (L >= 5) {
          k.line(-12, -z - 3, 0, -z + 3, MAT.gold[1]);
          k.line(0, -z + 3, 12, -z - 3, MAT.gold[2]);
        }
      }
      k.ellipse(0, -z - 9, 7, 4, L >= 4 ? MAT.darkMetal[0] : MAT.metal[1]);
      if (vy >= 0) barrel();
    },
  },

  moerser: {
    top: 42,
    height: (L) => deckZ(L) + 12,
    draw(k, L, o) {
      pad(k, L, 40);
      const z = pedestal(k, L, 28, o.team);
      const thick = L >= 3;
      const r = thick ? 15 : 12;
      const h = thick ? 12 : 10;
      const t = L <= 1 ? MAT.metal : bodyMat(L);
      if (L <= 1) {
        // Holzgestell unter dem Topf
        k.box(0, 0, z, 14, 3, MAT.woodDark);
      }
      const zz = L <= 1 ? z + 3 : z;
      const topY = k.cyl(0, 0, zz, r, h, t);
      // Mündung: dunkle Öffnung
      k.ellipse(0, topY, r - 3, (r - 3) / 2, MAT.basalt[3]);
      k.ellipse(0, topY + 1, r - 5, (r - 5) / 2, '#120c08');
      if (thick) {
        // Ringe um den dicken Topf
        for (const dz of [3, 7]) {
          k.rect(-r, -zz - dz, r, 1, t[3]);
          k.rect(0, -zz - dz, r, 1, t[3]);
        }
      }
      if (L >= 5) {
        k.ellipse(0, topY, r, r / 2, MAT.gold[1]);
        k.ellipse(0, topY, r - 2, (r - 2) / 2, MAT.basalt[3]);
        k.ellipse(0, topY + 1, r - 5, (r - 5) / 2, '#120c08');
        k.shine(-r + 2, topY - 1);
      }
    },
    live(f) {
      // Rauch nach dem Schuss
      if (f.shotMs < 2500) {
        const z = deckZ(f.L) + (f.L >= 3 ? 12 : 10) + (f.L <= 1 ? 3 : 0);
        smokePuffs(f.ctx, f.x, f.y - z - 2, f.shotMs, 2500, f.id);
      }
    },
  },

  luftabwehr: {
    top: 50,
    height: (L) => deckZ(L) + 16,
    draw(k, L, o) {
      pad(k, L, 40);
      const z = pedestal(k, L, 28, o.team);
      k.cyl(0, 0, z, 8, 6, L <= 1 ? MAT.woodDark : bodyMat(L));
    },
    turret(k, L, o) {
      const z = deckZ(L) + 6;
      const [vx, vy] = dirVec(o.dir);
      const [qx, qy] = perpVec(o.dir);
      const body = L <= 1 ? MAT.woodDark : bodyMat(L);
      // Drehgestell
      k.box(0, 0, z, 11, 5, body);
      const offs = L >= 3 ? [[-1.5, 0], [1.5, 0], [-1.5, 5], [1.5, 5]] : [[-1.5, 0], [1.5, 0]];
      const tubes = offs.map(([o1, up]) => {
        const x0 = qx * o1 * 4;
        const y0 = qy * o1 * 4 - z - 7 - up;
        return [x0, y0, x0 + vx * 13, y0 + vy * 13 - 10];
      });
      // hintere Rohre zuerst
      tubes.sort((a, b) => a[1] - b[1]);
      for (const [x0, y0, x1, y1] of tubes) {
        tube(k, x0, y0, x1, y1, 4, L >= 4 ? MAT.darkMetal : MAT.metal);
        const tip = L >= 5 ? MAT.gold : MAT.roofRed;
        k.rect(x1 - 1, y1 - 1, 3, 2, tip[1]);
        k.px(x1, y1 - 2, tip[0]);
        if (L >= 5) k.shine(x1, y1 - 2);
      }
    },
  },

  ballista: {
    top: 44,
    height: (L) => deckZ(L) + 12,
    draw(k, L, o) {
      pad(k, L, 40);
      const z = pedestal(k, L, 28, o.team);
      k.cyl(0, 0, z, 9, 3, L <= 1 ? MAT.woodDark : bodyMat(L));
      if (L >= 3) k.cyl(0, 0, z + 3, 7, 3, MAT.metal);
    },
    turret(k, L, o) {
      const z = deckZ(L) + (L >= 3 ? 9 : 6);
      const [vx, vy] = dirVec(o.dir);
      const [qx, qy] = perpVec(o.dir);
      const wood = L >= 4 ? MAT.woodDark : MAT.wood;
      const span = L >= 3 ? 19 : 15;
      const front = [vx * 12, vy * 12 - z];
      const rear = [-vx * 12, -vy * 12 - z];
      const tips = [-1, 1].map((s) => [front[0] + qx * span * s - vx * 4, front[1] + qy * span * s - vy * 4]);
      const bow = () => {
        for (const [tx, ty] of tips) {
          k.thick(front[0], front[1] - 1, tx, ty - 1, 2, wood[1]);
          k.line(front[0], front[1] - 2, tx, ty - 2, wood[0]);
          if (L >= 3) k.thick(front[0] - vx * 2, front[1] + 1, tx - vx * 3, ty + 1, 2, wood[2]);
          const tip = L >= 5 ? MAT.gold : L >= 2 ? MAT.metal : MAT.rope;
          k.rect(tx - 1, ty - 2, 2, 2, tip[1]);
          if (L >= 5) k.shine(tx - 1, ty - 2);
        }
      };
      const string = () => {
        for (const [tx, ty] of tips) k.line(tx, ty - 1, rear[0] + vx * 3, rear[1] + vy * 3 - 1, '#efe6c8');
      };
      const back = vy < 0;
      if (back) bow();
      // Schaft und Bolzen
      k.thick(rear[0], rear[1], front[0], front[1], 4, wood[2]);
      k.line(rear[0], rear[1] - 1, front[0], front[1] - 1, wood[1]);
      const bolt0 = [rear[0] + vx * 3, rear[1] + vy * 3 - 2];
      const bolt1 = [front[0] + vx * 5, front[1] + vy * 5 - 2];
      k.line(bolt0[0], bolt0[1], bolt1[0], bolt1[1], MAT.woodDark[0]);
      k.rect(bolt1[0] - 1, bolt1[1] - 1, 2, 2, L >= 5 ? MAT.gold[1] : MAT.metal[0]);
      string();
      if (!back) bow();
    },
  },
};
