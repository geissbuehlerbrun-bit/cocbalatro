/**
 * Kobold-Dörfer (SPEC 7): baut aus einem Layout (data/kobold-layouts.js)
 * ein Village-Objekt wie beim Spieler, berechnet die Beute und wählt die
 * Layouts einer Ante deterministisch aus dem Seed.
 *
 * Gebäudestufe = Ante (höchstens CONFIG.kobold.maxBuildingLevel).
 * Neuheiten pro Ante kommen aus den Slots des Layouts:
 *   Lager:   ab Ante 2 je Ante +1 Verteidigung, abwechselnd Bogenturm/Kanone
 *   Festung: gemäss CONFIG.kobold.fortress.additionsFromAnte (kumulativ)
 */
import { CONFIG } from '../config.js';
import { KOBOLD_LAYOUTS } from '../../data/kobold-layouts.js';
import { lootForKobold, splitKoboldLoot } from './economy.js';
import { roundDiv } from './fixed.js';
import { Rng } from './rng.js';
import { VILLAGE_VERSION } from './village-base.js';

/** @typedef {'lager' | 'festung'} KoboldArt */
/** @typedef {import('../../data/kobold-layouts.js').KoboldLayout} KoboldLayout */
/** @typedef {import('../../data/kobold-layouts.js').LayoutSlot} LayoutSlot */
/** @typedef {import('./village-base.js').Village} Village */

/** Arten in fester Reihenfolge. */
export const KOBOLD_ARTS = Object.freeze(/** @type {KoboldArt[]} */ (['lager', 'festung']));

/**
 * CONFIG-Block einer Art.
 * @param {KoboldArt} art
 */
function artConfig(art) {
  if (art === 'lager') return CONFIG.kobold.camp;
  if (art === 'festung') return CONFIG.kobold.fortress;
  throw new Error(`Unbekannte Kobold-Art «${art}».`);
}

/**
 * Gebäudestufe der Kobolde in einer Ante.
 * @param {number} ante
 * @returns {number}
 */
export function koboldLevel(ante) {
  return Math.min(Math.max(ante, 1), CONFIG.kobold.maxBuildingLevel);
}

/**
 * Layout nach ID (z. B. 'festung-2').
 * @param {KoboldArt} art
 * @param {string} layoutId
 * @returns {KoboldLayout}
 */
export function getLayout(art, layoutId) {
  artConfig(art);
  const layout = KOBOLD_LAYOUTS[art].find((l) => l.id === layoutId);
  if (!layout) throw new Error(`Unbekanntes Kobold-Layout «${layoutId}».`);
  return layout;
}

/**
 * Neuheiten, die bis zu dieser Ante dazukommen: [{type, fromAnte}].
 * @param {KoboldArt} art
 * @param {number} ante
 * @returns {Array<{type: string, fromAnte: number}>}
 */
export function extrasForAnte(art, ante) {
  /** @type {Array<{type: string, fromAnte: number}>} */
  const extras = [];
  if (art === 'lager') {
    const { extraDefensePerAnteFrom: from, extraDefenseCycle: cycle } = CONFIG.kobold.camp;
    for (let a = from; a <= ante; a++) extras.push({ type: cycle[(a - from) % cycle.length], fromAnte: a });
    return extras;
  }
  const additions = CONFIG.kobold.fortress.additionsFromAnte;
  for (const key of Object.keys(additions).map(Number).sort((a, b) => a - b)) {
    if (key > ante) continue;
    for (const type of Object.keys(additions[key]).sort()) {
      for (let i = 0; i < additions[key][type]; i++) extras.push({ type, fromAnte: key });
    }
  }
  return extras;
}

/**
 * Slots für die Neuheiten einer Ante. Im Lager gibt es Slots bis Ante 8
 * (mehr Antes sind mit höchstens 5 Leben nicht möglich); fehlt trotzdem
 * einer, bleibt es bei den vorhandenen.
 * @param {KoboldArt} art
 * @param {KoboldLayout} layout
 * @param {number} ante
 * @returns {LayoutSlot[]}
 */
export function slotsForAnte(art, layout, ante) {
  const free = [...layout.slots];
  /** @type {LayoutSlot[]} */
  const chosen = [];
  for (const extra of extrasForAnte(art, ante)) {
    const index = free.findIndex((s) => s.type === extra.type && s.fromAnte === extra.fromAnte);
    if (index < 0) {
      if (art === 'festung') throw new Error(`${layout.id}: kein Slot für ${extra.type} ab Ante ${extra.fromAnte}.`);
      continue;
    }
    chosen.push(free[index]);
    free.splice(index, 1);
  }
  return chosen;
}

/**
 * Kobold-Dorf als Village-Objekt (wie beim Spieler). Das Kobold-Rathaus
 * trägt seine Basis-HP der Art (1000 Lager / 1500 Festung) als hp; der
 * Kampf rechnet +20 % pro Stufe dazu.
 * @param {KoboldArt} art
 * @param {string} layoutId
 * @param {number} ante
 * @returns {Village}
 */
export function buildKoboldVillage(art, layoutId, ante) {
  const cfg = artConfig(art);
  const layout = getLayout(art, layoutId);
  const level = koboldLevel(ante);
  const entries = [...layout.buildings, ...slotsForAnte(art, layout, ante)];
  const buildings = entries.map((b, i) => {
    const def = CONFIG.buildings[b.type];
    /** @type {import('./village-base.js').Building & {hp?: number, powerPct?: number}} */
    const building = { id: i + 1, type: b.type, level: Math.min(level, def.maxLevel), x: b.x, y: b.y };
    if (def.townHall) building.hp = cfg.townHallHp;
    if (def.category === 'defense') {
      building.powerPct = CONFIG.kobold.defensePowerPct;
      building.hp = roundDiv(def.hp * building.powerPct, 100);
    }
    return building;
  });
  return {
    version: VILLAGE_VERSION,
    townHallLevel: level,
    gold: 0,
    energy: 0,
    buildings,
    research: {},
    nextBuildingId: buildings.length + 1,
  };
}

/**
 * Volle Beute eines Kobold-Dorfs (Beute-Faktor der Ante) und ihre
 * Aufteilung: 20 % Rathaus, 80 % Lager. Für createBattle({koboldLoot}).
 * @param {KoboldArt} art
 * @param {number} ante
 * @returns {{gold: number, energy: number, townHall: {gold: number, energy: number},
 *   storages: {gold: number, energy: number}}}
 */
export function koboldLoot(art, ante) {
  const total = lootForKobold(art, ante);
  return { ...total, ...splitKoboldLoot(total) };
}

/**
 * Layouts einer Ante, nur aus Seed und Ante: Alle Spieler greifen in
 * derselben Runde dasselbe Layout an.
 * @param {number} seed
 * @param {number} ante
 * @returns {{lager: string, festung: string}}
 */
export function pickLayouts(seed, ante) {
  const rng = new Rng(seed).fork(`kobold|${ante}`);
  return {
    lager: KOBOLD_LAYOUTS.lager[rng.int(0, KOBOLD_LAYOUTS.lager.length - 1)].id,
    festung: KOBOLD_LAYOUTS.festung[rng.int(0, KOBOLD_LAYOUTS.festung.length - 1)].id,
  };
}
