/**
 * Tutorial in Bauphase A von Ante 1 (SPEC 8): Kanone gratis platzieren,
 * gratis auf Stufe 2 upgraden, 3 Krieger gratis ausbilden. Gilt pro Seite
 * (im 2vs2 für das gemeinsame Dorf).
 */
import { CONFIG } from '../config.js';
import { train, trainCost } from './army.js';
import { autoPlace, placeNew, upgradeCost, upgrade } from './village.js';

/** @typedef {import('./match-phases.js').Side} Side */
/** @typedef {import('./match-phases.js').MatchEvent} MatchEvent */

/**
 * Schritt 1: Gratis-Kanone. x/y = null → automatisch neben das Rathaus.
 * Verändert side bei Erfolg.
 * @param {Side} side
 * @param {number | null} x
 * @param {number | null} y
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function tutorialPlace(side, x, y) {
  if (side.tutorial.kanone) return { ok: false, reason: 'Die Gratis-Kanone ist schon platziert.' };
  const type = CONFIG.tutorial.freeBuilding;
  const v = side.village;
  const free = { ...v, gold: v.gold + CONFIG.buildings[type].cost };
  const placed = placeNew(free, type, x, y);
  if (!placed.ok) return placed;
  let village = placed.village;
  if (x === null || y === null) {
    const auto = autoPlace(village, placed.id);
    if (!auto.ok) return auto;
    village = auto.village;
  }
  side.village = { ...village, gold: v.gold };
  side.tutorial.kanone = true;
  side.tutorial.kanoneId = placed.id;
  return { ok: true };
}

/**
 * Schritt 2: Gratis-Upgrade der Tutorial-Kanone auf Stufe 2.
 * @param {Side} side
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function tutorialUpgrade(side) {
  const t = side.tutorial;
  if (!t.kanone || t.kanoneId === null) return { ok: false, reason: 'Zuerst die Kanone platzieren.' };
  if (t.upgrade) return { ok: false, reason: 'Das Gratis-Upgrade ist schon erledigt.' };
  const v = side.village;
  const kanone = v.buildings.find((b) => b.id === t.kanoneId);
  if (!kanone || kanone.level >= CONFIG.tutorial.freeUpgradeToLevel) {
    return { ok: false, reason: 'Die Tutorial-Kanone kann nicht mehr gratis verbessert werden.' };
  }
  const quote = upgradeCost(v, kanone.id);
  if (!quote.ok) return quote;
  const r = upgrade({ ...v, gold: v.gold + quote.amount }, kanone.id, quote.amount, 0);
  if (!r.ok) return r;
  side.village = { ...r.village, gold: v.gold };
  t.upgrade = true;
  return { ok: true };
}

/**
 * Schritt 3: Gratis-Truppen (3 Krieger). Braucht freie Plätze.
 * @param {Side} side
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function tutorialTrain(side) {
  if (side.tutorial.troops) return { ok: false, reason: 'Die Gratis-Truppen sind schon ausgebildet.' };
  const v = side.village;
  let village = v;
  let army = side.army;
  for (const type of Object.keys(CONFIG.tutorial.freeTroops).sort()) {
    const count = CONFIG.tutorial.freeTroops[type];
    const cost = trainCost(type) * count;
    const r = train({ ...village, energy: village.energy + cost }, army, type, count);
    if (!r.ok) return r;
    village = { ...r.village, energy: village.energy };
    army = r.army;
  }
  side.village = { ...village, energy: v.energy };
  side.army = army;
  side.tutorial.troops = true;
  return { ok: true };
}

/**
 * Option «kurz»: alle offenen Schritte automatisch (Kanone neben das
 * Rathaus). Verändert side.
 * @param {Side} side
 * @param {MatchEvent[]} events
 */
export function autoTutorial(side, events) {
  const steps = [
    () => (side.tutorial.kanone ? { ok: true } : tutorialPlace(side, null, null)),
    () => (side.tutorial.upgrade ? { ok: true } : tutorialUpgrade(side)),
    () => (side.tutorial.troops ? { ok: true } : tutorialTrain(side)),
  ];
  for (const step of steps) {
    const r = step();
    if (!r.ok) events.push({ type: 'tutorialFailed', sideId: side.sideId, reason: r.reason });
  }
  events.push({ type: 'tutorialDone', sideId: side.sideId, auto: true });
}
