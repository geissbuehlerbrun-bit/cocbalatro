/**
 * Wesen (Prompt 14): Greif (Löwenleib, Adlerkopf, Flügel; ab St. 3
 * gepanzerte Krallen) und Steingolem aus Steinblöcken (ab St. 3
 * Stachelfäuste). Der Mini-Golem ist derselbe Golem in halber Grösse.
 */
import { MAT } from '../palette.js';

/** @typedef {import('./rig.js').Rig} Rig */
/** @typedef {import('./rig.js').P3} P3 */
/** @typedef {import('./biped.js').Pose} Pose */
/** @typedef {import('./infantry.js').Look} Look */

const LION = Object.freeze(['#f0cc84', '#d0a259', '#a7793d', '#735125']);
const FEATHER = Object.freeze(['#ffffff', '#e9e5da', '#c4bdae', '#8e877a']);
const BEAK = Object.freeze(['#ffe08a', '#f2b33d', '#c9862a', '#8a5a18']);

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function greif(g, pose, o) {
  const flap = pose.atk === 0 ? 1 : pose.flap;
  const lunge = pose.atk === 1 ? 1.8 : 0;
  // Schwanz mit Quaste
  g.limb([-5.5, 0, 6], [-9, 0, 9 - flap], 1, LION[2]);
  g.ball(-9.3, 0, 9.5 - flap, 1.2, LION, 0.05);
  // Beine (eingezogen im Flug), Krallen ab St. 3 gepanzert
  const claw = o.L >= 3 ? o.armor[0] : BEAK[2];
  for (const side of [-1, 1]) {
    const fwd = pose.stride * 0.3 * side;
    g.limb([-3.5, side * 1.6, 5], [-4.5 - fwd, side * 1.6, 1.5], 2, LION[2]);
    g.limb([2.5, side * 1.5, 6], [3.5 + fwd + lunge, side * 1.5, 1.5], 2, LION[1]);
    g.px1([4.5 + fwd + lunge, side * 1.5, 1.2], claw, 0.1);
  }
  // Leib: Löwe hinten, Federbrust vorne
  g.ball(-3.3, 0, 6.5, 3.3, LION);
  g.ball(-0.4, 0, 7.2, 3.6, LION, 0.01);
  g.ball(2.6, 0, 8.2, 3.2, FEATHER, 0.02);
  // Sattel/Brustpanzer je Stufe, Halstuch in Spielerfarbe
  g.cube(-1, 0, 10, 2, 2.5, 1.2, o.armor, 0.1);
  g.cube(3.6, 0, 9.4, 1.2, 2.4, 1.2, o.team, 0.15);
  g.limb([2.6, 1.6, 10], [-0.5, 2.6, 9 + flap], 2, o.team[1], -0.05);
  // Kopf mit Schnabel, Ohrbüscheln, Helm ab St. 2
  const hx = 5 + lunge;
  const hz = 11.8 - lunge * 0.6;
  g.ball(hx, 0, hz, 2.7, FEATHER, 0.2);
  g.limb([hx + 2, 0, hz - 0.2], [hx + 3.6, 0, hz - 1.2], 2, o.L >= 3 ? o.armor[1] : BEAK[1], 0.25);
  g.eyes(hz + 0.3, 2.7, '#1a1208', hx);
  for (const side of [-1, 1]) g.px1([hx - 1.3, side * 1.4, hz + 2.8], FEATHER[2], 0.21);
  if (o.L >= 2) g.ball(hx - 0.6, 0, hz + 1.3, 2.2, o.armor, 0.22);
  // Flügel schlagen
  for (const side of [-1, 1]) {
    /** @type {P3[]} */
    const pts = [[1.5, side * 2.4, 10], [-2.5, side * 12, 13 + flap * 5], [-6, side * 9, 9 + flap * 2.5],
      [-3.5, side * 2.6, 9]];
    g.plate(pts, FEATHER[1], FEATHER[2], [0, side], 0.05 * side);
    g.limb(pts[0], pts[1], 1, o.L >= 5 ? MAT.gold[1] : FEATHER[3], 0.06 * side);
  }
}

/**
 * Steingolem (auch Mini-Golem über scale). Sterben: Blöcke fallen auseinander.
 * @param {Rig} g @param {Pose} pose @param {Look} o
 */
export function steingolem(g, pose, o) {
  const L = o.L;
  const stone = L >= 4 ? MAT.basalt : L >= 2 ? MAT.stone : MAT.fieldstone;
  const band = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : L >= 3 ? ['#eef3fa', '#c3ccd9', '#939fb2', '#646f82'] : MAT.metal;
  const fall = pose.die >= 0 ? [1, 4, 8][pose.die] : 0;
  const bob = pose.bob;
  // Beine
  for (const side of [-1, 1]) {
    const fwd = side * pose.stride * 0.8;
    const lift = pose.liftSide === side ? 1.5 : 0;
    g.cube(fwd, side * 4, lift, 2.6, 2.4, 9 - fall * 0.5, stone);
  }
  const tz = 10 + bob - fall;
  g.cube(0, 0, 8 + bob - fall * 0.6, 3, 5.5, 3, stone);
  g.cube(0, 0, tz, 4.5, 8, 13, stone, 0.01);
  // Moos auf St. 1, Eisenbänder ab St. 2, Runen ab St. 4
  if (L === 1) g.cube(0, -3, tz + 13, 2, 3, 0.6, MAT.leaf, 0.02);
  if (L >= 2) g.cube(0, 0, tz + 4, 4.6, 8.1, 1.2, band, 0.02);
  if (L >= 4) {
    const rune = L >= 5 ? MAT.gold[0] : '#7fe8ff';
    for (const [rt, z] of [[-3, 8], [0, 10], [3, 7]]) g.px1([4.6, rt, tz + z], rune, 0.5);
  }
  // Kopf mit glühenden Augen
  const hz = tz + 13 - fall * 0.4;
  const hf = 1 + fall * 0.6;
  g.cube(hf, fall * 0.3, hz, 3, 3.2, 5, stone, 0.03);
  const eye = L >= 5 ? '#fff6c0' : L >= 4 ? '#7fe8ff' : '#ffc94a';
  if (pose.die < 1) g.eyes(hz + 2.8, 3.2, eye, hf + 0.4);
  // Arme und Fäuste (rechts schlägt zu)
  for (const side of [-1, 1]) {
    const swing = pose.anim === 'walk' ? -side * pose.stride * 0.8 : 0;
    /** @type {P3} */
    let fist = [swing + 0.5, side * 10.5, 6 + bob];
    if (side === 1 && pose.atk === 0) fist = [-1.5, 10, 22];
    else if (side === 1 && pose.atk === 1) fist = [6.5, 8.5, 7];
    else if (side === 1 && pose.atk === 2) fist = [3.5, 9.5, 11];
    if (fall) fist = [fist[0] + fall * 0.3, side * (10.5 + fall * 0.4), Math.max(0, 6 - fall)];
    const sh = /** @type {P3} */ ([0, side * 10, tz + 9]);
    const near = g.p(...sh).d > g.p(0, 0, tz).d;
    g.limb(sh, [fist[0], fist[1], fist[2] + 2], 4, near ? stone[1] : stone[2], 0.4 * side);
    g.cube(0, side * 9.6, tz + 9, 2.6, 2.4, 3.4, L >= 3 ? band : stone, 0.42 * side);
    g.cube(fist[0], fist[1], fist[2], 2.6, 2.6, 4, L >= 5 ? MAT.gold : stone, 0.45 * side);
    if (L >= 3) g.px1([fist[0] + 2.8, fist[1], fist[2] + 3.4], band[0], 0.46 * side);
  }
  // Wimpel in Spielerfarbe auf dem Rücken
  if (!fall) {
    g.limb([-4.4, -5, tz + 8], [-4.4, -5, tz + 21], 1, MAT.woodDark[1], -0.2);
    g.plate([[-4.4, -5, tz + 21], [-9.5, -5, tz + 19.5], [-4.4, -5, tz + 17]], o.team[1], o.team[2], [0, -1], -0.19);
  }
}
