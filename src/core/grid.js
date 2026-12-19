/**
 * Schlachtfeld-Raster (SPEC 9): Dorf 26 × 26 plus 2 Felder Rand = 30 × 30.
 * Dorf-Koordinate (x, y) entspricht Feld (x + 2, y + 2).
 *
 * Felder werden als Index cy * 30 + cx geführt. Positionen von Truppen sind
 * FP (1 Feld = 1000); Feld (cx, cy) reicht von cx·1000 bis (cx+1)·1000.
 */
import { CONFIG } from '../config.js';
import { FP, isqrt } from './fixed.js';

export const FIELD_SIZE = CONFIG.battle.fieldSize;
export const BORDER = CONFIG.battle.border;
export const CELL_COUNT = FIELD_SIZE * FIELD_SIZE;
const HALF_CELL = FP / 2;

/**
 * @typedef {object} GridBuilding
 * @property {number} id
 * @property {string} type
 * @property {number} x       linke obere Ecke, Feld-Koordinate (mit Rand)
 * @property {number} y
 * @property {number} size
 * @property {boolean} isWall
 * @property {boolean} isTrap
 * @property {boolean} alive
 */

/**
 * Feldindex aus Feldkoordinaten.
 * @param {number} cx
 * @param {number} cy
 * @returns {number}
 */
export function cellIndex(cx, cy) {
  return cy * FIELD_SIZE + cx;
}

/**
 * Feldkoordinaten aus Index.
 * @param {number} index
 * @returns {{cx: number, cy: number}}
 */
export function cellCoords(index) {
  return { cx: index % FIELD_SIZE, cy: Math.floor(index / FIELD_SIZE) };
}

/**
 * Mittelpunkt eines Feldes in FP.
 * @param {number} index
 * @returns {{x: number, y: number}}
 */
export function cellCenterFP(index) {
  const { cx, cy } = cellCoords(index);
  return { x: cx * FP + HALF_CELL, y: cy * FP + HALF_CELL };
}

/**
 * Feld, in dem ein FP-Punkt liegt (auf das Schlachtfeld geklemmt).
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function cellAtFP(x, y) {
  const cx = Math.min(Math.max(Math.floor(x / FP), 0), FIELD_SIZE - 1);
  const cy = Math.min(Math.max(Math.floor(y / FP), 0), FIELD_SIZE - 1);
  return cellIndex(cx, cy);
}

/**
 * @param {number} cx
 * @param {number} cy
 * @returns {boolean}
 */
export function inField(cx, cy) {
  return cx >= 0 && cy >= 0 && cx < FIELD_SIZE && cy < FIELD_SIZE;
}

export class BattleGrid {
  /**
   * @param {Array<{id: number, type: string, x: number | null, y: number | null}>} buildings
   *   Gebäude in Dorf-Koordinaten (wie im Village); x = null wird ignoriert.
   */
  constructor(buildings) {
    /** Gebäude-ID pro Feld, 0 = frei. */
    this.occupancy = new Uint16Array(CELL_COUNT);
    /** Erhöht sich bei jeder Änderung der Belegung (Pfad-Cache). */
    this.gridVersion = 0;
    /** @type {GridBuilding[]} nach ID sortiert */
    this.buildings = [];
    /** @type {Map<number, GridBuilding>} nur zum Nachschlagen, nie iterieren */
    this.byId = new Map();
    /** @type {Map<string, object>} Pfad-Cache, siehe pathfinding.js */
    this.pathCache = new Map();
    /** Zähler neuer A*-Suchen (Messung, Prompt 25; ändert nichts am Ablauf) */
    this.pathSearches = 0;

    const sorted = buildings.filter((b) => b.x !== null && b.y !== null).sort((a, b) => a.id - b.id);
    for (const b of sorted) {
      const def = CONFIG.buildings[b.type];
      if (!def) throw new Error(`BattleGrid: unbekannter Gebäudetyp ${b.type}`);
      /** @type {GridBuilding} */
      const gb = {
        id: b.id,
        type: b.type,
        x: /** @type {number} */ (b.x) + BORDER,
        y: /** @type {number} */ (b.y) + BORDER,
        size: def.size,
        isWall: def.category === 'wall',
        isTrap: def.category === 'trap',
        alive: true,
      };
      this.buildings.push(gb);
      this.byId.set(gb.id, gb);
      if (!gb.isTrap) this.fill(gb, gb.id);
    }
    /** Absetz-Erlaubnis pro Feld, einmal zu Kampfbeginn berechnet. */
    this.deploy = this.computeDeployMask();
  }

  /**
   * Schreibt eine ID in alle Felder eines Gebäudes.
   * @param {GridBuilding} b
   * @param {number} value
   */
  fill(b, value) {
    for (let dy = 0; dy < b.size; dy++) {
      for (let dx = 0; dx < b.size; dx++) {
        if (inField(b.x + dx, b.y + dy)) this.occupancy[cellIndex(b.x + dx, b.y + dy)] = value;
      }
    }
  }

  /**
   * @param {number} id
   * @returns {GridBuilding | undefined}
   */
  getBuilding(id) {
    return this.byId.get(id);
  }

  /**
   * Ist das Feld begehbar (im Feld und nicht belegt)?
   * @param {number} cx
   * @param {number} cy
   * @returns {boolean}
   */
  isFree(cx, cy) {
    return inField(cx, cy) && this.occupancy[cellIndex(cx, cy)] === 0;
  }

  /**
   * Entfernt ein zerstörtes Gebäude, gibt seine Felder frei und erhöht
   * gridVersion (Wege werden neu berechnet).
   * @param {number} id
   */
  removeBuilding(id) {
    const b = this.byId.get(id);
    if (!b || !b.alive) return;
    b.alive = false;
    if (!b.isTrap) {
      this.fill(b, 0);
      this.gridVersion += 1;
      this.pathCache.clear();
    }
  }

  /**
   * Absetz-Maske: true, wenn das Feld mindestens CONFIG.battle.deployClearance
   * Felder (Chebyshev) von jedem Gebäude inkl. Mauern entfernt ist. Fallen
   * zählen nicht (für den Angreifer unsichtbar).
   * @returns {boolean[]}
   */
  computeDeployMask() {
    const clearance = CONFIG.battle.deployClearance;
    const mask = new Array(CELL_COUNT).fill(true);
    for (const b of this.buildings) {
      if (b.isTrap) continue;
      // Felder mit Abstand < clearance zum Gebäude sperren.
      const reach = clearance - 1;
      for (let cy = b.y - reach; cy < b.y + b.size + reach; cy++) {
        for (let cx = b.x - reach; cx < b.x + b.size + reach; cx++) {
          if (inField(cx, cy)) mask[cellIndex(cx, cy)] = false;
        }
      }
    }
    return mask;
  }

  /**
   * Die zu Kampfbeginn berechnete Absetz-Maske (ändert sich nicht).
   * @returns {boolean[]}
   */
  deployMask() {
    return this.deploy;
  }

  /**
   * Nächstes Feld eines Gebäudes zu einem FP-Punkt.
   * @param {GridBuilding} b
   * @param {number} fromX FP
   * @param {number} fromY FP
   * @returns {number} Feldindex
   */
  nearestCellOfBuilding(b, fromX, fromY) {
    const cx = Math.min(Math.max(Math.floor(fromX / FP), b.x), b.x + b.size - 1);
    const cy = Math.min(Math.max(Math.floor(fromY / FP), b.y), b.y + b.size - 1);
    return cellIndex(cx, cy);
  }

  /**
   * Quadrierter Abstand eines FP-Punkts zum Gebäuderand (0 = innen).
   * @param {GridBuilding} b
   * @param {number} fromX
   * @param {number} fromY
   * @returns {number}
   */
  distance2ToBuilding(b, fromX, fromY) {
    const left = b.x * FP;
    const top = b.y * FP;
    const right = (b.x + b.size) * FP;
    const bottom = (b.y + b.size) * FP;
    const dx = fromX < left ? left - fromX : fromX > right ? fromX - right : 0;
    const dy = fromY < top ? top - fromY : fromY > bottom ? fromY - bottom : 0;
    return dx * dx + dy * dy;
  }

  /**
   * Abstand eines FP-Punkts zum Gebäuderand in FP (abgerundet).
   * @param {GridBuilding} b
   * @param {number} fromX
   * @param {number} fromY
   * @returns {number}
   */
  distanceToBuilding(b, fromX, fromY) {
    return isqrt(this.distance2ToBuilding(b, fromX, fromY));
  }

  /**
   * Ist ein Gebäude vom Mittelpunkt eines Feldes aus in Reichweite?
   * @param {GridBuilding} b
   * @param {number} index Feld
   * @param {number} rangeFP
   * @returns {boolean}
   */
  cellInRange(b, index, rangeFP) {
    const c = cellCenterFP(index);
    return this.distance2ToBuilding(b, c.x, c.y) <= rangeFP * rangeFP;
  }
}
