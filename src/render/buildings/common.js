/**
 * Gemeinsame Bausteine für das Stufen-Muster aller Gebäude (Prompt 13):
 *   St. 1 Holz und Seil · St. 2 Steinsockel, Metallbeschläge ·
 *   St. 3 neue Silhouette · St. 4 dunkles Metall + Banner · St. 5 Gold + Leuchten
 * Dazu Richtungen für drehbare Aufbauten (8 Richtungen im Bild).
 */
import { MAT } from '../palette.js';

/** @typedef {import('./kit.js').Kit} Kit */
/** @typedef {'blau'|'rot'|'kobold'} TeamColor */
/**
 * @typedef {object} ArtOpts
 * @property {TeamColor} team Bannerfarbe
 * @property {number} fill Füllstand 0..4 (Lager)
 * @property {number} level Stufe (1..6)
 */

/**
 * Material des Aufbaus (Rohr, Topf, Gestell) nach Stufe.
 * @param {number} L
 */
export function bodyMat(L) {
  return L <= 1 ? MAT.woodDark : L <= 3 ? MAT.metal : MAT.darkMetal;
}

/**
 * Material des Sockels nach Stufe.
 * @param {number} L
 */
export function baseMat(L) {
  return L <= 1 ? MAT.wood : L <= 3 ? MAT.stone : MAT.basalt;
}

/**
 * Sockel einer Verteidigung nach Stufen-Muster. Gibt die Höhe der Oberseite zurück.
 * @param {Kit} k
 * @param {number} L Stufe
 * @param {number} hw halbe Breite
 * @param {TeamColor} team
 * @returns {number} z der Oberseite
 */
export function pedestal(k, L, hw, team) {
  if (L <= 1) {
    k.box(0, 0, 0, hw, 6, MAT.wood);
    k.planks(0, 0, 0, hw, 6, 6, MAT.wood[3]);
    // Seil um die Kante
    k.line(-hw + 1, -3, -1, hw / 2 - 3, MAT.rope[1]);
    k.line(1, hw / 2 - 3, hw - 1, -3, MAT.rope[2]);
    return 6;
  }
  if (L === 2) {
    k.box(0, 0, 0, hw, 8, MAT.stone);
    k.bricks(0, 0, 0, hw, 8, 4, MAT.stone[3]);
    metalCorners(k, hw, 8);
    return 8;
  }
  const mat = L === 3 ? MAT.stone : MAT.basalt;
  k.box(0, 0, 0, hw, 6, mat);
  k.bricks(0, 0, 0, hw, 6, 3, mat[3]);
  const inner = Math.round(hw * 0.7);
  k.box(0, 0, 6, inner, 6, mat);
  k.bricks(0, 0, 6, inner, 6, 3, mat[3]);
  if (L >= 4) {
    // Band aus dunklem Metall bzw. Gold
    const band = L === 5 ? MAT.gold : MAT.darkMetal;
    k.line(-inner, -6, 0, inner / 2 - 6, band[1]);
    k.line(0, inner / 2 - 6, inner, -6, band[2]);
    if (L === 5) {
      k.shine(-hw / 2, hw / 4 - 7);
      k.px(-hw + 7, -7, MAT.gold[0]);
    }
    k.banner(-hw + 4, -4, 24, team);
  }
  return 12;
}

/**
 * Metallbeschläge an den Ecken eines Quaders (Stufe 2).
 * @param {Kit} k @param {number} hw @param {number} h
 */
export function metalCorners(k, hw, h) {
  const m = MAT.metal;
  k.rect(-hw, -h, 2, h, m[1]);
  k.rect(hw - 2, -h, 2, h, m[2]);
  k.rect(-1, hw / 2 - h, 2, h, m[2]);
  k.px(-hw, -h, m[0]);
}

/**
 * Bildschirm-Richtung (0 = rechts, im Uhrzeigersinn, 8 Stufen) als Vektor
 * auf der Bodenebene (y halbiert für die Iso-Verkürzung).
 * @param {number} dir 0..7
 * @returns {[number, number]}
 */
export function dirVec(dir) {
  const a = (dir * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a) / 2];
}

/**
 * Richtung (0..7) eines Bildschirm-Vektors.
 * @param {number} dx @param {number} dy Iso-Bildschirm-Vektor
 */
export function dirOf(dx, dy) {
  const a = Math.atan2(dy * 2, dx);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/**
 * Rohr mit Schattierung (oben hell, unten dunkel), w Pixel dick.
 * @param {Kit} k
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {number} w @param {readonly string[]} t
 */
export function tube(k, x0, y0, x1, y1, w, t) {
  k.thick(x0, y0, x1, y1, w, t[1]);
  k.thick(x0, y0 + Math.floor(w / 2), x1, y1 + Math.floor(w / 2), Math.ceil(w / 2), t[2]);
  k.line(x0, y0 - Math.floor(w / 2), x1, y1 - Math.floor(w / 2), t[0]);
}

/**
 * Bodenplatte unter einem Gebäude (Erde → Pflaster → Basalt, Stufe 5 mit Goldecken).
 * @param {Kit} k @param {number} L @param {number} hw
 */
export function pad(k, L, hw) {
  const t = L <= 1 ? MAT.dirt : L <= 3 ? MAT.stone : MAT.basalt;
  k.box(0, 0, 0, hw, 2, t);
  if (L >= 2) {
    for (let s = 6; s < hw; s += 6) {
      k.line(-hw + s, -2 + s / 2 - 1, -hw + s + 3, -2 + s / 2 - 2.5, t[3]);
      k.line(s, hw / 2 - 2 - s / 2, s + 3, hw / 2 - 2 - s / 2 - 1.5, t[3]);
    }
  }
  if (L >= 5) {
    k.px(-hw + 1, -3, MAT.gold[1]);
    k.px(hw - 2, -3, MAT.gold[2]);
    k.px(0, hw / 2 - 3, MAT.gold[1]);
  }
}

/**
 * Senkrechter Versatz senkrecht zur Richtung dir (auf dem Boden) als Bildschirm-Vektor.
 * @param {number} dir
 * @returns {[number, number]}
 */
export function perpVec(dir) {
  const a = (dir * Math.PI) / 4;
  return [-Math.sin(a), Math.cos(a) / 2];
}
