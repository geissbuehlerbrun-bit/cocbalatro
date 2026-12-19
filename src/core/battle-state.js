/**
 * Kampf-Zustand und Gebäude-Schaden (Grundlage für den Battle-Loop).
 *
 * battle = {
 *   tick, grid (BattleGrid), buildings (nach ID sortiert), troops (nach ID
 *   sortiert), projectiles, events, ids (IdGenerator für Truppen), rng
 * }
 * Die Logik schreibt nur Ereignisse in battle.events; gezeichnet wird
 * ausschliesslich anhand dieser Ereignisse und des Zustands.
 */
import { CONFIG } from '../config.js';
import { BattleGrid, BORDER } from './grid.js';
import { IdGenerator } from './ids.js';
import { Rng } from './rng.js';
import { buildingStats } from './village-stats.js';
import { levelMul, toHp100 } from './fixed.js';

/**
 * @typedef {object} BattleBuilding
 * @property {number} id
 * @property {string} type
 * @property {number} level
 * @property {number} powerPct  Schaden in % (Kobold-Verteidigung kleiner als 100)
 * @property {string} category
 * @property {number} x  Feld-Koordinate (mit Rand), linke obere Ecke
 * @property {number} y
 * @property {number} size
 * @property {number} hp100
 * @property {number} maxHp100
 * @property {boolean} alive
 * @property {boolean} isWall
 * @property {boolean} isTrap
 * @property {boolean} hidden    unsichtbar bis aufgedeckt (Blitzturm)
 * @property {boolean} revealed
 * @property {boolean} countsForPercent
 * @property {number | null} targetId  Verteidigung: aktuelles Truppen-Ziel
 * @property {number} cooldown         Verteidigung: Ticks bis zum nächsten Schuss
 * @property {number} facing           Flammenwerfer: Richtung 0..7
 * @property {boolean} triggered       Falle: ausgelöst
 * @property {number} fuseTick         Bombe: Tick der Explosion (-1 = keiner)
 */

/**
 * @typedef {object} Battle
 * @property {number} tick
 * @property {BattleGrid} grid
 * @property {BattleBuilding[]} buildings
 * @property {object[]} troops
 * @property {object[]} projectiles         Geschosse der Truppen (Katapult)
 * @property {object[]} defenseProjectiles  Geschosse der Verteidigung
 * @property {object[]} events
 * @property {Map<number, BattleBuilding>} buildingById nur Nachschlagen, nie iterieren
 * @property {IdGenerator} ids
 * @property {Rng} rng
 */

/**
 * Baut einen Kampf-Zustand aus Gebäuden in Dorf-Koordinaten.
 * Optional pro Gebäude hp (z. B. Kobold-Goldlager 400 statt 500); sie wird
 * wie bei Kobold-Gebäuden um levelBonusPct pro Stufe erhöht.
 * @param {Array<{id: number, type: string, level?: number, x: number | null, y: number | null, hp?: number, powerPct?: number}>} buildings
 * @param {{seed?: number, firstTroopId?: number}} [options]
 * @returns {Battle}
 */
export function createBattleState(buildings, options = {}) {
  const placed = buildings.filter((b) => b.x !== null && b.y !== null).sort((a, b) => a.id - b.id);
  const grid = new BattleGrid(placed);
  /** @type {BattleBuilding[]} */
  const list = placed.map((b) => {
    const def = CONFIG.buildings[b.type];
    const level = b.level ?? 1;
    const stats = buildingStats(b.type, level);
    const maxHp100 = b.hp !== undefined
      ? levelMul(toHp100(b.hp), level, CONFIG.kobold.levelBonusPct)
      : stats.hp100;
    return {
      id: b.id,
      type: b.type,
      level,
      powerPct: b.powerPct ?? 100,
      category: def.category,
      x: /** @type {number} */ (b.x) + BORDER,
      y: /** @type {number} */ (b.y) + BORDER,
      size: def.size,
      hp100: maxHp100,
      maxHp100,
      alive: true,
      isWall: def.category === 'wall',
      isTrap: def.category === 'trap',
      hidden: def.hidden,
      revealed: !def.hidden,
      countsForPercent: def.countsForPercent,
      targetId: null,
      cooldown: 0,
      facing: 0,
      triggered: false,
      fuseTick: -1,
    };
  });
  return {
    tick: 0,
    grid,
    buildings: list,
    troops: [],
    projectiles: [],
    defenseProjectiles: [],
    events: [],
    buildingById: new Map(list.map((b) => [b.id, b])),
    ids: new IdGenerator(options.firstTroopId ?? 1),
    rng: new Rng(options.seed ?? 0),
  };
}

/**
 * Gebäude nach ID (lineare Suche über die sortierte Liste; klein genug).
 * @param {Battle} battle
 * @param {number | null} id
 * @returns {BattleBuilding | undefined}
 */
export function getBuilding(battle, id) {
  if (id === null) return undefined;
  return battle.buildingById.get(id);
}

/**
 * Fügt ein Ereignis mit aktuellem Tick an.
 * @param {Battle} battle
 * @param {object} event
 */
export function emit(battle, event) {
  // Das übergebene Objekt wird direkt gespeichert (keine Kopie pro Ereignis)
  /** @type {any} */ (event).tick = battle.tick;
  battle.events.push(event);
}

/**
 * Schaden an einem Gebäude; zerstört es bei 0 HP und gibt seine Felder frei.
 * @param {Battle} battle
 * @param {BattleBuilding} building
 * @param {number} dmg100
 * @param {number} fromId Truppen-ID des Verursachers
 */
export function damageBuilding(battle, building, dmg100, fromId) {
  if (!building.alive || building.isTrap || dmg100 <= 0) return;
  const dealt = Math.min(dmg100, building.hp100);
  building.hp100 -= dealt;
  emit(battle, { t: 'hit', from: fromId, to: building.id, kind: 'building', dmg: dealt });
  if (building.hp100 <= 0) {
    building.alive = false;
    battle.grid.removeBuilding(building.id);
    emit(battle, { t: 'destroyed', id: building.id, by: fromId });
  }
}

/**
 * Flächenschaden: trifft alle lebenden Gebäude (ohne Fallen), deren Fläche
 * den Kreis um (px, py) berührt. dmgFor liefert den Schaden je Gebäude.
 * @param {Battle} battle
 * @param {number} px FP
 * @param {number} py FP
 * @param {number} radiusFP
 * @param {(b: BattleBuilding) => number} dmgFor
 * @param {number} fromId
 */
export function splashBuildings(battle, px, py, radiusFP, dmgFor, fromId) {
  const r2 = radiusFP * radiusFP;
  const hits = battle.buildings.filter((b) => b.alive && !b.isTrap
    && battle.grid.distance2ToBuilding(b, px, py) <= r2);
  for (const b of hits) damageBuilding(battle, b, dmgFor(b), fromId);
}

/**
 * Nächster Punkt auf der Gebäudefläche zu (px, py) – Treffpunkt.
 * @param {BattleBuilding} b
 * @param {number} px
 * @param {number} py
 * @returns {{x: number, y: number}}
 */
export function impactPoint(b, px, py) {
  const fp = CONFIG.battle.positionScale;
  return {
    x: Math.min(Math.max(px, b.x * fp), (b.x + b.size) * fp),
    y: Math.min(Math.max(py, b.y * fp), (b.y + b.size) * fp),
  };
}
