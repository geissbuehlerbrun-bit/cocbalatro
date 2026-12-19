/**
 * Tutorial in Bauphase A von Ante 1 (SPEC 8): Kanone gratis platzieren,
 * gratis auf Stufe 2 upgraden, 3 Krieger gratis ausbilden (einzeln, je ein
 * tutorialTrain). Gilt pro Seite und je einmal (im 2vs2 für das gemeinsame
 * Dorf: wer zuerst tippt, erledigt den Schritt für beide).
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
export function tutorialPlaceCannon(side, x, y) {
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
export function tutorialUpgradeCannon(side) {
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

/** Gratis-Truppen der Reihe nach (z. B. krieger, krieger, krieger). */
function freeTroopList() {
  /** @type {string[]} */
  const list = [];
  for (const type of Object.keys(CONFIG.tutorial.freeTroops).sort()) {
    for (let i = 0; i < CONFIG.tutorial.freeTroops[type]; i++) list.push(type);
  }
  return list;
}

/**
 * Schritt 3: eine Gratis-Truppe ausbilden (insgesamt CONFIG.tutorial.freeTroops,
 * 3 Krieger). Braucht einen freien Platz. Verändert side.
 * @param {Side} side
 * @returns {{ok: true, troop: string, left: number} | {ok: false, reason: string}}
 */
export function tutorialTrain(side) {
  const t = side.tutorial;
  const list = freeTroopList();
  const done = t.trained ?? (t.troops ? list.length : 0);
  if (t.troops || done >= list.length) return { ok: false, reason: 'Die Gratis-Truppen sind schon ausgebildet.' };
  const type = list[done];
  const v = side.village;
  const cost = trainCost(type);
  const r = train({ ...v, energy: v.energy + cost }, side.army, type, 1);
  if (!r.ok) return r;
  side.village = { ...r.village, energy: v.energy };
  side.army = r.army;
  t.trained = done + 1;
  if (t.trained >= list.length) t.troops = true;
  return { ok: true, troop: type, left: list.length - t.trained };
}

/**
 * Option «kurz»: alle offenen Schritte automatisch (Kanone neben das
 * Rathaus). Verändert side.
 * @param {Side} side
 * @param {MatchEvent[]} events
 */
export function autoTutorial(side, events) {
  const steps = [
    () => (side.tutorial.kanone ? { ok: true } : tutorialPlaceCannon(side, null, null)),
    () => (side.tutorial.upgrade ? { ok: true } : tutorialUpgradeCannon(side)),
  ];
  for (const step of steps) {
    const r = step();
    if (!r.ok) events.push({ type: 'tutorialFailed', sideId: side.sideId, reason: r.reason });
  }
  while (!side.tutorial.troops) {
    const r = tutorialTrain(side);
    if (!r.ok) { events.push({ type: 'tutorialFailed', sideId: side.sideId, reason: r.reason }); break; }
  }
  events.push({ type: 'tutorialDone', sideId: side.sideId, auto: true });
}
