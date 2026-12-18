/**
 * Wegfindung am Boden (SPEC 9): A* auf dem 30×30-Raster.
 *
 * - 8 Richtungen, gerade Kosten 10, diagonal 14, keine Ecken schneiden.
 * - Heuristik Octile; Gleichstand: kleineres f, dann kleineres h, dann
 *   kleinere Feldnummer (deterministisch auf jedem Gerät).
 * - Ziel: ein freies Feld, von dessen Mittelpunkt das Zielgebäude in
 *   Reichweite (rangeFP, zum Gebäuderand gemessen) ist.
 * - Mauer-Regel: kein Weg, Weg > detourFactor × Luftlinie oder Suchlimit
 *   erreicht → { breakWall: id } mit der ersten Mauer auf der Linie
 *   (Bresenham) vom Start zum Ziel.
 *
 * Lufttruppen nutzen keine Wegfindung: siehe airTarget().
 */
import { CONFIG } from '../config.js';
import { FP } from './fixed.js';
import { CELL_COUNT, FIELD_SIZE, cellCenterFP, cellCoords, cellIndex, inField } from './grid.js';

/** Kosten eines geraden bzw. diagonalen Schritts (Octile-Näherung). */
const COST_STRAIGHT = 10;
const COST_DIAGONAL = 14;
/** Feste Reihenfolge der Nachbarn: gerade zuerst, dann diagonal. */
const NEIGHBORS = Object.freeze([
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [-1, -1], [1, -1],
]);

/**
 * @typedef {object} PathResult
 * @property {readonly number[] | null} path Feldindizes vom Start bis zum Ziel-Feld
 * @property {number | null} breakWall ID der anzugreifenden Mauer (oder
 *   eines anderen blockierenden Gebäudes, falls keine Mauer auf der Linie liegt)
 */

/**
 * Octile-Distanz in Kostenpunkten.
 * @param {number} dx ≥ 0
 * @param {number} dy ≥ 0
 * @returns {number}
 */
function octile(dx, dy) {
  return dx > dy
    ? COST_STRAIGHT * dx + (COST_DIAGONAL - COST_STRAIGHT) * dy
    : COST_STRAIGHT * dy + (COST_DIAGONAL - COST_STRAIGHT) * dx;
}

/** Schlüssel-Aufbau: f · 2^21 + h · 2^10 + Feld (alle < 2^10 bzw. 2^11). */
const CELL_BITS = 1024;
const H_BITS = 2048;

/**
 * Binärer Min-Heap über gepackte Ganzzahl-Schlüssel (f, h, Feld). Ein
 * kleinerer Schlüssel heisst: kleineres f, dann kleineres h, dann kleinere
 * Feldnummer. Veraltete Einträge werden beim Herausnehmen übersprungen.
 * Alle Schlüssel bleiben unter 2^53 (f < 2^20).
 */
class MinHeap {
  constructor() {
    /** @type {number[]} */
    this.keys = [];
  }

  get size() {
    return this.keys.length;
  }

  /**
   * @param {number} f
   * @param {number} h
   * @param {number} cell
   */
  push(f, h, cell) {
    const key = (f * H_BITS + Math.min(h, H_BITS - 1)) * CELL_BITS + cell;
    const keys = this.keys;
    let i = keys.length;
    keys.push(key);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= key) break;
      keys[i] = keys[parent];
      i = parent;
    }
    keys[i] = key;
  }

  /**
   * Nimmt den kleinsten Eintrag heraus (gepackter Schlüssel, ohne neues
   * Objekt; siehe keyF / keyCell).
   * @returns {number}
   */
  pop() {
    const keys = this.keys;
    const top = keys[0];
    const last = /** @type {number} */ (keys.pop());
    const n = keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const m = r < n && keys[r] < keys[l] ? r : l;
        if (keys[m] >= last) break;
        keys[i] = keys[m];
        i = m;
      }
      keys[i] = last;
    }
    return top;
  }
}

/** Wiederverwendeter Arbeitsspeicher der A*-Suche (eine Suche zur Zeit). */
const SCRATCH = {
  g: new Int32Array(CELL_COUNT),
  parent: new Int32Array(CELL_COUNT),
  closed: new Uint8Array(CELL_COUNT),
  heap: new MinHeap(),
};

/**
 * Schlüssel des Pfad-Caches.
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} startCell @param {number} targetId @param {number} rangeFP
 * @returns {string}
 */
function pathKey(grid, startCell, targetId, rangeFP) {
  return `${startCell}|${targetId}|${rangeFP}|${grid.gridVersion}`;
}

/**
 * Liegt der Weg schon im Cache (kostet dann keine neue A*-Suche)?
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} startCell @param {number} targetId @param {number} rangeFP
 * @returns {boolean}
 */
export function hasCachedPath(grid, startCell, targetId, rangeFP) {
  return grid.pathCache.has(pathKey(grid, startCell, targetId, rangeFP));
}

/**
 * Sucht einen Weg vom Startfeld in Angriffsreichweite des Zielgebäudes.
 * Ergebnisse werden pro (Start, Ziel, Reichweite, gridVersion) gecacht und
 * sind eingefroren (viele Truppen teilen denselben Pfad).
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} startCell Feldindex
 * @param {number} targetId Gebäude-ID
 * @param {number} rangeFP Angriffsreichweite der Truppe
 * @returns {Readonly<PathResult>}
 */
export function findPath(grid, startCell, targetId, rangeFP) {
  const key = pathKey(grid, startCell, targetId, rangeFP);
  const cached = grid.pathCache.get(key);
  if (cached) return /** @type {Readonly<PathResult>} */ (cached);
  grid.pathSearches += 1;
  const result = computePath(grid, startCell, targetId, rangeFP);
  if (result.path) Object.freeze(result.path);
  Object.freeze(result);
  grid.pathCache.set(key, result);
  return result;
}

/**
 * A* ohne Cache.
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} startCell
 * @param {number} targetId
 * @param {number} rangeFP
 * @returns {PathResult}
 */
export function computePath(grid, startCell, targetId, rangeFP) {
  const target = grid.getBuilding(targetId);
  if (!target || !target.alive) return { path: null, breakWall: null };
  if (grid.cellInRange(target, startCell, rangeFP)) return { path: [startCell], breakWall: null };

  // Luftlinie = Strecke bis in Reichweite (mind. 1 Feld), als Kostengrenze.
  const start = cellCenterFP(startCell);
  const straightFP = Math.max(grid.distanceToBuilding(target, start.x, start.y) - rangeFP, FP);
  const maxCost = Math.floor((CONFIG.battle.detourFactor * straightFP * COST_STRAIGHT) / FP);
  const nodeLimit = CONFIG.battle.pathNodeLimit;

  // Felder, die ein Zielfeld höchstens vom Gebäude entfernt sein kann.
  const slack = Math.floor((rangeFP + FP / 2 + FP - 1) / FP);
  const heuristic = (/** @type {number} */ cell) => {
    const cx = cell % FIELD_SIZE;
    const cy = (cell - cx) / FIELD_SIZE;
    const gx = Math.max(0, target.x - cx, cx - (target.x + target.size - 1)) - slack;
    const gy = Math.max(0, target.y - cy, cy - (target.y + target.size - 1)) - slack;
    return octile(Math.max(0, gx), Math.max(0, gy));
  };

  // Arbeitsspeicher wird wiederverwendet (keine neuen Arrays pro Suche)
  const g = SCRATCH.g.fill(-1);
  const parent = SCRATCH.parent.fill(-1);
  const closed = SCRATCH.closed.fill(0);
  const heap = SCRATCH.heap;
  heap.keys.length = 0;
  g[startCell] = 0;
  heap.push(heuristic(startCell), heuristic(startCell), startCell);
  let expanded = 0;

  while (heap.size > 0) {
    const key = heap.pop();
    const f = Math.floor(key / (H_BITS * CELL_BITS));
    const cell = key % CELL_BITS;
    if (closed[cell]) continue;
    if (f > maxCost) break; // kein Weg innerhalb des Umweg-Limits
    closed[cell] = 1;
    expanded += 1;
    if (expanded > nodeLimit) break;

    if (cell !== startCell && grid.cellInRange(target, cell, rangeFP)) {
      return { path: reconstruct(parent, cell), breakWall: null };
    }

    const cx = cell % FIELD_SIZE;
    const cy = (cell - cx) / FIELD_SIZE;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!grid.isFree(nx, ny)) continue;
      const diagonal = dx !== 0 && dy !== 0;
      if (diagonal && (!grid.isFree(cx + dx, cy) || !grid.isFree(cx, cy + dy))) continue;
      const next = cellIndex(nx, ny);
      if (closed[next]) continue;
      const cost = g[cell] + (diagonal ? COST_DIAGONAL : COST_STRAIGHT);
      if (g[next] !== -1 && cost >= g[next]) continue;
      g[next] = cost;
      parent[next] = cell;
      const h = heuristic(next);
      heap.push(cost + h, h, next);
    }
  }
  return { path: null, breakWall: wallOnLine(grid, startCell, targetId) };
}

/**
 * @param {Int32Array} parent
 * @param {number} goal
 * @returns {number[]}
 */
function reconstruct(parent, goal) {
  const path = [];
  for (let c = goal; c !== -1; c = parent[c]) path.push(c);
  return path.reverse();
}

/**
 * Erste Mauer auf der Bresenham-Linie vom Startfeld zum nächsten Feld des
 * Zielgebäudes. Liegt keine Mauer davor, das erste andere blockierende
 * Gebäude; sonst null.
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} startCell
 * @param {number} targetId
 * @returns {number | null}
 */
export function wallOnLine(grid, startCell, targetId) {
  const target = grid.getBuilding(targetId);
  if (!target) return null;
  const s = cellCenterFP(startCell);
  const { cx: x1, cy: y1 } = cellCoords(grid.nearestCellOfBuilding(target, s.x, s.y));
  let { cx: x, cy: y } = cellCoords(startCell);
  const dx = Math.abs(x1 - x);
  const dy = -Math.abs(y1 - y);
  const sx = x < x1 ? 1 : -1;
  const sy = y < y1 ? 1 : -1;
  let err = dx + dy;
  /** @type {number | null} */
  let fallback = null;
  for (;;) {
    if (inField(x, y)) {
      const id = grid.occupancy[cellIndex(x, y)];
      if (id === targetId) break;
      if (id !== 0) {
        const b = grid.getBuilding(id);
        if (b && b.isWall) return id;
        if (fallback === null) fallback = id;
      }
    }
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return fallback;
}

/**
 * Lufttruppen: Zielpunkt (FP) für die gerade Linie, der Mittelpunkt des
 * nächsten Feldes des Zielgebäudes.
 * @param {import('./grid.js').BattleGrid} grid
 * @param {number} fromX FP
 * @param {number} fromY FP
 * @param {number} targetId
 * @returns {{x: number, y: number} | null}
 */
export function airTarget(grid, fromX, fromY, targetId) {
  const target = grid.getBuilding(targetId);
  if (!target || !target.alive) return null;
  return cellCenterFP(grid.nearestCellOfBuilding(target, fromX, fromY));
}

/**
 * Pfadlänge in Kostenpunkten (10 gerade, 14 diagonal).
 * @param {readonly number[]} path
 * @returns {number}
 */
export function pathCost(path) {
  let cost = 0;
  for (let i = 1; i < path.length; i++) {
    const a = cellCoords(path[i - 1]);
    const b = cellCoords(path[i]);
    cost += a.cx !== b.cx && a.cy !== b.cy ? COST_DIAGONAL : COST_STRAIGHT;
  }
  return cost;
}

export { FIELD_SIZE };
