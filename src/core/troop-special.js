/**
 * Sonderregeln einzelner Truppen (SPEC 4): Sprengmeister-Explosion,
 * Katapult-Geschosse, Heiler. Wird von troops.js aufgerufen.
 */
import { returnProjectile, takeProjectile } from './pools.js';
import { CONFIG } from '../config.js';
import { dist2, moveToward, toFP } from './fixed.js';
import { troopStats } from './army.js';
import { damageBuilding, emit, getBuilding, impactPoint, splashBuildings } from './battle-state.js';

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */
/** @typedef {import('./troops.js').Troop} Troop */

/** @type {Map<string, ReturnType<typeof troopStats>>} reiner Rechen-Cache */
const statsCache = new Map();

/**
 * Kampfwerte einer Truppe (gecacht pro Typ und Stufe).
 * @param {Troop} troop
 * @returns {ReturnType<typeof troopStats>}
 */
export function statsOf(troop) {
  const key = `${troop.type}|${troop.level}`;
  let stats = statsCache.get(key);
  if (!stats) {
    stats = troopStats(troop.type, troop.level);
    statsCache.set(key, stats);
  }
  return stats;
}

/**
 * Sprengmeister: Explosion am Treffpunkt. Mauern bekommen wallDamage,
 * andere Gebäude buildingDamage (jeweils mit Forschungsbonus). Danach stirbt
 * er (ohne Abspaltung o. Ä.).
 * @param {Battle} battle
 * @param {Troop} troop
 * @param {BattleBuilding} target
 */
export function explode(battle, troop, target) {
  const stats = statsOf(troop);
  const p = impactPoint(target, troop.x, troop.y);
  emit(battle, { t: 'explode', id: troop.id, x: p.x, y: p.y, r: stats.splashFP });
  splashBuildings(battle, p.x, p.y, stats.splashFP,
    (b) => (b.isWall ? stats.wallDamage100 : stats.buildingDamage100), troop.id);
  troop.hp100 = 0;
  troop.state = 'dead';
  emit(battle, { t: 'death', id: troop.id });
}

/**
 * Schaden eines Treffers an einem Gebäude (Plünderer ×2 an Wirtschaft).
 * @param {Troop} troop
 * @param {BattleBuilding} b
 * @returns {number}
 */
export function hitDamage(troop, b) {
  const stats = statsOf(troop);
  return b.category === 'economy' ? stats.dmgPerHit100 * stats.multiplierVsResource : stats.dmgPerHit100;
}

/**
 * Katapult: Geschoss abfeuern; der Schaden fällt nach projectileTicks.
 * @param {Battle} battle
 * @param {Troop} troop
 * @param {BattleBuilding} target
 */
export function fireProjectile(battle, troop, target) {
  const p = impactPoint(target, troop.x, troop.y);
  const impactTick = battle.tick + CONFIG.troops[troop.type].projectileTicks;
  const stats = statsOf(troop);
  const shot = takeProjectile(battle);
  shot.from = troop.id;
  shot.type = troop.type;
  shot.targetId = target.id;
  shot.x = p.x;
  shot.y = p.y;
  shot.impactTick = impactTick;
  shot.dmg100 = stats.dmgPerHit100;
  shot.splashFP = stats.splashFP;
  battle.projectiles.push(shot);
  emit(battle, { t: 'shoot', from: troop.id, to: target.id, x: p.x, y: p.y, impactTick });
}

/**
 * Lässt fällige Geschosse einschlagen. Ist das Ziel schon zerstört, verpufft
 * das Geschoss.
 * @param {Battle} battle
 */
export function updateProjectiles(battle) {
  const list = battle.projectiles;
  let keep = 0;
  const count = list.length;
  for (let k = 0; k < count; k++) {
    const p = list[k];
    if (p.impactTick > battle.tick) {
      list[keep++] = p;
      continue;
    }
    const target = getBuilding(battle, p.targetId);
    if (!target || !target.alive) {
      emit(battle, { t: 'fizzle', from: p.from, x: p.x, y: p.y });
    } else {
      emit(battle, { t: 'impact', from: p.from, x: p.x, y: p.y, r: p.splashFP });
      const dmg = p.dmg100;
      if (p.splashFP > 0) splashBuildings(battle, p.x, p.y, p.splashFP, () => dmg, p.from);
      else damageBuilding(battle, target, dmg, p.from);
    }
    returnProjectile(battle, p);
  }
  list.length = keep;
}

/**
 * Ist die Truppe eine lebende, sichtbare Bodentruppe?
 * @param {Troop} t
 * @returns {boolean}
 */
function isActiveGround(t) {
  return !t.air && (t.state === 'moving' || t.state === 'attacking');
}

/**
 * Heiler: folgt der nächsten lebenden Bodentruppe (Gleichstand kleinere ID),
 * hält followDistance Abstand und heilt alle attackInterval Ticks alle
 * Bodentruppen in healRadius. Nie über Max-HP; keine Luft, keine Heiler.
 * @param {Battle} battle
 * @param {Troop} troop
 */
export function updateHealer(battle, troop) {
  const def = CONFIG.troops[troop.type];
  const stats = statsOf(troop);
  const followed = battle.troops.find((t) => t.id === troop.followId);
  if (!followed || !isActiveGround(followed)) {
    troop.followId = null;
    let best = null;
    let bestD = Infinity;
    for (const t of battle.troops) {
      if (!isActiveGround(t)) continue;
      const d = dist2(troop.x, troop.y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    if (best) {
      troop.followId = best.id;
      emit(battle, { t: 'follow', id: troop.id, followId: best.id });
    }
  }
  troop.state = 'moving';
  const leader = battle.troops.find((t) => t.id === troop.followId);
  if (leader) {
    const keep = toFP(def.followDistance);
    if (dist2(troop.x, troop.y, leader.x, leader.y) > keep * keep) {
      const p = moveToward(troop.x, troop.y, leader.x, leader.y, stats.stepFP);
      troop.x = p.x;
      troop.y = p.y;
    }
  }
  if (troop.cooldown > 0) return;
  troop.cooldown = stats.attackIntervalTicks;
  const r2 = stats.healRadiusFP * stats.healRadiusFP;
  for (const t of battle.troops) {
    if (!isActiveGround(t) || t.hp100 >= t.maxHp100) continue;
    if (dist2(troop.x, troop.y, t.x, t.y) > r2) continue;
    const amount = Math.min(stats.healPerPulse100, t.maxHp100 - t.hp100);
    t.hp100 += amount;
    emit(battle, { t: 'heal', from: troop.id, to: t.id, amount });
  }
}
