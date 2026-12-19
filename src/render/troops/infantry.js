/**
 * Fusstruppen (Prompt 14): Krieger, Plünderer, Sprengmeister, Schildträger.
 * Silhouetten: Krieger breit mit Rundschild · Plünderer klein mit Sack ·
 * Sprengmeister mit Fässchen auf dem Rücken · Schildträger gross mit Turmschild.
 * Ab Stufe 3 eine andere Waffe.
 */
import { MAT } from '../palette.js';
import { CLOTH, SKIN } from './rig.js';
import { along, biped, blade, bladeOf, helmet, scarf, weaponDir } from './biped.js';

/** @typedef {import('./rig.js').Rig} Rig */
/** @typedef {import('./biped.js').Pose} Pose */
/**
 * @typedef {object} Look
 * @property {number} L Forschungsstufe 1..5
 * @property {readonly string[]} armor Rüstungstöne
 * @property {readonly string[]} team Spielerfarbe
 */

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function krieger(g, pose, o) {
  const s = { hipW: 1.6, leg: 6, torso: 6, sw: 3.4, depth: 2, headR: 3.2, skin: SKIN, body: o.armor,
    legs: o.L >= 2 ? o.armor : CLOTH.pants };
  const b = biped(g, pose, s);
  helmet(g, b, s.headR, o.armor, o.L);
  scarf(g, b, s, o.team, pose);
  // Rundschild am linken Arm: Rand in Rüstung, Fläche in Spielerfarbe
  const c = /** @type {import('./rig.js').P3} */ ([b.lHand[0] + 0.8, b.lHand[1] - 0.8, b.lHand[2] + 1.5]);
  g.disc(c, 0.5, -1, 3.6, o.armor[2], MAT.woodDark[2], 0.6);
  g.disc([c[0] + 0.1, c[1] - 0.2, c[2]], 0.5, -1, 2.6, o.team[1], MAT.woodDark[1], 0.62);
  g.disc([c[0] + 0.2, c[1] - 0.3, c[2]], 0.5, -1, 0.9, o.armor[0], MAT.woodDark[1], 0.64);
  // Kurzschwert → Breitschwert (ab St. 3)
  blade(g, b.rHand, pose, o.L >= 3 ? 8 : 5, o.L >= 3 ? 2 : 1, bladeOf(o.L));
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function pluenderer(g, pose, o) {
  const s = { hipW: 1.3, leg: 5, torso: 5, sw: 2.6, depth: 1.6, headR: 2.8, skin: SKIN, body: o.armor,
    legs: CLOTH.pants };
  const b = biped(g, pose, s);
  // Kopftuch in Spielerfarbe, Augenbinde
  g.ball(b.headFw - 0.3, b.oy, b.head + 1, s.headR + 0.1, o.team, 0.25);
  g.limb([b.headFw - 2.6, b.oy, b.head + 1], [b.headFw - 4, b.oy + 1, b.head - 0.5], 1, o.team[2], -0.3);
  g.eyes(b.head, s.headR, '#101010', b.headFw);
  // Grosser Beutesack auf dem Rücken (mit Münzen ab St. 4)
  g.ball(b.ox - 3.2, b.oy, b.top - 0.5, 3.8, MAT.canvas, -0.2);
  g.limb([b.ox - 3, b.oy - 1, b.top + 3], [b.ox - 2.4, b.oy + 0.5, b.top + 4.2], 2, MAT.rope[2], -0.1);
  if (o.L >= 4) g.px1([b.ox - 3.5, b.oy, b.top + 3.5], MAT.gold[1], 0.1);
  // Dolch → Krummsäbel
  if (o.L >= 3) {
    const d = weaponDir(pose);
    const mid = along(b.rHand, d, 3.5);
    g.limb(b.rHand, mid, 1, bladeOf(o.L)[1], 0.5);
    g.limb(mid, [mid[0] + d[0] * 2.5 - 0.8, mid[1], mid[2] + d[2] * 2.5 + 0.8], 1, bladeOf(o.L)[0], 0.5);
  } else {
    blade(g, b.rHand, pose, 3, 1, bladeOf(o.L));
  }
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function sprengmeister(g, pose, o) {
  const s = { hipW: 1.4, leg: 5, torso: 5.5, sw: 2.8, depth: 1.7, headR: 2.9, skin: SKIN, body: o.armor,
    legs: CLOTH.pants };
  const b = biped(g, pose, s);
  scarf(g, b, s, o.team, pose);
  // Schutzbrille
  g.limb([b.headFw + 1.5, b.oy - 2.2, b.head + 0.6], [b.headFw + 1.5, b.oy + 2.2, b.head + 0.6], 1, '#3b2a1a', 0.5);
  g.px1([b.headFw + 2.6, b.oy - 1, b.head + 0.6], '#bfe8ff', 0.55);
  g.px1([b.headFw + 2.6, b.oy + 1, b.head + 0.6], '#bfe8ff', 0.55);
  g.ball(b.headFw - 0.4, b.oy, b.head + 1.4, s.headR - 0.2, MAT.woodDark, 0.15);
  // Fässchen auf dem Rücken: ab St. 3 grösser mit Eisenbändern und Totenkopf
  const big = o.L >= 3;
  const kh = big ? 8 : 6;
  const kw = big ? 2.6 : 2.1;
  const kx = b.ox - 3.4;
  const kz = b.top - (big ? 6.5 : 5);
  g.cube(kx, b.oy, kz, 1.7, kw, kh, MAT.wood, -0.3);
  const band = big ? (o.L >= 5 ? MAT.gold : o.L >= 4 ? MAT.darkMetal : MAT.metal) : MAT.rope;
  for (const z of [1, kh - 2]) g.cube(kx, b.oy, kz + z, 1.8, kw + 0.15, 1, band, -0.28);
  if (big) g.px1([kx + 1.9, b.oy, kz + kh / 2], MAT.bone[0], -0.2);
  // Lunte mit Funken
  g.limb([kx, b.oy, kz + kh], [kx - 1, b.oy + 1, kz + kh + 2.5], 1, MAT.rope[3], -0.25);
  g.px1([kx - 1, b.oy + 1, kz + kh + 3], pose.frame % 2 ? MAT.fire[0] : MAT.fire[2], -0.2);
  // Fackel in der rechten Hand
  const d = weaponDir(pose);
  const tip = along(b.rHand, d, 3.5);
  g.limb(b.rHand, tip, 1, MAT.woodDark[1], 0.5);
  g.ball(tip[0], tip[1], tip[2] + 0.6, 1.2, MAT.fire, 0.55);
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function schildtraeger(g, pose, o) {
  const s = { hipW: 1.8, leg: 6.5, torso: 7, sw: 3.8, depth: 2.3, headR: 3.1, skin: SKIN, body: o.armor,
    legs: o.armor };
  const b = biped(g, pose, s);
  // Geschlossener Helm mit Federbusch in Spielerfarbe
  helmet(g, b, s.headR, o.armor, Math.max(2, o.L), o.team);
  // Streitkolben → Kriegshammer (ab St. 3)
  const d = weaponDir(pose);
  const len = o.L >= 3 ? 7 : 5;
  const tip = along(b.rHand, d, len);
  g.limb(b.rHand, tip, 1, MAT.woodDark[1], 0.5);
  if (o.L >= 3) {
    g.cube(tip[0], tip[1], tip[2] - 1.2, 1.3, 1.6, 2.6, o.L >= 5 ? MAT.gold : MAT.darkMetal, 0.55);
  } else {
    g.ball(tip[0], tip[1], tip[2], 1.6, MAT.metal, 0.55);
  }
  // Turmschild vor dem Körper (links vorne): Rand in Rüstung, Fläche in Spielerfarbe
  const sf = 3.2;
  const lift = pose.atk === 1 ? 1 : 0;
  /** @type {(w0: number, w1: number, z0: number, z1: number) => import('./rig.js').P3[]} */
  const rect = (w0, w1, z0, z1) => [[sf, w0, z0 + lift], [sf, w1, z0 + lift], [sf, w1, z1 + lift], [sf, w0, z1 + lift]];
  g.plate(rect(-5, 1.8, 0.5, 13.5), o.armor[2], MAT.woodDark[2], [1, 0], 0.8);
  g.plate(rect(-4, 0.8, 1.5, 12.5), o.team[1], MAT.woodDark[1], [1, 0], 0.82);
  g.plate(rect(-2, -1, 3, 11), o.team[0], MAT.woodDark[1], [1, 0], 0.84);
  if (o.L >= 4) g.plate(rect(-4, 0.8, 7, 8), o.L >= 5 ? MAT.gold[1] : o.armor[1], MAT.woodDark[2], [1, 0], 0.86);
}
