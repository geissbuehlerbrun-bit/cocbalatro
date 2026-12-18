/**
 * Verteidigungen im Kampf (SPEC 5, 9). Pro Tick stepDefenses(battle):
 * erst fällige Geschosse, dann jede Verteidigung in ID-Reihenfolge.
 * Alle Werte über buildingStats(type, level); nur Ganzzahlen.
 */
import { CONFIG } from '../config.js';
import { FP, angleBucket, coneCos1000, dist2, inCone, roundDiv } from './fixed.js';
import { buildingStats } from './village-stats.js';
import { emit } from './battle-state.js';
import { isTargetableBy, takeDamage } from './troops.js';
import { spatialOf } from './spatial.js';
import { returnProjectile, takeProjectile } from './pools.js';

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */
/** @typedef {import('./troops.js').Troop} Troop */

/** @type {Map<string, import('./village-stats.js').BuildingStats>} reiner Rechen-Cache */
const statsCache = new Map();

/**
 * @param {BattleBuilding} b
 * @returns {import('./village-stats.js').BuildingStats}
 */
export function defenseStats(b) {
  const pct = b.powerPct ?? 100;
  const key = `${b.type}|${b.level}|${pct}`;
  let stats = statsCache.get(key);
  if (!stats) {
    stats = buildingStats(b.type, b.level);
    if (pct !== 100) stats = { ...stats, dmgPerHit100: roundDiv(stats.dmgPerHit100 * pct, 100) };
    statsCache.set(key, stats);
  }
  return stats;
}

/**
 * Mittelpunkt eines Gebäudes in FP.
 * @param {BattleBuilding} b
 * @returns {{x: number, y: number}}
 */
export function centerOf(b) {
  return { x: b.x * FP + (b.size * FP) / 2, y: b.y * FP + (b.size * FP) / 2 };
}

/**
 * Liegt die Truppe im Ring [minRange, range] um den Mittelpunkt?
 * @param {BattleBuilding} b
 * @param {Troop} t
 * @returns {boolean}
 */
function inRing(b, t) {
  const s = defenseStats(b);
  const c = centerOf(b);
  const d = dist2(c.x, c.y, t.x, t.y);
  return d <= s.rangeFP * s.rangeFP && d >= s.minRangeFP * s.minRangeFP;
}

/**
 * Ein Tick für alle Verteidigungen.
 * @param {Battle} battle
 */
export function stepDefenses(battle) {
  landDefenseProjectiles(battle);
  updateAllDefenses(battle);
}

/**
 * Jede lebende Verteidigung in ID-Reihenfolge.
 * @param {Battle} battle
 */
export function updateAllDefenses(battle) {
  for (const b of battle.buildings) {
    if (!b.alive || b.category !== 'defense') continue;
    updateDefense(b, battle);
  }
}

/**
 * Ein Tick für eine Verteidigung.
 * @param {BattleBuilding} b
 * @param {Battle} battle
 */
export function updateDefense(b, battle) {
  if (!b.revealed) {
    revealIfApproached(b, battle);
    if (!b.revealed) return;
  }
  if (b.cooldown > 0) b.cooldown -= 1;

  const index = spatialOf(battle);
  index.indexTroops();
  const current = index.troop(b.targetId);
  if (!current || !isTargetableBy(current, b) || !inRing(b, current)) {
    b.targetId = chooseTroop(b, battle);
  }
  if (b.targetId === null || b.cooldown > 0) return;
  const target = /** @type {Troop} */ (index.troop(b.targetId));
  const stats = defenseStats(b);
  b.cooldown = stats.attackIntervalTicks;
  if (stats.coneDeg > 0) fireCone(b, battle, target);
  else fireShot(b, battle, target);
}

/**
 * Nächste treffbare Truppe im Ring um den Mittelpunkt, Gleichstand kleinere ID.
 * @param {BattleBuilding} b
 * @param {Battle} battle
 * @returns {number | null}
 */
function chooseTroop(b, battle) {
  const c = centerOf(b);
  const best = spatialOf(battle).nearestTroop(c.x, c.y, defenseStats(b).rangeFP,
    (t) => isTargetableBy(t, b) && inRing(b, t));
  return best ? best.id : null;
}

/**
 * Deckt ein verstecktes Gebäude auf, sobald eine Truppe (nicht spawning)
 * näher als revealRange zum Gebäuderand ist.
 * @param {BattleBuilding} b
 * @param {Battle} battle
 */
function revealIfApproached(b, battle) {
  const r = defenseStats(b).revealRangeFP;
  for (const t of battle.troops) {
    if (t.state !== 'moving' && t.state !== 'attacking') continue;
    if (battle.grid.distance2ToBuilding(b, t.x, t.y) < r * r) {
      b.revealed = true;
      emit(battle, { t: 'reveal', id: b.id, by: t.id });
      return;
    }
  }
}

/**
 * Einzelschuss oder Mörser. Flugzeit 0 = sofortiger Treffer.
 * @param {BattleBuilding} b
 * @param {Battle} battle
 * @param {Troop} target
 */
function fireShot(b, battle, target) {
  const stats = defenseStats(b);
  const flight = stats.projectileTicks;
  const area = stats.splashFP > 0;
  emit(battle, {
    t: 'shoot', from: b.id, to: target.id, projectile: b.type, flightTicks: flight,
    x: target.x, y: target.y,
  });
  if (flight === 0 && !area) {
    takeDamage(target, stats.dmgPerHit100, battle, b.id);
    return;
  }
  const p = takeProjectile(battle);
  p.from = b.id;
  p.type = b.type;
  p.targetId = area ? null : target.id;
  p.x = target.x;
  p.y = target.y;
  p.impactTick = battle.tick + flight;
  p.dmg100 = stats.dmgPerHit100;
  p.splashFP = stats.splashFP;
  battle.defenseProjectiles.push(p);
}

/**
 * Flammenwerfer: Kegel in Richtung des Ziels, trifft alle Bodentruppen darin.
 * @param {BattleBuilding} b
 * @param {Battle} battle
 * @param {Troop} target
 */
function fireCone(b, battle, target) {
  const stats = defenseStats(b);
  const c = centerOf(b);
  b.facing = angleBucket(target.x - c.x, target.y - c.y);
  const cos = coneCos1000(stats.coneDeg);
  const r2 = stats.rangeFP * stats.rangeFP;
  const victims = battle.troops.filter((t) => isTargetableBy(t, b)
    && dist2(c.x, c.y, t.x, t.y) <= r2
    && inCone(b.facing, t.x - c.x, t.y - c.y, cos));
  emit(battle, { t: 'flame', from: b.id, dir: b.facing, hits: victims.map((t) => t.id) });
  for (const t of victims) takeDamage(t, stats.dmgPerHit100, battle, b.id);
}

/**
 * Lässt fällige Geschosse der Verteidigung einschlagen.
 * Einzelschuss: trifft das Ziel, wo es jetzt ist (Zielsuche), ausser es ist
 * tot. Mörser: Fläche am Punkt des Abschusses, nur Bodentruppen.
 * @param {Battle} battle
 */
export function landDefenseProjectiles(battle) {
  const list = battle.defenseProjectiles;
  if (list.length === 0) return;
  const index = spatialOf(battle);
  index.indexTroops();
  // fällige Geschosse in Reihenfolge abarbeiten, die übrigen ohne neue Liste behalten
  let keep = 0;
  const count = list.length;
  for (let k = 0; k < count; k++) {
    const p = list[k];
    if (p.impactTick > battle.tick) {
      list[keep++] = p;
      continue;
    }
    landOne(battle, index, p);
    returnProjectile(battle, p);
  }
  list.length = keep;
}

/**
 * Ein fälliges Geschoss der Verteidigung einschlagen lassen.
 * @param {Battle} battle
 * @param {import('./spatial.js').SpatialIndex} index
 * @param {import('./pools.js').Projectile} p
 */
function landOne(battle, index, p) {
  if (p.targetId !== null) {
    const t = index.troop(p.targetId);
    if (!t || (t.state !== 'moving' && t.state !== 'attacking')) {
      emit(battle, { t: 'fizzle', from: p.from, x: p.x, y: p.y });
      return;
    }
    emit(battle, { t: 'impact', from: p.from, x: t.x, y: t.y, r: 0 });
    takeDamage(t, p.dmg100, battle, p.from);
    return;
  }
  emit(battle, { t: 'impact', from: p.from, x: p.x, y: p.y, r: p.splashFP });
  const r2 = p.splashFP * p.splashFP;
  const hitsGround = CONFIG.buildings[p.type].hitsGround;
  const hitsAir = CONFIG.buildings[p.type].hitsAir;
  // Opfer zuerst bestimmen (wie früher), dann Schaden in ID-Reihenfolge
  const troops = battle.troops;
  const n = troops.length;
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const t = troops[i];
    if ((t.state === 'moving' || t.state === 'attacking') && (t.air ? hitsAir : hitsGround)
      && dist2(p.x, p.y, t.x, t.y) <= r2) VICTIMS[hits++] = t;
  }
  for (let i = 0; i < hits; i++) takeDamage(VICTIMS[i], p.dmg100, battle, p.from);
  VICTIMS.length = 0;
}

/** @type {Troop[]} wiederverwendete Opferliste (Mörser) */
const VICTIMS = [];
