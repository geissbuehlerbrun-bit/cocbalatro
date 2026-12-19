/**
 * Isometrische Projektion 2:1 (Prompt 12).
 *
 * Koordinatensysteme:
 *   Feld     (fx, fy)  Kampffeld-Felder 0..30 (mit Rand), Kommazahlen erlaubt;
 *                      Dorf-Koordinaten + BORDER ergeben Feld-Koordinaten.
 *   Welt     (ix, iy)  isometrische Ebene in Spieleinheiten bei Zoom 1;
 *                      Feld (0, 0) liegt bei (0, 0), Feld (1, 0) bei (16, 8).
 *   Bildschirm (px, py) Spielkoordinaten der Szene (siehe render/canvas.js),
 *                      über die Kamera (Mittelpunkt, Zoom) aus der Welt.
 *
 * Nur Zeichnen: Gleitkomma ist hier erlaubt, die Simulation bleibt in src/core.
 */
import { CONFIG } from '../config.js';

export const TILE_W = CONFIG.view.iso.tileWidth;
export const TILE_H = CONFIG.view.iso.tileHeight;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

/**
 * @typedef {object} CameraLike
 * @property {number} x     Welt-x in der Bildmitte
 * @property {number} y     Welt-y in der Bildmitte
 * @property {number} zoom
 * @property {{x: number, y: number, w: number, h: number}} viewport Bildschirmbereich
 */

/**
 * Feld → Welt (ohne Kamera). h hebt den Punkt in Spieleinheiten an.
 * @param {number} fx
 * @param {number} fy
 * @param {number} [h]
 * @returns {{x: number, y: number}}
 */
export function fieldToIso(fx, fy, h = 0) {
  return { x: (fx - fy) * HALF_W, y: (fx + fy) * HALF_H - h };
}

/**
 * Welt → Feld (auf der Bodenebene).
 * @param {number} ix
 * @param {number} iy
 * @returns {{x: number, y: number}}
 */
export function isoToField(ix, iy) {
  const a = ix / HALF_W;
  const b = iy / HALF_H;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/**
 * Feld → Bildschirm mit Kamera.
 * @param {number} fx
 * @param {number} fy
 * @param {number} h Höhe über dem Boden (Spieleinheiten bei Zoom 1)
 * @param {CameraLike} cam
 * @returns {{x: number, y: number}}
 */
export function worldToScreen(fx, fy, h, cam) {
  const p = fieldToIso(fx, fy, h);
  const v = cam.viewport;
  return {
    x: (p.x - cam.x) * cam.zoom + v.x + v.w / 2,
    y: (p.y - cam.y) * cam.zoom + v.y + v.h / 2,
  };
}

/**
 * Bildschirm → Feld (Bodenebene), inklusive Kamera. Feld-Index mit Math.floor.
 * @param {number} px
 * @param {number} py
 * @param {CameraLike} cam
 * @returns {{x: number, y: number}}
 */
export function screenToWorld(px, py, cam) {
  const v = cam.viewport;
  const ix = (px - v.x - v.w / 2) / cam.zoom + cam.x;
  const iy = (py - v.y - v.h / 2) / cam.zoom + cam.y;
  return isoToField(ix, iy);
}

/**
 * Setzt ctx so, dass in Welt-Koordinaten gezeichnet werden kann
 * (zusätzlich zur Basis-Transformation der Szene).
 * @param {CanvasRenderingContext2D} ctx
 * @param {CameraLike} cam
 */
export function applyCamera(ctx, cam) {
  const v = cam.viewport;
  ctx.translate(v.x + v.w / 2, v.y + v.h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
}

/**
 * Pfad einer Bodenraute (Fläche sx × sy Felder ab fx, fy) in Welt-Koordinaten.
 * @param {CanvasRenderingContext2D | Path2D} path
 * @param {number} fx
 * @param {number} fy
 * @param {number} [sx]
 * @param {number} [sy]
 */
export function diamondPath(path, fx, fy, sx = 1, sy = sx) {
  const a = fieldToIso(fx, fy);
  const b = fieldToIso(fx + sx, fy);
  const c = fieldToIso(fx + sx, fy + sy);
  const d = fieldToIso(fx, fy + sy);
  path.moveTo(a.x, a.y);
  path.lineTo(b.x, b.y);
  path.lineTo(c.x, c.y);
  path.lineTo(d.x, d.y);
  path.closePath();
}

/**
 * Sortierschlüssel für die Zeichenreihenfolge: (x + y) des vordersten Felds.
 * Gebäude: vorderes Feld = (x + size − 1, y + size − 1). Truppen und
 * Geschosse: ihre Feldposition. Kleiner = weiter hinten = früher zeichnen.
 * @param {number} fx
 * @param {number} fy
 * @param {number} [size] 0 für Punkte (Truppen, Geschosse)
 */
export function depthKey(fx, fy, size = 0) {
  if (size > 0) return fx + fy + 2 * (size - 1) + 1;
  return fx + fy;
}

/**
 * Sortiert Zeichenobjekte stabil nach depth, bei Gleichstand nach layer
 * (Boden vor Gebäude vor Truppe vor Geschoss).
 * @template {{depth: number, layer?: number}} T
 * @param {T[]} list
 * @returns {T[]}
 */
export function sortByDepth(list) {
  return list.sort((a, b) => a.depth - b.depth || (a.layer ?? 0) - (b.layer ?? 0));
}
