/**
 * Geräte (Prompt 14): Katapult (fahrbares Gerät mit 2 Kobold-Gehilfen, ab
 * St. 3 mit Gegengewicht) und Bombenballon (Ballon mit Bomben-Korb, ab
 * St. 3 grösser mit schweren Bomben).
 */
import { MAT } from '../palette.js';
import { CLOTH, KOBOLD_SKIN } from './rig.js';
import { biped } from './biped.js';

/** @typedef {import('./rig.js').Rig} Rig */
/** @typedef {import('./rig.js').P3} P3 */
/** @typedef {import('./biped.js').Pose} Pose */
/** @typedef {import('./infantry.js').Look} Look */

const BOMB = Object.freeze(['#6a6a74', '#45454e', '#2e2e35', '#1a1a1f']);

/**
 * Holz und Beschläge des Katapults je Stufe.
 * @param {number} L
 */
function catMats(L) {
  const wood = L >= 4 ? MAT.woodDark : MAT.wood;
  const fit = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : L >= 2 ? MAT.metal : MAT.rope;
  return { wood, fit };
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function katapult(g, pose, o) {
  const { wood, fit } = catMats(o.L);
  // Kobold-Gehilfen hinten (schieben bzw. jubeln beim Schuss)
  const crewPose = pose.atk >= 0 || pose.die >= 0 ? { ...pose, stride: 0, liftSide: 0 } : pose;
  for (const side of [-1, 1]) {
    const b = biped(g, crewPose, { hipW: 0.8, leg: 3, torso: 3, sw: 1.6, depth: 1.1, headR: 2,
      skin: KOBOLD_SKIN, body: o.armor, legs: CLOTH.pants, at: [-9.5, side * 2.6] });
    for (const s2 of [-1, 1]) g.px1([b.headFw - 0.5, b.oy + s2 * 2.6, b.head + 0.8], KOBOLD_SKIN[1], 0.25);
    g.px1([b.ox, b.oy, b.top - 0.8], o.team[1], 0.4);
  }
  // Räder (dunkel, Speiche dreht sich beim Fahren)
  const spin = (pose.anim === 'walk' ? pose.frame : 0) * (Math.PI / 4);
  for (const fw of [-4.5, 4.5]) {
    for (const side of [-1, 1]) {
      g.disc([fw, side * 4.4, 2.3], 0, side, 2.3, MAT.woodDark[3], MAT.woodDark[3], 0);
      g.disc([fw, side * 4.5, 2.3], 0, side, 1.5, MAT.woodDark[1], MAT.woodDark[2], 0.01 * side);
      g.px1([fw + Math.cos(spin) * 1.4, side * 4.7, 2.3 + Math.sin(spin) * 1.4], MAT.woodDark[3], 0.02 * side);
      g.px1([fw, side * 4.8, 2.3], fit[1], 0.03 * side);
    }
  }
  // Rahmen aus zwei Längsbalken und Querbalken, A-Böcke, Achse
  for (const side of [-1, 1]) g.cube(0, side * 3.2, 3.5, 6.8, 0.7, 1.5, wood, 0.02 * side);
  for (const fw of [-5.5, 5.5]) g.cube(fw, 0, 3.5, 0.7, 3.2, 1.3, wood, 0.01);
  for (const side of [-1, 1]) {
    g.limb([-3.5, side * 3, 5], [-1, side * 2.6, 11], 2, wood[2], 0.05 * side);
    g.limb([1.5, side * 3, 5], [-1, side * 2.6, 11], 2, wood[1], 0.06 * side);
    g.px1([-1, side * 2.9, 11], fit[0], 0.07 * side);
  }
  g.limb([-1, -3, 11], [-1, 3, 11], 1, fit[2], 0.1);
  for (const fw of [-6.5, 6.5]) g.px1([fw, 3.9, 4.5], fit[0], 0.2);
  // Wurfarm je Angriffsbild, Becher mit Stein
  /** @type {P3} */
  const pivot = [-1, 0, 11];
  /** @type {P3} */
  let end = [-7.5, 0, 7.5];
  if (pose.atk === 0) end = [-8, 0, 6.2];
  else if (pose.atk === 1) end = [3, 0, 18];
  else if (pose.atk === 2) end = [-2.5, 0, 17.5];
  const long = o.L >= 3 ? 1.15 : 1;
  end = [pivot[0] + (end[0] - pivot[0]) * long, 0, pivot[2] + (end[2] - pivot[2]) * long];
  g.limb(pivot, end, 2, wood[0], 0.15);
  if (o.L >= 3) {
    // Gegengewicht am kurzen Ende
    const c = /** @type {P3} */ ([pivot[0] - (end[0] - pivot[0]) * 0.3, 0, pivot[2] - (end[2] - pivot[2]) * 0.3 - 1.5]);
    g.cube(c[0], 0, c[2], 1.8, 2, 3, o.L >= 4 ? MAT.darkMetal : MAT.stone, 0.12);
  }
  g.cube(end[0], 0, end[2] - 0.8, 1.8, 2, 1.8, fit, 0.16);
  if (pose.atk !== 1 && pose.atk !== 2) g.ball(end[0], 0, end[2] + 1.8, o.L >= 3 ? 2.2 : 1.8, MAT.fieldstone, 0.17);
  // Wimpel in Spielerfarbe
  const wave = pose.anim === 'walk' ? pose.frame % 2 : 0;
  g.limb([-6, -3.4, 5], [-6, -3.4, 16], 1, MAT.woodDark[2], -0.1);
  g.plate([[-6, -3.4, 16], [-10, -3.4, 15 - wave], [-6, -3.4, 13]], o.team[1], o.team[2], [0, -1], -0.09);
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function bombenballon(g, pose, o) {
  const L = o.L;
  const big = L >= 3;
  const pop = pose.die >= 0 ? pose.die + 1 : 0;
  const r = (big ? 9.5 : 8.5) - pop * 2.2;
  const ez = (big ? 18 : 17) - pop * 2.5;
  const basket = L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : L >= 2 ? MAT.woodDark : MAT.wood;
  const cloth = L >= 4 ? ['#a7a2b5', '#837e94', '#635e75', '#433f52'] : MAT.canvas;
  // Korb mit Bomben
  g.cube(0, 0, 0, 2.8, 2.8, 4, basket);
  if (L >= 2) g.cube(0, 0, 3, 2.9, 2.9, 1, L >= 4 ? MAT.metal : MAT.rope, 0.01);
  const bombR = big ? 1.6 : 1.2;
  for (const [fw, rt] of [[-1, -1], [1, 0.5], [-0.5, 1.4]]) g.ball(fw, rt, 4.6, bombR, BOMB, 0.02);
  if (big) g.px1([1, 0.5, 6.5], MAT.fire[1], 0.05);
  // Bombe fällt (Angriff)
  if (pose.atk === 0) g.ball(0, 0, -0.5, bombR, BOMB, 0.1);
  if (pose.atk === 1) g.ball(0, 0, -4, bombR, BOMB, 0.1);
  // Seile zum Ballon
  for (const [fw, rt] of [[-2.6, -2.6], [2.6, -2.6], [2.6, 2.6], [-2.6, 2.6]]) {
    g.limb([fw, rt, 4], [fw * 1.15, rt * 1.15, ez - r + 1.5], 1, MAT.rope[2], fw + rt > 0 ? 0.3 : -3);
  }
  // Brenner
  g.px1([0, 0, ez - r], pose.frame % 2 ? MAT.fire[0] : MAT.fire[1], -2);
  // Hülle mit Streifen in Spielerfarbe, Ring und Krone je Stufe
  const q = g.p(0, 0, ez);
  const rr = Math.max(2, r * g.scale);
  g.add(q.d - 2.5, () => {
    const k = g.k;
    k.ellipse(q.x, q.y, rr, rr * 0.95, cloth[2]);
    k.ellipse(q.x - 0.6, q.y - 0.6, rr - 1, rr * 0.95 - 1, cloth[1]);
    for (const dx of [-Math.round(rr * 0.5), 0, Math.round(rr * 0.5)]) {
      const half = Math.sqrt(Math.max(0, rr * rr - dx * dx)) * 0.92;
      k.rect(q.x + dx - (dx === 0 ? 1 : 0), q.y - half + 1, dx === 0 ? 2 : 1, 2 * half - 2, o.team[dx > 0 ? 2 : 1]);
    }
    k.rect(q.x - rr * 0.55, q.y - rr * 0.6, 2, 2, cloth[0]);
    if (L === 1) k.rect(q.x + rr * 0.3, q.y + rr * 0.2, 2, 2, MAT.fur[1]);
    if (L >= 2) k.rect(q.x - rr * 0.6, q.y + rr * 0.7, Math.round(rr * 1.2), 1, (L >= 5 ? MAT.gold : L >= 4 ? MAT.darkMetal : MAT.metal)[1]);
    if (L >= 3 && !pop) {
      const crown = L >= 5 ? MAT.gold : basket;
      k.rect(q.x - 1, q.y - rr - 2, 2, 2, crown[1]);
      k.px(q.x, q.y - rr - 3, crown[0]);
    }
  });
}
