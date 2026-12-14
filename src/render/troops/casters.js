/**
 * Fernkämpfer und Zauberer (Prompt 14): Bogenschütze (schlank mit Kapuze,
 * Kurzbogen → Langbogen), Magier (Spitzhut, Stab mit grösserem Kristall ab
 * St. 3), Heiler (Fee mit Flügeln, Zauberstab → Sternenstab).
 */
import { MAT } from '../palette.js';
import { CLOTH, SKIN } from './rig.js';
import { along, biped, weaponDir } from './biped.js';

/** @typedef {import('./rig.js').Rig} Rig */
/** @typedef {import('./rig.js').P3} P3 */
/** @typedef {import('./biped.js').Pose} Pose */
/** @typedef {import('./infantry.js').Look} Look */

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function bogenschuetze(g, pose, o) {
  const s = { hipW: 1.2, leg: 6, torso: 6, sw: 2.4, depth: 1.5, headR: 2.8, skin: SKIN, body: o.armor,
    legs: CLOTH.pants, sleeve: CLOTH.hood };
  const b = biped(g, pose, s);
  // Kapuze (Spitze hinten) mit offenem Gesicht vorne
  g.ball(b.headFw - 0.5, b.oy, b.head + 0.5, s.headR + 0.6, CLOTH.hood, 0.22);
  g.ball(b.headFw - 2.6, b.oy, b.head + 2.2, 1.3, CLOTH.hood, 0.21);
  g.ball(b.headFw + 1.4, b.oy, b.head - 0.3, 1.8, SKIN, 0.3);
  g.eyes(b.head, s.headR, undefined, b.headFw + 0.4);
  // Köcher mit Federn in Spielerfarbe
  const qx = b.ox - 2;
  g.limb([qx, b.oy + 0.8, b.top - 4], [qx - 0.8, b.oy + 0.8, b.top + 1.5], 2, MAT.woodDark[1], -0.3);
  g.px1([qx - 1, b.oy + 0.4, b.top + 2.5], o.team[0], -0.25);
  g.px1([qx - 0.6, b.oy + 1.4, b.top + 2.5], o.team[1], -0.25);
  // Bogen in der linken Hand, nach vorne gestreckt
  const long = o.L >= 3;
  /** @type {P3} */
  const grip = [b.ox + 2.5, b.oy - 1.5, b.top - 2.5];
  g.limb([b.ox, b.oy - s.sw - 0.6, b.top - 1], grip, 1, CLOTH.hood[1], 0.1);
  const pull = pose.atk === 0 ? 2.5 : 0;
  const wood = o.L >= 5 ? MAT.gold[2] : o.L >= 4 ? MAT.darkMetal[1] : MAT.wood[2];
  g.bow(grip, long ? 13 : 8, long ? 1.6 : 2, pull, wood, '#f3ecd6');
  if (pose.atk === 0) {
    g.limb([grip[0] - pull, grip[1], grip[2]], [grip[0] + 3, grip[1], grip[2]], 1, MAT.bone[1], 0.25);
  }
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function magier(g, pose, o) {
  const s = { hipW: 1.3, leg: 6, torso: 5.5, sw: 2.8, depth: 1.8, headR: 2.8, skin: SKIN, body: CLOTH.robe,
    legs: CLOTH.robe, robe: true };
  const b = biped(g, pose, s);
  // Schulterstücke und Gürtel in Rüstung je Stufe
  for (const side of [-1, 1]) g.ball(b.ox, b.oy + side * 2.6, b.top - 0.6, 1.4, o.armor, 0.15);
  g.cube(b.ox, b.oy, s.leg - 0.5, s.depth + 0.5, s.sw + 0.3, 1, o.armor, 0.05);
  // Bart
  g.ball(b.headFw + 1.6, b.oy, b.head - 1.9, 1.6, MAT.bone, 0.3);
  // Spitzhut: Krempe, Band in Spielerfarbe, Kegel mit Spitze nach hinten
  const hz = b.head + 1.8;
  g.oval(b.headFw, b.oy, hz, 5, 2, CLOTH.robe[2], 0.35);
  const base = g.p(b.headFw, b.oy, hz);
  const tipFw = pose.anim === 'walk' ? -2.5 - (pose.frame % 2) * 0.5 : -2.2;
  const tip = g.p(b.headFw + tipFw, b.oy, hz + 8.5);
  const hat = o.L >= 5 ? MAT.gold : CLOTH.robe;
  g.add(base.d + 0.4, () => {
    g.k.poly([[base.x - 3.5, base.y], [base.x, base.y + 0.5], [tip.x, tip.y]], hat[1]);
    g.k.poly([[base.x, base.y + 0.5], [base.x + 3.5, base.y], [tip.x, tip.y]], hat[2]);
    g.k.rect(base.x - 3, base.y - 1, 6, 1, o.team[1]);
  });
  // Stab mit Kristall (ab St. 3 grösser, leuchtend)
  const big = o.L >= 3;
  const d = pose.atk >= 0 ? weaponDir(pose) : /** @type {P3} */ ([0.1, 0, 1]);
  const foot = along(b.rHand, d, -4);
  const top = along(b.rHand, d, big ? 8 : 7);
  g.limb(foot, top, 1, o.L >= 4 ? MAT.darkMetal[1] : MAT.woodDark[1], 0.5);
  const crystal = pose.atk === 1 ? ['#ffffff', '#e8deff', '#cbb8ff', '#8f7cf2'] : MAT.energy;
  g.ball(top[0], top[1], top[2] + (big ? 1.5 : 0.8), big ? 2.2 : 1.2, crystal, 0.55);
  if (big) g.px1([top[0], top[1], top[2] + 2.4], '#ffffff', 0.6);
}

/** @param {Rig} g @param {Pose} pose @param {Look} o */
export function heiler(g, pose, o) {
  const s = { hipW: 0.9, leg: 4, torso: 4.5, sw: 2, depth: 1.3, headR: 2.6, skin: SKIN, body: CLOTH.dress,
    legs: CLOTH.dress, robe: true };
  const b = biped(g, pose, s);
  // Haar und Schärpe in Spielerfarbe
  g.ball(b.headFw - 0.6, b.oy, b.head + 0.9, s.headR + 0.2, CLOTH.hair, 0.18);
  g.ball(b.headFw + 1.2, b.oy, b.head - 0.3, 1.7, SKIN, 0.3);
  g.eyes(b.head, s.headR, '#3a2a6a', b.headFw + 0.4);
  g.cube(b.ox, b.oy, b.top - 3, s.depth + 0.3, s.sw + 0.25, 1.2, o.team, 0.2);
  if (o.L >= 4) g.oval(b.headFw - 0.4, b.oy, b.head + 4.2, 2.5, 0.8, o.L >= 5 ? MAT.gold[0] : '#e8f4ff', 0.3);
  // Flügel: schlagen je Bild, Ränder in Rüstungsfarbe ab St. 2
  const up = 2.5 + pose.flap * 2;
  const wing = ['#f2fbff', '#d6f1ff', '#b0dcf2', '#7fb6d6'];
  for (const side of [-1, 1]) {
    /** @type {P3[]} */
    const pts = [[b.ox - 1.4, b.oy + side * 0.8, b.top - 0.5], [b.ox - 3, b.oy + side * 7, b.top + up + 2],
      [b.ox - 3.5, b.oy + side * 6, b.top - 3 + up / 2], [b.ox - 2, b.oy + side * 2, b.top - 3]];
    g.plate(pts, wing[1], wing[2], [-0.3, side], -0.6);
    if (o.L >= 2) g.limb(pts[0], pts[1], 1, o.armor[1], -0.55);
  }
  // Zauberstab mit Stern (ab St. 3 langer Stab mit grossem Stern)
  const big = o.L >= 3;
  const d = pose.atk >= 0 ? weaponDir(pose) : /** @type {P3} */ ([0.3, 0, 0.95]);
  const tip = along(b.rHand, d, big ? 6 : 3.5);
  g.limb(along(b.rHand, d, big ? -2 : 0), tip, 1, big ? MAT.gold[2] : '#f6e7c8', 0.5);
  const star = pose.atk === 1 ? '#ffffff' : MAT.gold[0];
  g.px1(tip, star, 0.6);
  if (big) {
    for (const [a, c] of /** @type {Array<[P3, string]>} */ ([[[0, 0, 1.2], star], [[0, 0, -1.2], MAT.gold[1]],
      [[0, 1.2, 0], MAT.gold[1]], [[0, -1.2, 0], MAT.gold[1]]])) {
      g.px1([tip[0] + a[0], tip[1] + a[1], tip[2] + a[2]], c, 0.6);
    }
  }
}
