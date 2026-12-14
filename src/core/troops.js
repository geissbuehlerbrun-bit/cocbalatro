/**
 * Truppen im Kampf (SPEC 4, 9). Reine Daten plus Funktionen; ein
 * Battle-Loop ruft pro Tick stepTroops(battle) bzw. updateTroop(troop,
 * battle) auf. Alles ganzzahlig und in fester Reihenfolge (nach ID).
 *
 * Zustände: spawning → moving ↔ attacking → dead → removed.
 */
import { CONFIG } from '../config.js';
import { FP, dist2, moveToward, toFP } from './fixed.js';
import { cellAtFP, cellCenterFP } from './grid.js';
import { airTarget, findPath } from './pathfinding.js';
import { damageBuilding, emit, getBuilding, impactPoint, splashBuildings } from './battle-state.js';
import {
  explode, fireProjectile, hitDamage, statsOf, updateHealer, updateProjectiles,
} from './troop-special.js';

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */

/**
 * @typedef {object} Troop
 * @property {number} id
 * @property {string} type
 * @property {number} team
 * @property {number} level Forschungsstufe
 * @property {number} x FP
 * @property {number} y FP
 * @property {number} hp100
 * @property {number} maxHp100
 * @property {boolean} air
 * @property {'spawning'|'moving'|'attacking'|'dead'|'removed'} state
 * @property {number} spawnTick
 * @property {number | null} targetId
 * @property {readonly number[] | null} path
 * @property {number} pathIndex
 * @property {number} pathVersion gridVersion, für die der Pfad gilt
 * @property {number | null} pathTargetId Gebäude, zu dem der Pfad führt
 * @property {number} cooldown Ticks bis zum nächsten Schlag
 * @property {number | null} wallTargetId Zwischenziel (Mauer-Regel)
 * @property {number | null} followId Heiler
 */

const RESOURCE_CATEGORY = 'economy';

/**
 * Setzt eine Truppe aufs Feld.
 * @param {Battle} battle
 * @param {string} type
 * @param {number} level
 * @param {number} x FP
 * @param {number} y FP
 * @param {{team?: number, immediate?: boolean}} [options] immediate = ohne Spawn-Verzögerung
 * @returns {Troop}
 */
export function spawnTroop(battle, type, level, x, y, options = {}) {
  const def = CONFIG.troops[type];
  if (!def) throw new Error(`spawnTroop: unbekannte Truppe ${type}`);
  /** @type {Troop} */
  const troop = {
    id: battle.ids.nextId(),
    type,
    team: options.team ?? 0,
    level,
    x,
    y,
    hp100: 0,
    maxHp100: 0,
    air: def.air,
    state: options.immediate ? 'moving' : 'spawning',
    spawnTick: battle.tick,
    targetId: null,
    path: null,
    pathIndex: 0,
    pathVersion: -1,
    pathTargetId: null,
    cooldown: 0,
    wallTargetId: null,
    followId: null,
  };
  troop.maxHp100 = statsOf(troop).hp100;
  troop.hp100 = troop.maxHp100;
  battle.troops.push(troop);
  emit(battle, { t: 'spawn', id: troop.id, type, x, y });
  return troop;
}

/**
 * Ein Tick für alle Truppen: erst fällige Geschosse, dann jede Truppe in
 * ID-Reihenfolge (Kurzform für Tests; battle.js ruft die Teile einzeln auf).
 * @param {Battle} battle
 */
export function stepTroops(battle) {
  updateProjectiles(battle);
  updateAllTroops(battle);
}

/**
 * Jede Truppe in ID-Reihenfolge. Truppen, die in diesem Tick entstehen
 * (Mini-Golems), handeln ab dem nächsten Tick.
 * @param {Battle} battle
 */
export function updateAllTroops(battle) {
  const current = [...battle.troops].sort((a, b) => a.id - b.id);
  for (const troop of current) updateTroop(troop, battle);
}

export { updateProjectiles as landTroopProjectiles };

/**
 * Ein Tick für eine Truppe.
 * @param {Troop} troop
 * @param {Battle} battle
 */
export function updateTroop(troop, battle) {
  if (troop.state === 'removed') return;
  if (troop.state === 'dead') {
    troop.state = 'removed';
    return;
  }
  if (troop.state === 'spawning') {
    if (battle.tick - troop.spawnTick < CONFIG.battle.spawnDelayTicks) return;
    troop.state = 'moving';
    emit(battle, { t: 'appear', id: troop.id });
  }
  if (troop.cooldown > 0) troop.cooldown -= 1;

  if (CONFIG.troops[troop.type].target === 'follow') {
    updateHealer(battle, troop);
    return;
  }

  dropDeadTargets(troop, battle);
  if (troop.targetId === null) {
    troop.targetId = chooseTarget(troop, battle);
    if (troop.targetId === null) {
      troop.state = 'moving'; // keine Gebäude mehr: stehen bleiben
      return;
    }
    emit(battle, { t: 'target', id: troop.id, targetId: troop.targetId });
  }

  const target = /** @type {BattleBuilding} */ (getBuilding(battle, currentGoalId(troop)));
  if (!inRange(troop, target, battle)) {
    troop.state = 'moving';
    if (troop.air) moveAir(troop, battle, target);
    else moveGround(troop, battle);
    revealHidden(troop, battle);
  }
  const goal = getBuilding(battle, currentGoalId(troop));
  if (goal && goal.alive && inRange(troop, goal, battle)) attack(troop, battle, goal);
}

/**
 * Aktuelles Angriffsziel: Zwischenziel-Mauer oder Hauptziel.
 * @param {Troop} troop
 * @returns {number | null}
 */
function currentGoalId(troop) {
  return troop.wallTargetId ?? troop.targetId;
}

/**
 * Vergisst zerstörte Ziele (Ziel wird behalten, bis es zerstört ist).
 * @param {Troop} troop
 * @param {Battle} battle
 */
function dropDeadTargets(troop, battle) {
  if (troop.wallTargetId !== null && !getBuilding(battle, troop.wallTargetId)?.alive) {
    troop.wallTargetId = null;
    troop.path = null;
  }
  if (troop.targetId !== null && !getBuilding(battle, troop.targetId)?.alive) {
    troop.targetId = null;
    troop.wallTargetId = null;
    troop.path = null;
  }
}

/**
 * Passt ein Gebäude zum Zieltyp einer Truppe?
 * @param {string} targetKind any | defense | resource | wall
 * @param {BattleBuilding} b
 * @returns {boolean}
 */
function matchesKind(targetKind, b) {
  switch (targetKind) {
    case 'defense': return b.category === 'defense';
    case 'resource': return b.category === RESOURCE_CATEGORY;
    case 'wall': return b.isWall;
    default: return !b.isWall;
  }
}

/**
 * Nächstes passendes Gebäude (Luftlinie zum nächsten Feld des Gebäudes,
 * Gleichstand kleinere ID). Fallback: nächstes beliebiges Gebäude ohne
 * Mauern. Nur lebende, sichtbare Gebäude; Fallen nie.
 * @param {Troop} troop
 * @param {Battle} battle
 * @returns {number | null}
 */
export function chooseTarget(troop, battle) {
  const kind = CONFIG.troops[troop.type].target;
  const candidates = battle.buildings.filter((b) => b.alive && !b.isTrap && b.revealed);
  const nearest = (/** @type {(b: BattleBuilding) => boolean} */ accept) => {
    let best = null;
    let bestD = Infinity;
    for (const b of candidates) {
      if (!accept(b)) continue;
      const c = cellCenterFP(battle.grid.nearestCellOfBuilding(b, troop.x, troop.y));
      const d = dist2(troop.x, troop.y, c.x, c.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best ? best.id : null;
  };
  return nearest((b) => matchesKind(kind, b)) ?? nearest((b) => !b.isWall);
}

/**
 * In Reichweite (gemessen zum Gebäuderand)?
 * @param {Troop} troop
 * @param {BattleBuilding} b
 * @param {Battle} battle
 * @returns {boolean}
 */
function inRange(troop, b, battle) {
  const r = statsOf(troop).rangeFP;
  return battle.grid.distance2ToBuilding(b, troop.x, troop.y) <= r * r;
}

/**
 * Lufttruppe: gerade Linie zum nächsten Feld des Ziels.
 * @param {Troop} troop
 * @param {Battle} battle
 * @param {BattleBuilding} target
 */
function moveAir(troop, battle, target) {
  const p = airTarget(battle.grid, troop.x, troop.y, target.id);
  if (!p) return;
  const next = moveToward(troop.x, troop.y, p.x, p.y, statsOf(troop).stepFP);
  troop.x = next.x;
  troop.y = next.y;
}

/**
 * Bodentruppe: Pfad holen (neu bei geänderter gridVersion oder neuem Ziel)
 * und einen Schritt entlang laufen. Mauer-Regel setzt wallTargetId.
 * @param {Troop} troop
 * @param {Battle} battle
 */
function moveGround(troop, battle) {
  const grid = battle.grid;
  const range = statsOf(troop).rangeFP;
  const goalId = currentGoalId(troop);
  if (!troop.path || troop.pathVersion !== grid.gridVersion || troop.pathTargetId !== goalId) {
    const start = cellAtFP(troop.x, troop.y);
    let result = findPath(grid, start, /** @type {number} */ (troop.targetId), range);
    troop.wallTargetId = null;
    if (!result.path && result.breakWall !== null) {
      troop.wallTargetId = result.breakWall;
      emit(battle, { t: 'breakWall', id: troop.id, wallId: result.breakWall });
      result = findPath(grid, start, result.breakWall, range);
    }
    troop.path = result.path;
    troop.pathIndex = result.path && result.path.length > 1 ? 1 : 0;
    troop.pathVersion = grid.gridVersion;
    troop.pathTargetId = currentGoalId(troop);
  }

  const step = statsOf(troop).stepFP;
  if (!troop.path) {
    // Notfall (kein Weg, keine Mauer): direkt auf das Ziel zu.
    const b = getBuilding(battle, currentGoalId(troop));
    if (b) {
      const c = cellCenterFP(grid.nearestCellOfBuilding(b, troop.x, troop.y));
      const next = moveToward(troop.x, troop.y, c.x, c.y, step);
      troop.x = next.x;
      troop.y = next.y;
    }
    return;
  }
  const index = Math.min(troop.pathIndex, troop.path.length - 1);
  const waypoint = cellCenterFP(troop.path[index]);
  const next = moveToward(troop.x, troop.y, waypoint.x, waypoint.y, step);
  troop.x = next.x;
  troop.y = next.y;
  if (next.x === waypoint.x && next.y === waypoint.y && troop.pathIndex < troop.path.length - 1) {
    troop.pathIndex += 1;
  }
}

/**
 * Deckt versteckte Gebäude (Blitzturm) auf, sobald die Truppe näher als
 * revealRange ist; danach bleiben sie sichtbar.
 * @param {Troop} troop
 * @param {Battle} battle
 */
function revealHidden(troop, battle) {
  for (const b of battle.buildings) {
    if (!b.alive || b.revealed) continue;
    const r = toFP(CONFIG.buildings[b.type].revealRange);
    if (battle.grid.distance2ToBuilding(b, troop.x, troop.y) < r * r) {
      b.revealed = true;
      emit(battle, { t: 'reveal', id: b.id, by: troop.id });
    }
  }
}

/**
 * Angriff mit Cooldown; erster Schlag sofort beim Erreichen.
 * @param {Troop} troop
 * @param {Battle} battle
 * @param {BattleBuilding} target
 */
function attack(troop, battle, target) {
  troop.state = 'attacking';
  if (troop.cooldown > 0) return;
  const def = CONFIG.troops[troop.type];
  const stats = statsOf(troop);
  troop.cooldown = stats.attackIntervalTicks;
  if (def.oneShot) {
    explode(battle, troop, target);
    return;
  }
  if (def.projectileTicks) {
    fireProjectile(battle, troop, target);
    return;
  }
  if (stats.splashFP > 0) {
    const p = impactPoint(target, troop.x, troop.y);
    splashBuildings(battle, p.x, p.y, stats.splashFP, (b) => hitDamage(troop, b), troop.id);
    return;
  }
  damageBuilding(battle, target, hitDamage(troop, target), troop.id);
}

/**
 * Kann eine Verteidigung diese Truppe treffen? (Luft/Boden, auf dem Feld)
 * @param {Troop} troop
 * @param {{type: string}} defense Gebäude mit Typ aus CONFIG.buildings
 * @returns {boolean}
 */
export function isTargetableBy(troop, defense) {
  if (troop.state !== 'moving' && troop.state !== 'attacking') return false;
  const def = CONFIG.buildings[defense.type];
  return troop.air ? def.hitsAir : def.hitsGround;
}

/**
 * Schaden an einer Truppe. Bei 0 HP: tot; Steingolem zerfällt in
 * Mini-Golems (sofort aktiv, ±offset Feld versetzt).
 * @param {Troop} troop
 * @param {number} dmg100
 * @param {Battle} battle
 * @param {number} [fromId] Gebäude-ID des Verursachers
 */
export function takeDamage(troop, dmg100, battle, fromId = 0) {
  if (troop.state !== 'moving' && troop.state !== 'attacking' && troop.state !== 'spawning') return;
  const dealt = Math.min(dmg100, troop.hp100);
  troop.hp100 -= dealt;
  emit(battle, { t: 'hit', from: fromId, to: troop.id, kind: 'troop', dmg: dealt });
  if (troop.hp100 > 0) return;
  troop.state = 'dead';
  emit(battle, { t: 'death', id: troop.id });
  const split = CONFIG.troops[troop.type].splitInto;
  if (!split) return;
  const offset = toFP(split.offset);
  const max = CONFIG.battle.fieldSize * FP - 1;
  /** @type {number[]} */
  const into = [];
  for (let i = 0; i < split.count; i++) {
    const dx = i % 2 === 0 ? -offset : offset;
    const x = Math.min(Math.max(troop.x + dx, 0), max);
    into.push(spawnTroop(battle, split.troop, troop.level, x, troop.y, { team: troop.team, immediate: true }).id);
  }
  emit(battle, { t: 'split', id: troop.id, into });
}
