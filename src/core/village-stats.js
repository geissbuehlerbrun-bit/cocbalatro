/**
 * Kampfwerte von Gebäuden je Stufe, als Ganzzahlen für die Simulation
 * (SPEC 5, 9). HP und Schaden in hp100, Strecken in FP, Zeiten in Ticks.
 */
import { CONFIG } from '../config.js';
import { damagePerHit, levelMul, toFP, toHp100 } from './fixed.js';

/**
 * @typedef {object} BuildingStats
 * @property {string} type
 * @property {number} level
 * @property {string} category
 * @property {number} size
 * @property {number} hp100
 * @property {number} dmgPerHit100
 * @property {number} attackIntervalTicks
 * @property {number} rangeFP
 * @property {number} minRangeFP
 * @property {number} splashFP
 * @property {number} coneDeg
 * @property {boolean} hitsGround
 * @property {boolean} hitsAir
 * @property {boolean} hidden
 * @property {number} revealRangeFP
 * @property {boolean} countsForPercent
 * @property {number} triggerRadiusFP   Fallen
 * @property {number} trapDamage100     Fallen (Bombe, Luftmine)
 * @property {number} trapDelayTicks    Fallen
 * @property {number} effectRadiusFP    Federfalle
 * @property {number} maxSlotsRemoved   Federfalle
 * @property {number} projectileTicks   Geschossflug in Ticks (0 = sofort)
 */

/**
 * HP-Bonus in Prozent pro Stufe für einen Typ.
 * @param {string} type
 * @returns {number}
 */
function hpBonusPct(type) {
  return CONFIG.buildings[type].hpBonusPctPerLevel
    ?? CONFIG.upgrades.special[type]?.hpBonusPctPerLevel ?? CONFIG.upgrades.bonusPctPerLevel;
}

/**
 * HP eines Gebäudes auf einer Stufe, in hp100.
 * @param {string} type
 * @param {number} level
 * @returns {number}
 */
function hp100For(type, level) {
  const def = CONFIG.buildings[type];
  if (def.hpByLevel) return toHp100(def.hpByLevel[level - 1]);
  if (def.hpPerLevel) return toHp100(def.hp + def.hpPerLevel * (level - 1));
  return levelMul(toHp100(def.hp), level, hpBonusPct(type));
}

/**
 * Werte eines Gebäudetyps auf einer Stufe.
 * @param {string} type
 * @param {number} level
 * @returns {BuildingStats}
 */
export function buildingStats(type, level) {
  const def = CONFIG.buildings[type];
  if (!def) throw new Error(`buildingStats: unbekannter Typ ${type}`);
  const pct = CONFIG.upgrades.bonusPctPerLevel;
  const dmg = def.attackInterval > 0 ? damagePerHit(def.dps, def.attackInterval) : 0;
  return {
    type,
    level,
    category: def.category,
    size: def.size,
    hp100: hp100For(type, level),
    dmgPerHit100: levelMul(dmg, level, pct),
    attackIntervalTicks: def.attackInterval,
    rangeFP: toFP(def.range),
    minRangeFP: toFP(def.minRange),
    splashFP: toFP(def.splashRadius),
    coneDeg: def.coneDeg,
    hitsGround: def.hitsGround,
    hitsAir: def.hitsAir,
    hidden: def.hidden,
    revealRangeFP: toFP(def.revealRange),
    countsForPercent: def.countsForPercent,
    triggerRadiusFP: toFP(def.triggerRadius ?? 0),
    trapDamage100: levelMul(toHp100(def.damage ?? 0), level, pct),
    trapDelayTicks: def.delayTicks ?? 0,
    effectRadiusFP: toFP(def.effectRadius ?? 0),
    maxSlotsRemoved: def.maxSlotsRemoved ?? 0,
    projectileTicks: def.projectileTicks,
  };
}

/**
 * Gebäude, die für die Prozent-Wertung zählen (ohne Mauern, Fallen und
 * Gebäude im Inventar), nach ID sortiert.
 * @param {import('./village-base.js').Village} village
 * @returns {import('./village-base.js').Building[]}
 */
export function percentBuildings(village) {
  return village.buildings
    .filter((b) => b.x !== null && CONFIG.buildings[b.type].countsForPercent)
    .sort((a, b) => a.id - b.id)
    .map((b) => ({ ...b }));
}
