/**
 * Register aller Gebäude-Grafiken (Prompt 13). Jede Gebäudegruppe hat eine
 * eigene Datei; hier werden sie zusammengeführt und in Zeichenfunktionen für
 * den Sprite-Cache verpackt.
 *
 * Sprite-Geometrie: Breite size·32 + 24, Bodenmittelpunkt (gx, gy) = (Breite/2,
 * top); darunter die halbe Grundfläche (size·8) und etwas Rand. Angehängt wird
 * das Sprite an den Welt-Mittelpunkt der Grundfläche.
 */
import { CONFIG } from '../../config.js';
import { Kit, outlineSprite } from './kit.js';
import { GUNS } from './defenses-guns.js';
import { TOWERS } from './defenses-towers.js';
import { ARMY } from './army.js';
import { RATHAUS } from './rathaus.js';
import { ECONOMY } from './economy.js';
import { TRAPS } from './traps.js';
import { KOBOLD } from './kobold.js';
import { drawRuin } from './ruins.js';
import { WALL_TOP, drawWall, drawWallRubble, drawWallRunes } from './walls.js';

/**
 * @typedef {object} ArtOpts
 * @property {import('../palette.js').TeamColor} team Bannerfarbe
 * @property {number} fill Füllstand 0..4 (Lager)
 * @property {number} dir Richtung des Aufbaus 0..7 (0 = rechts, im Uhrzeigersinn)
 */
/**
 * @typedef {object} FxInfo Live-Effekt (jedes Bild, nicht im Cache)
 * @property {CanvasRenderingContext2D} ctx in Welt-Koordinaten
 * @property {number} x @property {number} y Bodenmittelpunkt (Welt)
 * @property {number} L Stufe
 * @property {number} t Zeit in ms
 * @property {number} shotMs ms seit dem letzten Schuss (Infinity = keiner)
 * @property {number} id
 */
/**
 * @typedef {object} ArtDef
 * @property {number} top Sprite-Höhe über dem Bodenmittelpunkt
 * @property {(L: number) => number} height Höhe für Lebensbalken und Geschosse
 * @property {(k: Kit, L: number, o: ArtOpts) => void} draw Grundbild
 * @property {(k: Kit, L: number, o: ArtOpts) => void} [turret] drehbarer Aufbau (pro Richtung)
 * @property {(f: FxInfo) => void} [live] Live-Effekt
 * @property {boolean} [fill] Füllstand sichtbar
 */

/** @type {Readonly<Record<string, ArtDef>>} */
export const ART = Object.freeze({ ...GUNS, ...TOWERS, ...ARMY, ...RATHAUS, ...ECONOMY, ...TRAPS, ...KOBOLD });

/**
 * Sprite-Masse eines Gebäudetyps.
 * @param {string} type
 * @returns {{w: number, h: number, gx: number, gy: number}}
 */
export function artBox(type) {
  const size = CONFIG.buildings[type].size;
  const top = type === 'mauer' ? WALL_TOP : ART[type]?.top ?? 40;
  const w = size * 32 + 24;
  return { w, h: top + size * 8 + 6, gx: w / 2, gy: top };
}

/**
 * Höhe über dem Boden (Lebensbalken, Geschoss-Start).
 * @param {string} type @param {number} level
 */
export function artHeight(type, level) {
  if (type === 'mauer') return 16;
  return ART[type]?.height(level) ?? 16;
}

/**
 * Stufe, ab der ein Gebäude golden glänzt (höchste Stufe), sonst 0.
 * @param {string} type
 */
export function goldLevel(type) {
  const def = CONFIG.buildings[type];
  if (!def || def.kobold || def.category === 'trap' || def.category === 'wall') return 0;
  return def.maxLevel;
}

/**
 * Zeichenfunktion für ein Gebäude-Sprite (Grundbild, Aufbau oder Ruine).
 * Gezeichnet wird in Kunst-Pixeln, danach bekommt alles einen 1-Pixel-Umriss.
 * @param {string} type
 * @param {number} level
 * @param {ArtOpts} o
 * @param {'base' | 'turret' | 'ruin'} layer
 * @returns {(ctx: CanvasRenderingContext2D, w: number, h: number) => void}
 */
export function buildingDrawFn(type, level, o, layer) {
  return (ctx, w, h) => {
    const box = artBox(type);
    const k = new Kit(ctx, box.gx, box.gy);
    const def = ART[type];
    if (layer === 'ruin') drawRuin(k, CONFIG.buildings[type].size, Boolean(CONFIG.buildings[type].kobold));
    else if (layer === 'turret') def?.turret?.(k, level, o);
    else if (def) def.draw(k, level, o);
    else k.box(0, 0, 0, CONFIG.buildings[type].size * 12, 16, ['#ccc', '#aaa', '#888', '#555']);
    outlineSprite(ctx, w, h);
  };
}

/**
 * Zeichenfunktion für ein Mauerfeld (Umriss zeichnen die Prismen selbst,
 * damit an den Anschlüssen keine Linie entsteht).
 * @param {number} level
 * @param {{n: number, e: number, s: number, w: number}} arms
 * @param {number} dmg 0..2
 * @param {'wall' | 'runes' | 'rubble'} layer
 * @returns {(ctx: CanvasRenderingContext2D) => void}
 */
export function wallDrawFn(level, arms, dmg, layer) {
  return (ctx) => {
    const box = artBox('mauer');
    const k = new Kit(ctx, box.gx, box.gy);
    if (layer === 'runes') drawWallRunes(k, level, arms);
    else if (layer === 'rubble') drawWallRubble(k, level);
    else drawWall(k, level, arms, dmg);
  };
}
