/**
 * Zweibeiner-Gerüst und Posen für die Truppen-Pixel-Art (Prompt 14):
 * Beine, Rumpf, Arme, Kopf aus der Gliederpuppe (rig.js). Jede Truppe
 * legt Ausrüstung (Helm, Schild, Waffe, Sack …) an die Hände und den Rücken.
 *
 * Animationen: idle 2 Bilder (Atmen) · walk 4 (Schritt, Mitte, Schritt,
 * Mitte) · attack 3 (Ausholen, Schlag, Zurück) · die 3 (Treffer, Kippen,
 * Liegen; das Kippen macht die Puppe über tilt).
 */
import { MAT } from '../palette.js';

/** @typedef {import('./rig.js').Rig} Rig */
/** @typedef {import('./rig.js').P3} P3 */
/** @typedef {readonly string[]} Tones */

/**
 * @typedef {object} Pose
 * @property {'idle'|'walk'|'attack'|'die'} anim
 * @property {number} frame
 * @property {number} bob Rumpf hoch/runter
 * @property {number} stride Fuss rechts nach vorne (links entgegengesetzt)
 * @property {number} liftSide angehobener Fuss (-1 links, 1 rechts, 0 keiner)
 * @property {number} atk Angriffsbild 0..2, sonst -1
 * @property {number} die Sterbebild 0..2, sonst -1
 * @property {number} flap Flügel/Wiegen -1..1
 */

/**
 * Pose aus Animation und Bild.
 * @param {Pose['anim']} anim @param {number} frame
 * @returns {Pose}
 */
export function poseOf(anim, frame) {
  /** @type {Pose} */
  const p = { anim, frame, bob: 0, stride: 0, liftSide: 0, atk: -1, die: -1, flap: 0 };
  if (anim === 'idle') {
    p.bob = frame === 1 ? -0.6 : 0;
    p.flap = frame === 1 ? -1 : 1;
  } else if (anim === 'walk') {
    p.stride = [2, 0, -2, 0][frame];
    p.liftSide = [0, -1, 0, 1][frame];
    p.bob = frame % 2 === 1 ? 0.7 : 0;
    p.flap = [1, 0, -1, 0][frame];
  } else if (anim === 'attack') {
    p.atk = frame;
    p.flap = frame === 1 ? -1 : 1;
  } else {
    p.die = frame;
  }
  return p;
}

/**
 * Richtung der Waffe (Einheitsvektor fw, rt, up) je nach Angriffsbild.
 * @param {Pose} pose
 * @returns {P3}
 */
export function weaponDir(pose) {
  if (pose.atk === 0) return [-0.55, 0.1, 0.83];
  if (pose.atk === 1) return [0.95, 0, -0.3];
  if (pose.atk === 2) return [0.7, 0, 0.7];
  return [0.4, 0.55, 0.74];
}

/**
 * Punkt entlang einer Richtung.
 * @param {P3} a @param {P3} d @param {number} len
 * @returns {P3}
 */
export function along(a, d, len) {
  return [a[0] + d[0] * len, a[1] + d[1] * len, a[2] + d[2] * len];
}

/**
 * @typedef {object} BipedSpec
 * @property {number} hipW halber Abstand der Beine
 * @property {number} leg Hüfthöhe
 * @property {number} torso Rumpfhöhe
 * @property {number} sw halbe Schulterbreite
 * @property {number} depth halbe Rumpftiefe
 * @property {number} headR
 * @property {Tones} skin
 * @property {Tones} body Rumpf (Rüstung)
 * @property {Tones} legs
 * @property {Tones} [sleeve]
 * @property {string} [boots]
 * @property {boolean} [robe] Robe statt Beine
 * @property {[number, number]} [at] Versatz (vorne, rechts), z. B. Katapult-Kobolde
 */

/**
 * @typedef {object} Body
 * @property {number} top Schulterhöhe
 * @property {number} head Kopfmitte (up)
 * @property {number} headFw Kopfmitte (fw)
 * @property {P3} rHand
 * @property {P3} lHand
 * @property {number} ox @property {number} oy Versatz
 */

/**
 * Zeichnet einen Zweibeiner und gibt Hände und Kopf zurück.
 * Rechte Hand: Waffe (folgt dem Angriff), linke Hand: Schild/Bogen.
 * @param {Rig} g @param {Pose} pose @param {BipedSpec} s
 * @returns {Body}
 */
export function biped(g, pose, s) {
  const [ox, oy] = s.at ?? [0, 0];
  const hip = s.leg + pose.bob;
  const top = hip + s.torso;
  if (s.robe) {
    const sway = pose.stride * 0.25;
    g.cube(ox + sway, oy, 0, s.depth + 0.8, s.sw + 0.6, 3, s.body);
    g.cube(ox, oy, 2.5, s.depth + 0.4, s.sw + 0.2, hip - 2.5 + s.torso, s.body);
  } else {
    for (const side of [-1, 1]) {
      const fwd = side * pose.stride;
      const lift = pose.liftSide === side ? 1.5 : 0;
      /** @type {P3} */
      const hipP = [ox, oy + side * s.hipW, hip];
      /** @type {P3} */
      const foot = [ox + fwd, oy + side * s.hipW, lift];
      const near = g.p(...foot).d >= g.p(ox, oy, 0).d;
      g.limb(hipP, foot, 2, near ? s.legs[1] : s.legs[2]);
      g.limb(foot, [foot[0] + 1, foot[1], foot[2]], 2, s.boots ?? MAT.woodDark[2], 0.05);
    }
    g.cube(ox, oy, hip, s.depth, s.sw, s.torso, s.body);
  }
  const sleeve = s.sleeve ?? s.body;
  const swing = pose.anim === 'walk' ? pose.stride * 0.6 : 0;
  /** @type {P3} */
  let rHand = [ox - swing + 0.6, oy + s.sw + 1, top - s.torso + 1];
  /** @type {P3} */
  const lHand = [ox + swing + 0.8, oy - s.sw - 1, top - s.torso + 1.5];
  if (pose.atk === 0) rHand = [ox - 1.6, oy + s.sw + 1, top + 1.5];
  else if (pose.atk === 1) rHand = [ox + 3, oy + s.sw + 0.5, top - 2.5];
  else if (pose.atk === 2) rHand = [ox + 1.6, oy + s.sw + 1, top - 3.5];
  for (const [hand, side] of /** @type {Array<[P3, number]>} */ ([[rHand, 1], [lHand, -1]])) {
    /** @type {P3} */
    const sh = [ox, oy + side * (s.sw + 0.6), top - 1];
    const near = g.p(...sh).d >= g.p(ox, oy, top).d;
    g.limb(sh, hand, 2, near ? sleeve[1] : sleeve[2], 0.3 * side);
    g.ball(hand[0], hand[1], hand[2], 1, s.skin, 0.35);
  }
  const headFw = ox + 0.3;
  const head = top + s.headR * 0.9;
  g.ball(headFw, oy, head, s.headR, s.skin, 0.2);
  g.eyes(head, s.headR, undefined, headFw);
  return { top, head, headFw, rHand, lHand, ox, oy };
}

/**
 * Schal in Spielerfarbe um den Hals, mit wehendem Ende hinten.
 * @param {Rig} g @param {Body} b @param {BipedSpec} s @param {Tones} team @param {Pose} pose
 */
export function scarf(g, b, s, team, pose) {
  g.cube(b.ox, b.oy, b.top - 1.2, s.depth + 0.35, s.sw - 0.4, 1.4, team, 0.4);
  const wave = pose.anim === 'walk' ? (pose.frame % 2) : 0;
  g.limb([b.ox - s.depth, b.oy + 1, b.top - 0.5], [b.ox - s.depth - 2.5, b.oy + 1.5, b.top - 2 + wave], 2, team[1], -0.4);
}

/**
 * Helm nach Stufe: Lederkappe, Eisen, Stahl, Dunkelstahl mit Hörnern, Gold mit Kamm.
 * @param {Rig} g @param {Body} b @param {number} r Kopfradius @param {Tones} a Rüstung @param {number} L
 * @param {Tones} [team] Federbusch
 */
export function helmet(g, b, r, a, L, team) {
  g.ball(b.headFw - 0.2, b.oy, b.head + 1.1, r + 0.3, a, 0.25);
  if (L >= 2) g.limb([b.headFw + r * 0.8, b.oy, b.head + 1.4], [b.headFw + r * 0.8, b.oy, b.head - 1.6], 1, a[2], 0.6);
  if (L === 4) {
    for (const side of [-1, 1]) {
      g.limb([b.headFw, b.oy + side * r, b.head + 1.5], [b.headFw + 0.5, b.oy + side * (r + 2), b.head + 4], 1, MAT.bone[1], 0.3);
    }
  }
  if (team) {
    g.limb([b.headFw - 0.5, b.oy, b.head + r + 1], [b.headFw - 2.5, b.oy, b.head + r + 2.5], 2, team[1], 0.3);
  } else if (L === 5) {
    g.limb([b.headFw + 1, b.oy, b.head + r + 1.2], [b.headFw - 2, b.oy, b.head + r + 1.5], 2, MAT.gold[0], 0.3);
  }
}

/**
 * Klingenfarbe je Stufe.
 * @param {number} L
 * @returns {Tones}
 */
export function bladeOf(L) {
  if (L >= 5) return MAT.gold;
  if (L >= 3) return ['#ffffff', '#dfe6f0', '#a9b4c4', '#6b7688'];
  return ['#e9e6dc', '#c9c5b8', '#9c9788', '#6a675c'];
}

/**
 * Schwert, Dolch oder Säbel an der rechten Hand.
 * @param {Rig} g @param {P3} hand @param {Pose} pose @param {number} len @param {number} w @param {Tones} blade
 */
export function blade(g, hand, pose, len, w, blade) {
  const d = weaponDir(pose);
  const tip = along(hand, d, len);
  g.limb(hand, tip, w, blade[1], 0.5);
  g.px1(tip, blade[0], 0.55);
  g.limb([hand[0], hand[1] - 1.2, hand[2]], [hand[0], hand[1] + 1.2, hand[2]], 1, MAT.woodDark[2], 0.45);
}
