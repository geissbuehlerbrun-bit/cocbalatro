/**
 * Prozent, Sterne, Beute und Prüfsumme eines Kampfs (SPEC 7, 9, 12).
 * Nur Ganzzahlen.
 */
import { CONFIG } from '../config.js';
import { checksum, fnv1a } from './hash.js';
import { splitKoboldLoot } from './economy.js';

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */

/**
 * @typedef {object} BattleResult
 * @property {number} stars
 * @property {number} percent
 * @property {boolean} townHallDestroyed
 * @property {number} ticksUsed
 * @property {{gold: number, energy: number}} loot
 * @property {number[]} destroyedIds
 * @property {string} endReason 'time' | 'complete' | 'noTroops' | 'surrender'
 * @property {number} checksum
 */

/**
 * Zerstörte / alle zählenden Gebäude (ohne Mauern und Fallen), abgerundet.
 * @param {Battle} battle
 * @returns {number}
 */
export function computePercent(battle) {
  let total = 0;
  let destroyed = 0;
  for (const b of battle.buildings) {
    if (!b.countsForPercent) continue;
    total += 1;
    if (!b.alive) destroyed += 1;
  }
  if (total === 0) return CONFIG.battle.stars.fullPercent;
  return Math.floor((destroyed * 100) / total);
}

/**
 * Sterne: ab 50 %, zerstörtes Rathaus, 100 %.
 * @param {number} percent
 * @param {boolean} townHallDestroyed
 * @returns {number}
 */
export function computeStars(percent, townHallDestroyed) {
  const { percentStar, fullPercent } = CONFIG.battle.stars;
  return (percent >= percentStar ? 1 : 0) + (townHallDestroyed ? 1 : 0) + (percent >= fullPercent ? 1 : 0);
}

/**
 * Beute-Menge pro Gebäude (nur Kobold-Kampf): 20 % im Rathaus, 80 %
 * gleichmässig auf die Lager der passenden Ressource; Rest der Teilung an
 * die Lager mit kleinerer ID. Gibt es kein passendes Lager, liegt alles im
 * Rathaus.
 * @param {Battle} battle
 * @param {{gold: number, energy: number}} koboldLoot
 * @returns {Map<number, {gold: number, energy: number}>} Gebäude-ID → Menge
 */
export function lootTable(battle, koboldLoot) {
  /** @type {Map<number, {gold: number, energy: number}>} */
  const table = new Map();
  const hall = battle.buildings.find((b) => CONFIG.buildings[b.type].townHall);
  const add = (/** @type {number} */ id, /** @type {'gold'|'energy'} */ res, /** @type {number} */ amount) => {
    const entry = table.get(id) ?? { gold: 0, energy: 0 };
    entry[res] += amount;
    table.set(id, entry);
  };
  const split = splitKoboldLoot(koboldLoot);
  for (const res of /** @type {const} */ (['gold', 'energy'])) {
    const total = koboldLoot[res];
    const stores = battle.buildings.filter((b) => CONFIG.buildings[b.type].lootResource === res);
    const hallShare = stores.length === 0 ? total : split.townHall[res];
    if (hall) add(hall.id, res, hallShare);
    const rest = total - hallShare;
    if (stores.length === 0) continue;
    const each = Math.floor(rest / stores.length);
    stores.forEach((b, i) => add(b.id, res, each + (i < rest - each * stores.length ? 1 : 0)));
  }
  return table;
}

/**
 * Beute = Menge × zugefügter Schaden / Max-HP, je Gebäude abgerundet.
 * @param {Battle} battle
 * @param {{gold: number, energy: number} | null} koboldLoot
 * @returns {{gold: number, energy: number}}
 */
export function computeLoot(battle, koboldLoot) {
  const loot = { gold: 0, energy: 0 };
  if (!koboldLoot) return loot;
  const table = lootTable(battle, koboldLoot);
  for (const b of battle.buildings) {
    const amount = table.get(b.id);
    if (!amount) continue;
    const damage = b.maxHp100 - b.hp100;
    loot.gold += Math.floor((amount.gold * damage) / b.maxHp100);
    loot.energy += Math.floor((amount.energy * damage) / b.maxHp100);
  }
  return loot;
}

/**
 * Ergebnis mit Prüfsumme über Ergebnis und alle Truppen-/Gebäude-HP.
 * @param {Battle & {koboldLoot: {gold: number, energy: number} | null, endReason: string}} battle
 * @returns {BattleResult}
 */
export function buildResult(battle) {
  const percent = computePercent(battle);
  const townHallDestroyed = battle.buildings.some((b) => CONFIG.buildings[b.type].townHall && !b.alive);
  const core = {
    stars: computeStars(percent, townHallDestroyed),
    percent,
    townHallDestroyed,
    ticksUsed: battle.tick,
    loot: computeLoot(battle, battle.koboldLoot),
    destroyedIds: battle.buildings.filter((b) => !b.alive && !b.isTrap).map((b) => b.id),
    endReason: battle.endReason,
  };
  const sum = checksum({
    result: core,
    troops: [...battle.troops].sort((a, b) => a.id - b.id).map((t) => [t.id, t.hp100, t.state]),
    buildings: battle.buildings.map((b) => [b.id, b.hp100, b.alive]),
  });
  return { ...core, checksum: sum };
}

/**
 * Kurze Prüfsumme des laufenden Kampfs (Tick, Truppen, Gebäude-HP, Vorrat).
 * Netz: alle CONFIG.net.hashEveryTicks festgehalten, damit der Host bei
 * einem Desync den Tick findet, ab dem zwei Geräte auseinanderliefen.
 * @param {Battle & {reserve: Record<string, number>}} battle
 * @returns {number}
 */
export function stateHash(battle) {
  let h = fnv1a(`t${battle.tick}`);
  for (const t of battle.troops) h = fnv1a(`${t.id},${t.x},${t.y},${t.hp100};`, h);
  for (const b of battle.buildings) h = fnv1a(`${b.hp100};`, h);
  for (const k of Object.keys(battle.reserve).sort()) h = fnv1a(`${k}${battle.reserve[k]};`, h);
  return h;
}
