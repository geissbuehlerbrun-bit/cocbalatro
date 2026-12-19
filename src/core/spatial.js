/**
 * Räumliches Raster für die Zielsuche (Prompt 25).
 *
 * Das Schlachtfeld wird in Blöcke zu CONFIG.performance.spatialBlockCells
 * Feldern geteilt. Gebäude stehen fest in allen Blöcken, die sie berühren;
 * Truppen werden einmal pro Tick (vor den Verteidigungen) neu einsortiert.
 * Die Suchen liefern genau dieselben Ergebnisse wie die frühere Suche über
 * alle Gebäude bzw. Truppen (nächstes, Gleichstand kleinere ID); sie schauen
 * nur weniger Kandidaten an. Nur Ganzzahlen, keine Zufallszahlen.
 */
import { CONFIG } from '../config.js';
import { FP } from './fixed.js';
import { FIELD_SIZE, cellCenterFP } from './grid.js';

const BLOCK = CONFIG.performance.spatialBlockCells;
const BLOCKS = Math.ceil(FIELD_SIZE / BLOCK);
const BLOCK_FP = BLOCK * FP;

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */
/** @typedef {import('./troops.js').Troop} Troop */

/**
 * Block-Index einer FP-Koordinate (am Rand festgehalten).
 * @param {number} vFP
 * @returns {number}
 */
function blockOf(vFP) {
  return Math.min(BLOCKS - 1, Math.max(0, Math.floor(vFP / BLOCK_FP)));
}

/**
 * Quadrierter Abstand zweier FP-Punkte.
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @returns {number}
 */
function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export class SpatialIndex {
  /** @param {Battle} battle */
  constructor(battle) {
    this.battle = battle;
    /** @type {number[][]} Gebäude-Indizes (in battle.buildings) pro Block */
    this.buildingBlocks = Array.from({ length: BLOCKS * BLOCKS }, () => []);
    battle.buildings.forEach((b, i) => {
      if (b.isTrap) return;
      for (let by = blockOf(b.y * FP); by <= blockOf((b.y + b.size - 1) * FP); by++) {
        for (let bx = blockOf(b.x * FP); bx <= blockOf((b.x + b.size - 1) * FP); bx++) {
          this.buildingBlocks[by * BLOCKS + bx].push(i);
        }
      }
    });
    /** Stempel gegen doppeltes Prüfen eines Gebäudes in mehreren Blöcken */
    this.seen = new Uint32Array(battle.buildings.length);
    this.stamp = 0;
    /** @type {Troop[][]} Truppen pro Block (Stand: letzter Aufruf von indexTroops) */
    this.troopBlocks = Array.from({ length: BLOCKS * BLOCKS }, () => []);
    /** @type {Map<number, Troop>} Truppe nach ID (nur nachschlagen) */
    this.troopById = new Map();
    this.troopTick = -1;
  }

  /**
   * Nächstes passendes lebendes Gebäude zum Punkt (Abstand zur Mitte des
   * nächsten Gebäudefelds, Gleichstand kleinere ID). Sucht ringförmig nach
   * aussen und hört auf, sobald kein ungeprüfter Block näher sein kann.
   * @param {number} x @param {number} y FP-Punkt
   * @param {(b: BattleBuilding) => boolean} accept
   * @returns {BattleBuilding | null}
   */
  nearestBuilding(x, y, accept) {
    const buildings = this.battle.buildings;
    const grid = this.battle.grid;
    this.stamp += 1;
    const stamp = this.stamp;
    const bx = blockOf(x);
    const by = blockOf(y);
    /** @type {BattleBuilding | null} */
    let best = null;
    let bestD = Infinity;
    for (let r = 0; r < BLOCKS; r++) {
      for (let yy = by - r; yy <= by + r; yy++) {
        if (yy < 0 || yy >= BLOCKS) continue;
        const edgeRow = yy === by - r || yy === by + r;
        for (let xx = bx - r; xx <= bx + r; xx += edgeRow ? 1 : 2 * r) {
          if (xx >= 0 && xx < BLOCKS) {
            for (const i of this.buildingBlocks[yy * BLOCKS + xx]) {
              if (this.seen[i] === stamp) continue;
              this.seen[i] = stamp;
              const b = buildings[i];
              if (!accept(b)) continue;
              const c = cellCenterFP(grid.nearestCellOfBuilding(b, x, y));
              const d = dist2(x, y, c.x, c.y);
              if (d < bestD || (d === bestD && best !== null && b.id < best.id)) { bestD = d; best = b; }
            }
          }
          if (r === 0) break;
        }
      }
      // Alles ausserhalb der geprüften Blöcke ist mindestens so weit weg:
      const left = (bx - r) * BLOCK_FP;
      const right = (bx + r + 1) * BLOCK_FP;
      const top = (by - r) * BLOCK_FP;
      const bottom = (by + r + 1) * BLOCK_FP;
      const bound = Math.min(x - left, right - x, y - top, bottom - y);
      if (best !== null && bound > 0 && bestD <= bound * bound) break;
    }
    return best;
  }

  /** Truppen neu in die Blöcke einsortieren (einmal pro Tick genügt). */
  indexTroops() {
    const battle = this.battle;
    if (this.troopTick === battle.tick && this.troopCount === battle.troops.length) return;
    this.troopTick = battle.tick;
    this.troopCount = battle.troops.length;
    for (const list of this.troopBlocks) list.length = 0;
    this.troopById.clear();
    for (const t of battle.troops) {
      this.troopBlocks[blockOf(t.y) * BLOCKS + blockOf(t.x)].push(t);
      this.troopById.set(t.id, t);
    }
  }

  /**
   * Truppe nach ID (aus dem Stand von indexTroops).
   * @param {number | null} id
   * @returns {Troop | undefined}
   */
  troop(id) {
    return id === null ? undefined : this.troopById.get(id);
  }

  /**
   * Nächste Truppe im Umkreis rangeFP um (x, y), die accept erfüllt;
   * Gleichstand kleinere ID.
   * @param {number} x @param {number} y @param {number} rangeFP
   * @param {(t: Troop) => boolean} accept
   * @returns {Troop | null}
   */
  nearestTroop(x, y, rangeFP, accept) {
    let best = null;
    let bestD = Infinity;
    const x0 = blockOf(x - rangeFP);
    const x1 = blockOf(x + rangeFP);
    const y1 = blockOf(y + rangeFP);
    for (let yy = blockOf(y - rangeFP); yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        for (const t of this.troopBlocks[yy * BLOCKS + xx]) {
          if (!accept(t)) continue;
          const d = dist2(x, y, t.x, t.y);
          if (d < bestD || (d === bestD && best !== null && t.id < best.id)) { bestD = d; best = t; }
        }
      }
    }
    return best;
  }
}

/**
 * Raster des Kampfs (beim ersten Gebrauch angelegt).
 * @param {Battle} battle
 * @returns {SpatialIndex}
 */
export function spatialOf(battle) {
  const b = /** @type {Battle & {spatial?: SpatialIndex}} */ (battle);
  if (!b.spatial) b.spatial = new SpatialIndex(battle);
  return b.spatial;
}
