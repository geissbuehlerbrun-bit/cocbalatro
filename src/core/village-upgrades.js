/**
 * Upgrades von Gebäuden (SPEC 5).
 * Allgemeine Regel: Kosten = Baukosten × 0.75 × (Zielstufe − 1), gerundet;
 * bezahlbar mit Gold, Energie oder gemischt.
 * Sonderlisten: Rathaus (nur Gold), Kaserne, Armeelager, Labor.
 */
import { CONFIG } from '../config.js';
import { roundDiv } from './fixed.js';
import { cloneVillage, fail, findBuilding, maxLevelFor } from './village-base.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {import('./village-base.js').Failure} Failure */

/**
 * @typedef {object} UpgradeQuote
 * @property {true} ok
 * @property {number} amount Preis
 * @property {string[]} allowedCurrencies ['gold'] oder ['gold','energy']
 * @property {number} toLevel Zielstufe
 */

/**
 * Preis für ein Gebäude eines Typs auf die Zielstufe (ohne Stufenprüfung).
 * @param {string} type
 * @param {number} toLevel ≥ 2
 * @returns {number | null} null, wenn es keinen Preis für diese Stufe gibt
 */
export function upgradePrice(type, toLevel) {
  const special = CONFIG.upgrades.special[type];
  if (special) {
    const list = special.costsGold ?? special.costs;
    return list[toLevel - 2] ?? null;
  }
  const base = CONFIG.buildings[type].cost;
  return roundDiv(base * CONFIG.upgrades.costFactorPct * (toLevel - 1), 100);
}

/**
 * Erlaubte Währungen für Upgrades eines Typs.
 * @param {string} type
 * @returns {string[]}
 */
export function upgradeCurrencies(type) {
  return type === 'rathaus' ? ['gold'] : ['gold', 'energy'];
}

/**
 * Kosten für das nächste Upgrade eines Gebäudes.
 * @param {Village} village
 * @param {number} id
 * @returns {UpgradeQuote | Failure}
 */
export function upgradeCost(village, id) {
  const b = findBuilding(village, id);
  if (!b) return fail('Gebäude nicht gefunden.');
  const def = CONFIG.buildings[b.type];
  const toLevel = b.level + 1;
  if (toLevel > def.maxLevel) return fail(`${def.name} ist schon auf der höchsten Stufe.`);
  if (toLevel > maxLevelFor(village, b.type)) {
    return fail(`Für ${def.name} Stufe ${toLevel} braucht es zuerst ein höheres Rathaus.`);
  }
  const amount = upgradePrice(b.type, toLevel);
  if (amount === null) return fail(`Für ${def.name} Stufe ${toLevel} gibt es keinen Preis.`);
  return { ok: true, amount, allowedCurrencies: upgradeCurrencies(b.type), toLevel };
}

/**
 * Upgradet ein Gebäude um eine Stufe. payGold + payEnergy muss genau den
 * Preis ergeben.
 * @param {Village} village
 * @param {number} id
 * @param {number} payGold
 * @param {number} payEnergy
 * @returns {{ok: true, village: Village} | Failure}
 */
export function upgrade(village, id, payGold, payEnergy) {
  const quote = upgradeCost(village, id);
  if (!quote.ok) return quote;
  if (!Number.isInteger(payGold) || !Number.isInteger(payEnergy) || payGold < 0 || payEnergy < 0) {
    return fail('Ungültige Bezahlung.');
  }
  if (payEnergy > 0 && !quote.allowedCurrencies.includes('energy')) {
    return fail('Das Rathaus kann nur mit Gold ausgebaut werden.');
  }
  if (payGold + payEnergy !== quote.amount) return fail(`Der Preis beträgt genau ${quote.amount}.`);
  if (payGold > village.gold) return fail('Nicht genug Gold.');
  if (payEnergy > village.energy) return fail('Nicht genug Energie.');

  const next = cloneVillage(village);
  const b = /** @type {import('./village-base.js').Building} */ (findBuilding(next, id));
  b.level = quote.toLevel;
  next.gold -= payGold;
  next.energy -= payEnergy;
  if (b.type === 'rathaus') next.townHallLevel = b.level;
  return { ok: true, village: next };
}

/**
 * Knopf «Alle Mauern upgraden»: schwächste Mauern zuerst (Stufe, dann ID),
 * jede um eine Stufe, so viele wie mit der gewählten Währung bezahlbar.
 * @param {Village} village
 * @param {'gold' | 'energy'} currency
 * @returns {{ok: true, village: Village, count: number} | Failure}
 */
export function upgradeAllWalls(village, currency) {
  if (currency !== 'gold' && currency !== 'energy') return fail('Unbekannte Währung.');
  const walls = village.buildings
    .filter((b) => b.type === 'mauer')
    .sort((a, b) => a.level - b.level || a.id - b.id);
  let current = village;
  let count = 0;
  for (const wall of walls) {
    const quote = upgradeCost(current, wall.id);
    if (!quote.ok) continue; // diese Mauer ist schon am Maximum
    const available = currency === 'gold' ? current.gold : current.energy;
    if (quote.amount > available) break; // folgende Mauern sind gleich teuer oder teurer
    const result = currency === 'gold'
      ? upgrade(current, wall.id, quote.amount, 0)
      : upgrade(current, wall.id, 0, quote.amount);
    if (!result.ok) break;
    current = result.village;
    count += 1;
  }
  return { ok: true, village: current === village ? cloneVillage(village) : current, count };
}
