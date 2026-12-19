/**
 * Mauern (Prompt 13, SPEC 6): 5 Stufen, Autotiling mit 16 Formen.
 *   1 Holzpalisade · 2 grauer Feldstein · 3 behauene Blöcke mit Eisenbändern ·
 *   4 dunkler Basalt mit Zinnen · 5 goldverzierter Stein mit leuchtenden Runen
 *
 * Jede Mauer schaut auf ihre 4 Nachbarn (N = y−1, O = x+1, S = y+1, W = x−1)
 * und bildet daraus eine Bitmaske (N 1, O 2, S 4, W 8) → 16 Formen. Zu jedem
 * Nachbarn läuft ein Arm bis an den Feldrand, dort trifft er den Arm des
 * Nachbarn. Der Arm wird immer im Stil der TIEFEREN Stufe gezeichnet
 * (min(eigene, Nachbar)), damit sich beide Hälften nahtlos treffen.
 *
 * Koordinaten u (Feld-x) und v (Feld-y) in 1/16 Feld; Bildschirm:
 * x = u − v, y = (u + v) / 2 − z.
 */
import { MAT, OUTLINE } from '../palette.js';

/** Bits der Nachbarn. */
export const WALL_BIT = Object.freeze({ n: 1, e: 2, s: 4, w: 8 });
/** Halbe Dicke von Arm und Pfosten (1/16 Feld). */
const ARM_T = 3;
const POST_T = 4;
/** Höhe der Arme je Stufe; der Pfosten ist 3 Pixel höher. */
const WALL_H = Object.freeze([0, 9, 8, 9, 10, 11]);

/** Sprite-Höhe über dem Bodenmittelpunkt (für den Cache). */
export const WALL_TOP = 26;

/**
 * Bitmaske aus Nachbarn.
 * @param {(dx: number, dy: number) => boolean} has Nachbar-Mauer vorhanden?
 * @returns {number} 0..15
 */
export function wallMask(has) {
  return (has(0, -1) ? WALL_BIT.n : 0) | (has(1, 0) ? WALL_BIT.e : 0)
    | (has(0, 1) ? WALL_BIT.s : 0) | (has(-1, 0) ? WALL_BIT.w : 0);
}

/**
 * Stufe jedes Arms: tiefere der beiden Stufen, 0 = kein Arm.
 * @param {number} level eigene Stufe
 * @param {{n: number, e: number, s: number, w: number}} nb Stufen der Nachbarn (0 = keiner)
 * @returns {{n: number, e: number, s: number, w: number}}
 */
export function armLevels(level, nb) {
  return {
    n: nb.n ? Math.min(level, nb.n) : 0,
    e: nb.e ? Math.min(level, nb.e) : 0,
    s: nb.s ? Math.min(level, nb.s) : 0,
    w: nb.w ? Math.min(level, nb.w) : 0,
  };
}

/** Material je Stufe. @param {number} L */
function wallMat(L) {
  return [MAT.wood, MAT.wood, MAT.fieldstone, MAT.stone, MAT.basalt, MAT.stone][L];
}

/** @param {number} u @param {number} v @param {number} z @returns {[number, number]} */
function P(u, v, z) {
  return [u - v, (u + v) / 2 - z];
}

/**
 * Prisma über dem Rechteck [u0,u1]×[v0,v1], Unterkante z, Höhe h, mit Umriss.
 * open: Seiten, an denen ein Nachbar anschliesst (dort keine Umrisslinie).
 * @param {import('./kit.js').Kit} k
 * @param {number} u0 @param {number} u1 @param {number} v0 @param {number} v1
 * @param {number} z @param {number} h @param {readonly string[]} t
 * @param {{n?: boolean, e?: boolean, s?: boolean, w?: boolean}} [open]
 */
export function prism(k, u0, u1, v0, v1, z, h, t, open = {}) {
  const T = z + h;
  const p = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ zz) => P(u, v, zz);
  k.poly([p(u0, v1, z), p(u1, v1, z), p(u1, v1, T), p(u0, v1, T)], t[1]); // +v Fläche (links, hell)
  k.poly([p(u1, v0, z), p(u1, v1, z), p(u1, v1, T), p(u1, v0, T)], t[2]); // +u Fläche (rechts, dunkel)
  k.poly([p(u0, v0, T), p(u1, v0, T), p(u1, v1, T), p(u0, v1, T)], t[0]);
  const L = (/** @type {[number, number]} */ a, /** @type {[number, number]} */ b, /** @type {string} */ c) =>
    k.line(a[0], a[1], b[0], b[1], c);
  const At = p(u0, v0, T); const Bt = p(u1, v0, T); const Ct = p(u1, v1, T); const Dt = p(u0, v1, T);
  const Bb = p(u1, v0, z); const Cb = p(u1, v1, z); const Db = p(u0, v1, z);
  // Vordere Ecke (Innenkante) und Silhouette; offene Seiten ohne Linie,
  // dort setzt der Nachbar die Mauer fort.
  if (!open.e && !open.s) L(Ct, [Cb[0], Cb[1] - 1], t[3]);
  if (!open.n) L(At, Bt, OUTLINE);
  if (!open.n && !open.e) L(Bt, Bb, OUTLINE);
  if (!open.e) L(Bb, Cb, OUTLINE);
  if (!open.s) L(Cb, Db, OUTLINE);
  if (!open.s && !open.w) L(Db, Dt, OUTLINE);
  if (!open.w) L(Dt, At, OUTLINE);
}

/**
 * Oberflächen-Muster eines Mauerstücks je Stufe (Fugen, Bretter, Bänder).
 * @param {import('./kit.js').Kit} k
 * @param {number} L
 * @param {number} u0 @param {number} u1 @param {number} v0 @param {number} v1 @param {number} h
 * @param {'u' | 'v' | 'post'} axis Verlauf (für Palisaden-Spitzen)
 */
function texture(k, L, u0, u1, v0, v1, h, axis) {
  const t = wallMat(L);
  // Punkte auf der linken (+v) und rechten (+u) Fläche
  const left = (/** @type {number} */ u, /** @type {number} */ z) => P(u, v1, z);
  const right = (/** @type {number} */ v, /** @type {number} */ z) => P(u1, v, z);
  if (L === 1) {
    // Pfähle: senkrechte Fugen und Spitzen oben
    for (let u = u0 + 2; u < u1; u += 3) { const a = left(u, 1); const b = left(u, h - 1); k.line(a[0], a[1], b[0], b[1], t[3]); }
    for (let v = v0 + 2; v < v1; v += 3) { const a = right(v, 1); const b = right(v, h - 1); k.line(a[0], a[1], b[0], b[1], t[3]); }
    /** @type {Array<[number, number]>} */
    const tips = [];
    for (let u = u0 + 1; u < u1; u += 3) { const a = P(u, v1 - 1, h); tips.push(a); }
    for (let v = v0 + 1; v < v1; v += 3) { const a = P(u1 - 1, v, h); tips.push(a); }
    for (const [x, y] of tips) { k.px(x, y - 1, t[0]); k.px(x, y - 2, t[1]); k.px(x, y - 3, OUTLINE); }
    const r = left((u0 + u1) / 2, h * 0.6);
    k.line(r[0] - 3, r[1] + 1, r[0] + 3, r[1] - 2, MAT.rope[2]);
    return;
  }
  if (L === 2) {
    // Feldsteine: unregelmässige helle und dunkle Flecken
    let s = 7;
    for (let u = u0 + 1; u < u1 - 1; u += 3) {
      for (let z = 2; z < h - 1; z += 3) {
        s = (s * 37 + 11) % 97;
        const [x, y] = left(u + (s % 2), z + (s % 3) - 1);
        k.px(x, y, s % 3 === 0 ? t[0] : t[3]);
        k.px(x + 1, y, s % 3 === 0 ? t[0] : t[3]);
      }
    }
    for (let v = v0 + 1; v < v1 - 1; v += 3) {
      for (let z = 2; z < h - 1; z += 3) {
        s = (s * 37 + 11) % 97;
        const [x, y] = right(v + (s % 2), z + (s % 3) - 1);
        k.px(x, y, t[3]);
      }
    }
    return;
  }
  // Stufe 3–5: Lagerfugen
  for (let z = 4; z < h - 1; z += 4) {
    const a = left(u0, z); const b = left(u1, z); k.line(a[0], a[1], b[0], b[1], t[3]);
    const c = right(v0, z); const d = right(v1, z); k.line(c[0], c[1], d[0], d[1], t[3]);
  }
  if (L === 3) {
    // Eisenband
    const a = left(u0, h - 3); const b = left(u1, h - 3); k.line(a[0], a[1], b[0], b[1], MAT.darkMetal[1]);
    const c = right(v0, h - 3); const d = right(v1, h - 3); k.line(c[0], c[1], d[0], d[1], MAT.darkMetal[2]);
    for (let u = u0 + 3; u < u1; u += 5) { const [x, y] = left(u, h - 3); k.px(x, y, MAT.metal[0]); }
  }
  if (L === 5) {
    // Goldkante oben
    const a = P(u0, v1, h); const b = P(u1, v1, h); k.line(a[0], a[1], b[0], b[1], MAT.gold[1]);
    const c = P(u1, v0, h); const d = P(u1, v1, h); k.line(c[0], c[1], d[0], d[1], MAT.gold[2]);
  }
}

/**
 * Zinnen (Stufe 4) auf einem Stück.
 * @param {import('./kit.js').Kit} k
 * @param {number} u0 @param {number} u1 @param {number} v0 @param {number} v1 @param {number} h
 * @param {'u' | 'v'} axis
 */
function merlons(k, u0, u1, v0, v1, h, axis) {
  const t = MAT.basalt;
  if (axis === 'u') {
    for (let u = u0 + 1; u + 2 <= u1; u += 4) prism(k, u, u + 2, v0, v1, h, 2, t);
  } else {
    for (let v = v0 + 1; v + 2 <= v1; v += 4) prism(k, u0, u1, v, v + 2, h, 2, t);
  }
}

/**
 * Zeichnet ein Mauerfeld.
 * @param {import('./kit.js').Kit} k
 * @param {number} L eigene Stufe
 * @param {{n: number, e: number, s: number, w: number}} arms Arm-Stufen (0 = keiner)
 * @param {number} dmg 0 heil, 1 Risse (<50 %), 2 fehlende Steine (<25 %)
 */
export function drawWall(k, L, arms, dmg) {
  const H = WALL_H[L];
  /** @param {'n'|'e'|'s'|'w'} d */
  const arm = (d) => {
    const AL = arms[d];
    if (!AL) return;
    const h = WALL_H[AL];
    const t = wallMat(AL);
    // Arm reicht vom Pfosten bis an den Feldrand (±8)
    const box = {
      n: [-ARM_T, ARM_T, -8, -POST_T], e: [POST_T, 8, -ARM_T, ARM_T],
      s: [-ARM_T, ARM_T, POST_T, 8], w: [-8, -POST_T, -ARM_T, ARM_T],
    }[d];
    prism(k, box[0], box[1], box[2], box[3], 0, h, t, { [d]: true });
    texture(k, AL, box[0], box[1], box[2], box[3], h, d === 'e' || d === 'w' ? 'u' : 'v');
    if (AL === 4) merlons(k, box[0], box[1], box[2], box[3], h, d === 'e' || d === 'w' ? 'u' : 'v');
  };
  // Hintere Arme zuerst, dann Pfosten, dann vordere
  arm('n');
  arm('w');
  const ph = H + 3;
  const pt = POST_T;
  prism(k, -pt, pt, -pt, pt, 0, ph, wallMat(L));
  texture(k, L, -pt, pt, -pt, pt, ph, 'post');
  if (L === 4) {
    for (const [u, v] of [[-pt, -pt], [pt - 2, -pt], [-pt, pt - 2], [pt - 2, pt - 2]]) prism(k, u, u + 2, v, v + 2, ph, 2, MAT.basalt);
  }
  if (L === 5) {
    const [x, y] = P(0, 0, ph);
    k.px(x, y - 1, MAT.gold[0]);
    k.px(x - 1, y, MAT.gold[1]);
    k.px(x + 1, y, MAT.gold[2]);
    k.shine(x, y - 1);
  }
  arm('e');
  arm('s');
  if (dmg >= 1) cracks(k, pt, ph, dmg);
}

/**
 * Risse und (bei dmg 2) herausgebrochene Steine am Pfosten und Schutt am Fuss.
 * @param {import('./kit.js').Kit} k @param {number} pt @param {number} ph @param {number} dmg
 */
function cracks(k, pt, ph, dmg) {
  const c = '#2a221c';
  // Zickzack auf der linken und rechten Fläche des Pfostens
  const [ax, ay] = P(-1, pt, ph - 1);
  k.line(ax, ay, ax - 1, ay + 3, c);
  k.line(ax - 1, ay + 3, ax + 1, ay + 6, c);
  k.line(ax + 1, ay + 6, ax, ay + 9, c);
  const [bx, by] = P(pt, 1, ph - 2);
  k.line(bx, by, bx + 2, by + 3, c);
  k.line(bx + 2, by + 3, bx + 1, by + 6, c);
  if (dmg < 2) return;
  // Fehlende Steine: Kerben oben (durchsichtig) und Brocken am Boden
  const ctx = k.ctx;
  const [tx, ty] = P(0, 0, ph);
  ctx.clearRect(Math.round(k.gx + tx - 3), Math.round(k.gy + ty - 2), 3, 4);
  ctx.clearRect(Math.round(k.gx + tx + 2), Math.round(k.gy + ty + 1), 2, 3);
  const [lx, ly] = P(-2, pt, 4);
  k.rect(lx - 2, ly - 2, 3, 3, '#3a2f27');
  for (const [u, v, col] of [[pt + 2, 2, MAT.fieldstone[1]], [-1, pt + 3, MAT.fieldstone[2]], [pt + 1, pt + 1, MAT.fieldstone[0]]]) {
    const [x, y] = P(u, v, 0);
    k.rect(x - 1, y - 1, 2, 2, /** @type {string} */ (col));
    k.px(x - 1, y + 1, OUTLINE);
  }
}

/**
 * Leuchtende Runen (Stufe 5), eigene Schicht für das langsame Pulsieren.
 * @param {import('./kit.js').Kit} k
 * @param {number} L
 * @param {{n: number, e: number, s: number, w: number}} arms
 */
export function drawWallRunes(k, L, arms) {
  const col = '#8ff4ff';
  const rune = (/** @type {number} */ x, /** @type {number} */ y) => {
    k.px(x, y, col); k.px(x, y + 1, col); k.px(x, y + 2, col);
    k.px(x + 1, y + 1, '#d8fdff'); k.px(x - 1, y, col);
  };
  if (L === 5) {
    const [x, y] = P(0, POST_T, WALL_H[5] - 2);
    rune(x - 1, y);
    const [x2, y2] = P(POST_T, 0, WALL_H[5] - 3);
    rune(x2 + 1, y2);
  }
  if (arms.e === 5) { const [x, y] = P(6.5, ARM_T, WALL_H[5] - 5); rune(x, y); }
  if (arms.s === 5) { const [x, y] = P(ARM_T, 6.5, WALL_H[5] - 5); rune(x, y); }
}

/**
 * Trümmer einer zerstörten Mauer (bleiben 2 s liegen).
 * @param {import('./kit.js').Kit} k @param {number} L
 */
export function drawWallRubble(k, L) {
  const t = wallMat(L);
  const pieces = [[-4, -2, 3], [2, -3, 2], [-1, 2, 3], [4, 2, 2], [-5, 3, 2], [1, -1, 2]];
  for (const [u, v, s] of pieces) {
    const [x, y] = P(u, v, 0);
    k.rect(x - s, y - s, 2 * s, s + 1, t[1]);
    k.rect(x, y - s, s, s + 1, t[2]);
    k.rect(x - s, y - s, 2 * s, 1, t[0]);
  }
}
