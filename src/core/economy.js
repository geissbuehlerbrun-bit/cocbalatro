/**
 * Wirtschaft von Kobold-Raid (SPEC 3, 7, 10). Reine Funktionen, nur
 * Ganzzahlen. Alle Zahlen kommen aus CONFIG.economy und CONFIG.match.
 */
import { CONFIG } from '../config.js';
import { idiv } from './fixed.js';
import { addResources } from './village.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {{gold: number, energy: number}} Amount */

/** Kobold-Arten im Match-Zustand → Schlüssel in CONFIG.economy.koboldLoot. */
const KOBOLD_KEYS = Object.freeze({ lager: 'camp', festung: 'fortress' });

/**
 * Beute-Faktor in Prozent für eine Ante (ab Ante 5 der letzte Wert).
 * @param {number} ante ab 1
 * @returns {number}
 */
export function lootFactorPct(ante) {
  const list = CONFIG.economy.lootFactorPctByAnte;
  return list[Math.min(Math.max(ante, 1), list.length) - 1];
}

/**
 * Volle Beute eines Kobold-Dorfs (alles zerstört), abgerundet.
 * Ante 1: Lager 400/250, Festung 700/400; Ante 2 ×1.5 usw.
 * @param {'lager' | 'festung'} art
 * @param {number} ante
 * @returns {Amount}
 */
export function lootForKobold(art, ante) {
  const key = KOBOLD_KEYS[art];
  if (!key) throw new Error(`Unbekannte Kobold-Art «${art}».`);
  const base = CONFIG.economy.koboldLoot[key];
  const pct = lootFactorPct(ante);
  return { gold: idiv(base.gold * pct, 100), energy: idiv(base.energy * pct, 100) };
}

/**
 * Einkommen nach jedem Raid: Grundeinkommen + alle Goldminen und
 * Energiegeneratoren. Gebäude im Inventar (nicht platziert) zählen nicht.
 * @param {Village} village
 * @returns {Amount & {base: Amount, mines: number, generators: number}}
 */
export function incomeAfterRaid(village) {
  const base = CONFIG.economy.baseIncomePerRaid;
  const mine = CONFIG.buildings.goldmine;
  const gen = CONFIG.buildings.energiegenerator;
  let mines = 0;
  let generators = 0;
  for (const b of village.buildings) {
    if (b.x === null) continue;
    if (b.type === 'goldmine') mines += mine.producesGold + mine.producesGoldPerLevel * (b.level - 1);
    if (b.type === 'energiegenerator') {
      generators += gen.producesEnergy + gen.producesEnergyPerLevel * (b.level - 1);
    }
  }
  return {
    gold: base.gold + mines,
    energy: base.energy + generators,
    base: { gold: base.gold, energy: base.energy },
    mines,
    generators,
  };
}

/**
 * Trotz-Bonus für den Verlierer eines PvP: 150 Gold / 100 Energie × Ante.
 * @param {number} ante
 * @returns {Amount}
 */
export function trotzBonus(ante) {
  const bonus = CONFIG.match.defianceBonus;
  return { gold: bonus.goldPerAnte * ante, energy: bonus.energyPerAnte * ante };
}

/**
 * Schreibt Gold und Energie gut, gekappt an der Lagergrenze.
 * @param {Village} village
 * @param {number} gold
 * @param {number} energy
 * @returns {{village: Village, lostGold: number, lostEnergy: number}}
 */
export function applyIncome(village, gold, energy) {
  if (!Number.isInteger(gold) || !Number.isInteger(energy) || gold < 0 || energy < 0) {
    throw new Error('applyIncome: nur ganze, nicht negative Beträge.');
  }
  const r = addResources(village, gold, energy);
  return { village: r.village, lostGold: r.lostGold, lostEnergy: r.lostEnergy };
}

/**
 * Teilt die Kobold-Beute: 20 % ins Rathaus, 80 % auf die Lager (SPEC 7),
 * abgerundet; der Rundungsrest gehört zu den Lagern.
 * @param {Amount} total
 * @returns {{townHall: Amount, storages: Amount}}
 */
export function splitKoboldLoot(total) {
  const pct = CONFIG.kobold.loot.townHallPct;
  const townHall = { gold: idiv(total.gold * pct, 100), energy: idiv(total.energy * pct, 100) };
  return { townHall, storages: { gold: total.gold - townHall.gold, energy: total.energy - townHall.energy } };
}
