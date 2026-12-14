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

  const current = battle.troops.find((t) => t.id === b.targetId);
  if (!current || !isTargetableBy(current, b) || !inRing(b, current)) {
    b.targetId = chooseTroop(b, battle);
  }
  if (b.targetId === null || b.cooldown > 0) return;
  const target = /** @type {Troop} */ (battle.troops.find((t) => t.id === b.targetId));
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
  let best = null;
  let bestD = Infinity;
  for (const t of battle.troops) {
    if (!isTargetableBy(t, b) || !inRing(b, t)) continue;
    const d = dist2(c.x, c.y, t.x, t.y);
    if (d < bestD || (d === bestD && best !== null && t.id < best.id)) {
      bestD = d;
      best = t;
    }
  }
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
  battle.defenseProjectiles.push({
    from: b.id, type: b.type, targetId: area ? null : target.id,
    x: target.x, y: target.y, impactTick: battle.tick + flight,
    dmg100: stats.dmgPerHit100, splashFP: stats.splashFP,
  });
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
  const due = battle.defenseProjectiles.filter((p) => p.impactTick <= battle.tick);
  battle.defenseProjectiles = battle.defenseProjectiles.filter((p) => p.impactTick > battle.tick);
  for (const p of due) {
    if (p.targetId !== null) {
      const t = battle.troops.find((x) => x.id === p.targetId);
      if (!t || (t.state !== 'moving' && t.state !== 'attacking')) {
        emit(battle, { t: 'fizzle', from: p.from, x: p.x, y: p.y });
        continue;
      }
      emit(battle, { t: 'impact', from: p.from, x: t.x, y: t.y, r: 0 });
      takeDamage(t, p.dmg100, battle, p.from);
      continue;
    }
    emit(battle, { t: 'impact', from: p.from, x: p.x, y: p.y, r: p.splashFP });
    const r2 = p.splashFP * p.splashFP;
    const hitsGround = CONFIG.buildings[p.type].hitsGround;
    const hitsAir = CONFIG.buildings[p.type].hitsAir;
    const victims = battle.troops.filter((t) => (t.state === 'moving' || t.state === 'attacking')
      && (t.air ? hitsAir : hitsGround) && dist2(p.x, p.y, t.x, t.y) <= r2);
    for (const t of victims) takeDamage(t, p.dmg100, battle, p.from);
  }
}
