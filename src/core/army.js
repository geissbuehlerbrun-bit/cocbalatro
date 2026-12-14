/**
 * Armee, Ausbildung und Forschung (SPEC 4, 5). Nur Logik, alle Funktionen
 * rein. Truppen sind dauerhaft; Ausbilden kostet Energie, Zurückgeben ist
 * gratis und ohne Rückerstattung.
 *
 * Army (reines JSON): { troops: { krieger: 10, bogenschuetze: 6, … } }
 */
import { CONFIG } from '../config.js';
import { damagePerHit, levelMul, stepPerTick, toFP, toHp100 } from './fixed.js';
import { cloneVillage, fail, highestLevelOf } from './village-base.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {import('./village-base.js').Failure} Failure */
/** @typedef {{troops: Record<string, number>}} Army */

/**
 * Startarmee gemäss SPEC 5.
 * @returns {Army}
 */
export function createStartArmy() {
  return { troops: { ...CONFIG.start.army } };
}

/**
 * @param {Army} army
 * @returns {Army}
 */
function cloneArmy(army) {
  return { troops: { ...army.troops } };
}

/**
 * Belegte Plätze.
 * @param {Army} army
 * @returns {number}
 */
export function slotsUsed(army) {
  let used = 0;
  for (const type of Object.keys(army.troops).sort()) {
    used += army.troops[type] * CONFIG.troops[type].slots;
  }
  return used;
}

/**
 * Plätze aus allen Armeelagern (laut CONFIG: Grundwert + capacityPerLevel pro Stufe).
 * @param {Village} village
 * @returns {number}
 */
export function slotsMax(village) {
  const def = CONFIG.buildings.armeelager;
  let max = 0;
  for (const b of village.buildings) {
    if (b.type === 'armeelager') max += def.capacity + def.capacityPerLevel * (b.level - 1);
  }
  return max;
}

/**
 * Energiekosten für eine Einheit.
 * @param {string} type
 * @returns {number}
 */
export function trainCost(type) {
  return CONFIG.troops[type].cost;
}

/**
 * Ist die Truppe mit der aktuellen Kaserne freigeschaltet?
 * @param {Village} village
 * @param {string} type
 * @returns {boolean}
 */
export function isUnlocked(village, type) {
  const troop = CONFIG.troops[type];
  return Boolean(troop?.trainable) && highestLevelOf(village, 'kaserne') >= troop.kaserneLevel;
}

/**
 * Bildet Truppen aus (dauerhaft zur Armee).
 * @param {Village} village
 * @param {Army} army
 * @param {string} type
 * @param {number} count
 * @returns {{ok: true, village: Village, army: Army} | Failure}
 */
export function train(village, army, type, count) {
  const troop = CONFIG.troops[type];
  if (!troop || !troop.trainable) return fail(`Unbekannte Truppe «${type}».`);
  if (!Number.isInteger(count) || count < 1) return fail('Ungültige Anzahl.');
  if (!isUnlocked(village, type)) {
    return fail(`${troop.name} braucht Kaserne Stufe ${troop.kaserneLevel}.`);
  }
  const free = slotsMax(village) - slotsUsed(army);
  if (troop.slots * count > free) return fail(`Nicht genug Platz im Armeelager (frei: ${free}).`);
  const cost = trainCost(type) * count;
  if (cost > village.energy) return fail('Nicht genug Energie.');

  const nextVillage = cloneVillage(village);
  nextVillage.energy -= cost;
  const nextArmy = cloneArmy(army);
  nextArmy.troops[type] = (nextArmy.troops[type] ?? 0) + count;
  return { ok: true, village: nextVillage, army: nextArmy };
}

/**
 * Gibt Truppen zurück (keine Rückerstattung).
 * @param {Army} army
 * @param {string} type
 * @param {number} count
 * @returns {{ok: true, army: Army} | Failure}
 */
export function dismiss(army, type, count) {
  const have = army.troops[type] ?? 0;
  if (!Number.isInteger(count) || count < 1) return fail('Ungültige Anzahl.');
  if (count > have) return fail('So viele Truppen hast du nicht.');
  const next = cloneArmy(army);
  if (have === count) delete next.troops[type];
  else next.troops[type] = have - count;
  return { ok: true, army: next };
}

/**
 * Kosten der nächsten Forschungsstufe.
 * @param {Village} village
 * @param {string} type
 * @returns {{ok: true, amount: number, toLevel: number} | Failure}
 */
export function researchCost(village, type) {
  const troop = CONFIG.troops[type];
  if (!troop || !troop.trainable) return fail(`Unbekannte Truppe «${type}».`);
  const toLevel = (village.research[type] ?? 1) + 1;
  if (toLevel > CONFIG.research.maxLevel) return fail(`${troop.name} ist voll erforscht.`);
  const labor = highestLevelOf(village, 'labor');
  if (labor === 0) return fail('Forschung braucht ein Labor.');
  if (toLevel > labor) return fail(`Stufe ${toLevel} braucht Labor Stufe ${toLevel}.`);
  return { ok: true, amount: CONFIG.research.costByLevel[toLevel], toLevel };
}

/**
 * Erforscht die nächste Stufe einer Truppe (kostet Energie).
 * @param {Village} village
 * @param {string} type
 * @returns {{ok: true, village: Village} | Failure}
 */
export function research(village, type) {
  const quote = researchCost(village, type);
  if (!quote.ok) return quote;
  if (quote.amount > village.energy) return fail('Nicht genug Energie.');
  const next = cloneVillage(village);
  next.energy -= quote.amount;
  next.research[type] = quote.toLevel;
  return { ok: true, village: next };
}

/**
 * Kampfwerte einer Truppe mit +15 % HP und Schaden pro Forschungsstufe.
 * Strecken in FP, HP/Schaden in hp100, Zeiten in Ticks.
 * @param {string} type
 * @param {number} researchLevel ab 1
 */
export function troopStats(type, researchLevel) {
  const t = CONFIG.troops[type];
  if (!t) throw new Error(`troopStats: unbekannte Truppe ${type}`);
  const pct = CONFIG.research.bonusPctPerLevel;
  const scale = (/** @type {number} */ v) => levelMul(v, researchLevel, pct);
  return {
    type,
    level: researchLevel,
    slots: t.slots,
    air: t.air,
    target: t.target,
    hp100: scale(toHp100(t.hp)),
    dmgPerHit100: t.attackInterval > 0 ? scale(damagePerHit(t.dps, t.attackInterval)) : 0,
    attackIntervalTicks: t.attackInterval,
    rangeFP: toFP(t.range),
    stepFP: stepPerTick(t.speed),
    splashFP: toFP(t.splashRadius),
    multiplierVsResource: t.multiplierVsResource ?? 1,
    oneShot: Boolean(t.oneShot),
    wallDamage100: scale(toHp100(t.wallDamage ?? 0)),
    buildingDamage100: scale(toHp100(t.buildingDamage ?? 0)),
    healPerPulse100: t.healPerSecond ? scale(damagePerHit(t.healPerSecond, t.attackInterval)) : 0,
    healRadiusFP: toFP(t.healRadius ?? 0),
    shootsOverWalls: Boolean(t.shootsOverWalls),
    splitInto: t.splitInto ? { ...t.splitInto } : null,
  };
}

/**
 * Prüft eine Armee (z. B. aus dem Netzwerk) gegen das Dorf.
 * @param {unknown} army
 * @param {Village} village
 * @returns {{ok: true} | Failure}
 */
export function validateArmy(army, village) {
  if (!army || typeof army !== 'object') return fail('Keine Armee.');
  const a = /** @type {Army} */ (army);
  if (!a.troops || typeof a.troops !== 'object' || Array.isArray(a.troops)) return fail('Truppenliste fehlt.');
  for (const type of Object.keys(a.troops).sort()) {
    const count = a.troops[type];
    if (!CONFIG.troops[type]?.trainable) return fail(`Unbekannte Truppe «${type}».`);
    if (!Number.isInteger(count) || count < 1) return fail(`Ungültige Anzahl für ${CONFIG.troops[type].name}.`);
    if (!isUnlocked(village, type)) return fail(`${CONFIG.troops[type].name} ist nicht freigeschaltet.`);
  }
  if (slotsUsed(a) > slotsMax(village)) return fail('Armee ist grösser als das Armeelager.');
  return { ok: true };
}
