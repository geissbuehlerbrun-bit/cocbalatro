/**
 * Bau-KI (Prompt 11): plant für eine Bauphase eine Liste von Aktionen,
 * dieselben wie applyAction in match.js. Läuft in Browser und Node.
 *
 * Ablauf: Immer wieder die Wunschliste der Strategie durchgehen und die
 * erste Aktion ausführen, die gelingt (geprüft mit applyBuildAction, also
 * mit genau den Spielregeln), bis nichts mehr geht. Neue Gebäude landen im
 * Inventar; platziert werden sie danach von der Layout-KI (layout.js).
 *
 * Budget: Verteidigung und Angriff werden nach investiertem Wert verglichen.
 * Liegt die Verteidigung unter dem Anteil der Strategie, kommen ihre
 * Wünsche zuerst, sonst die des Angriffs.
 */
import { CONFIG } from '../../config.js';
import { idiv } from '../fixed.js';
import { applyBuildAction } from '../match.js';
import { isUnlocked, researchCost, slotsMax, slotsUsed } from '../army.js';
import { countOf, highestLevelOf, limitsFor, maxLevelFor, storageCap, upgradeCost, upgradePrice } from '../village.js';
import { DEFENSE_ORDER, FILLER, STRATEGIES, TRAP_ORDER } from './strategies.js';

/** @typedef {import('../village-base.js').Village} Village */
/** @typedef {import('../army.js').Army} Army */
/** @typedef {import('../rng.js').Rng} Rng */
/** @typedef {Record<string, any> & {type: string}} Action */

/** Schutz gegen Endlosschleifen: höchstens so viele Aktionen pro Bauphase. */
const MAX_ACTIONS = 400;
/** Lager bauen, wenn der Vorrat diesen Anteil der Grenze erreicht (Prozent). */
const STORAGE_FULL_PCT = 80;
const ATTACK_MAIN = Object.freeze(['kaserne', 'armeelager', 'labor']);

/**
 * Gewünschte Anzahl eines Typs: Anteil (Prozent) vom Limit, aufgerundet.
 * @param {Village} v
 * @param {string} type
 * @param {number} pct
 */
function wanted(v, type, pct) {
  const limit = limitsFor(v.townHallLevel).get(type) ?? 0;
  return Math.min(limit, idiv(limit * pct + 99, 100));
}

/**
 * Investierter Wert eines Gebäudes (Bau + alle Upgrades).
 * @param {{type: string, level: number}} b
 */
function buildingValue(b) {
  let value = CONFIG.buildings[b.type].cost;
  for (let l = 2; l <= b.level; l++) value += upgradePrice(b.type, l) ?? 0;
  return value;
}

/**
 * Investierter Wert in Angriff und Verteidigung.
 * @param {Village} v
 * @param {Army} army
 */
export function investedValue(v, army) {
  let attack = 0;
  let defense = 0;
  for (const b of v.buildings) {
    const cat = CONFIG.buildings[b.type].category;
    if (cat === 'defense' || cat === 'wall' || cat === 'trap') defense += buildingValue(b);
    else if (ATTACK_MAIN.includes(b.type)) attack += buildingValue(b);
  }
  for (const [type, n] of Object.entries(army.troops)) attack += CONFIG.troops[type].cost * n;
  for (const [type, level] of Object.entries(v.research)) {
    for (let l = 2; l <= level; l++) attack += CONFIG.research.costByLevel[l];
  }
  return { attack, defense };
}

/**
 * Zielanzahl je Truppe für die aktuellen Plätze und Freischaltungen.
 * @param {Village} v
 * @param {any} strategy
 * @returns {Record<string, number>}
 */
export function targetArmy(v, strategy) {
  const late = strategy.armyLate && Object.keys(strategy.armyLate).every((t) => isUnlocked(v, t));
  const mix = late ? strategy.armyLate : strategy.army;
  const max = slotsMax(v);
  // Gewichte noch gesperrter Typen gehen an den Füller (kein teures Umschulen)
  const all = Object.keys(mix).sort();
  const total = all.reduce((sum, t) => sum + mix[t], 0);
  /** @type {Record<string, number>} */
  const target = {};
  let used = 0;
  for (const t of all) {
    if (!isUnlocked(v, t)) continue;
    const slots = CONFIG.troops[t].slots;
    target[t] = idiv(idiv(max * mix[t], total), slots);
    used += target[t] * slots;
  }
  // Rest gleichmässig auf die Füller (Krieger, Bogenschütze; 1 Platz je Einheit)
  const rest = Math.max(0, max - used);
  FILLER.forEach((t, i) => {
    const share = idiv(rest, FILLER.length) + (i < rest % FILLER.length ? 1 : 0);
    target[t] = (target[t] ?? 0) + idiv(share, CONFIG.troops[t].slots);
  });
  return target;
}

/**
 * Bezahlung eines Upgrades nach Strategie.
 * @param {Village} v
 * @param {number} amount
 * @param {string[]} currencies erlaubte Währungen
 * @param {string} rule 'gold' | 'goldDannEnergie'
 * @returns {{gold: number, energy: number} | null}
 */
function payment(v, amount, currencies, rule) {
  if (v.gold >= amount) return { gold: amount, energy: 0 };
  if (rule === 'gold' || !currencies.includes('energy')) return null;
  if (v.energy >= amount) return { gold: 0, energy: amount };
  if (v.gold + v.energy >= amount) return { gold: v.gold, energy: amount - v.gold };
  return null;
}

/**
 * Upgrade-Aktion für ein Gebäude oder null.
 * @param {Village} v
 * @param {{id: number}} b
 * @param {string} rule
 * @returns {Action | null}
 */
function upgradeAction(v, b, rule) {
  const quote = upgradeCost(v, b.id);
  if (!quote.ok) return null;
  const pay = payment(v, quote.amount, quote.allowedCurrencies, rule);
  return pay ? { type: 'upgrade', id: b.id, ...pay } : null;
}

/**
 * Sind die Bau-Wünsche dieser Strategie auf der aktuellen Rathaus-Stufe erfüllt?
 * @param {Village} v
 * @param {any} s
 */
function limitsFull(v, s) {
  for (const t of DEFENSE_ORDER) if (countOf(v, t) < wanted(v, t, s.defenses[t] ?? 0)) return false;
  if (s.economy === 'früh') {
    for (const t of ['goldmine', 'energiegenerator']) if (countOf(v, t) < wanted(v, t, 100)) return false;
  }
  return highestLevelOf(v, 'kaserne') >= Math.min(s.kaserneTarget, maxLevelFor(v, 'kaserne'));
}

/**
 * Wünsche für den Angriff, in Vorrang-Reihenfolge.
 * @param {Village} v
 * @param {Army} army
 * @param {any} s
 * @param {Rng} rng
 * @returns {Action[]}
 */
function attackWants(v, army, s, rng) {
  /** @type {Action[]} */
  const wants = [];
  const kaserne = v.buildings.find((b) => b.type === 'kaserne');
  const lager = v.buildings.find((b) => b.type === 'armeelager');
  const upKaserne = kaserne && kaserne.level < s.kaserneTarget ? upgradeAction(v, kaserne, s.payUpgrades) : null;
  const upLager = lager ? upgradeAction(v, lager, s.payUpgrades) : null;
  if (s.armeelagerFirst && upLager) wants.push(upLager);
  if (upKaserne) wants.push(upKaserne);

  // Truppen: zuerst Lücken füllen, dann Fremdes gegen Ziel-Typen tauschen
  const target = targetArmy(v, s);
  const free = slotsMax(v) - slotsUsed(army);
  const deficits = Object.keys(target).sort()
    .map((t) => ({ t, missing: target[t] - (army.troops[t] ?? 0) }))
    .filter((d) => d.missing > 0);
  // Grösste Lücke zuerst (in Plätzen); Gleichstand zufällig, aber deterministisch
  rng.shuffle(deficits);
  deficits.sort((a, b) => b.missing * CONFIG.troops[b.t].slots - a.missing * CONFIG.troops[a.t].slots);
  for (const d of deficits) {
    const slots = CONFIG.troops[d.t].slots;
    const count = Math.min(d.missing, idiv(free, slots), idiv(v.energy, CONFIG.troops[d.t].cost));
    if (count > 0) wants.push({ type: 'train', troop: d.t, count });
  }
  const top = deficits[0];
  if (top && !FILLER.includes(top.t) && free < CONFIG.troops[top.t].slots && v.energy >= CONFIG.troops[top.t].cost) {
    const surplus = Object.keys(army.troops).sort()
      .filter((t) => (army.troops[t] ?? 0) > (target[t] ?? 0));
    if (surplus.length) {
      const t = surplus[0];
      const need = CONFIG.troops[top.t].slots - free;
      const count = Math.min(army.troops[t] - (target[t] ?? 0), Math.max(1, Math.ceil(need / CONFIG.troops[t].slots)));
      wants.push({ type: 'dismiss', troop: t, count });
    }
  }
  if (!s.armeelagerFirst && upLager && free < 1) wants.push(upLager);

  // Labor und Forschung
  if (s.research.length) {
    if (countOf(v, 'labor') === 0) wants.push({ type: 'placeNew', building: 'labor' });
    const candidates = s.research.filter((t) => (army.troops[t] ?? 0) > 0)
      .sort((a, b) => (v.research[a] ?? 1) - (v.research[b] ?? 1));
    for (const t of candidates) {
      const q = researchCost(v, t);
      if (q.ok && q.amount <= v.energy) wants.push({ type: 'research', troop: t });
    }
    const labor = v.buildings.find((b) => b.type === 'labor');
    if (labor && candidates.some((t) => (v.research[t] ?? 1) >= labor.level)) {
      const up = upgradeAction(v, labor, s.payUpgrades);
      if (up) wants.push(up);
    }
  }
  if (upLager) wants.push(upLager);
  return wants;
}

/**
 * Wünsche für die Verteidigung.
 * @param {Village} v
 * @param {any} s
 * @returns {Action[]}
 */
function defenseWants(v, s) {
  /** @type {Action[]} */
  const wants = [];
  for (const t of DEFENSE_ORDER) {
    if (countOf(v, t) < wanted(v, t, s.defenses[t] ?? 0)) wants.push({ type: 'placeNew', building: t });
  }
  for (const t of TRAP_ORDER) {
    if (countOf(v, t) < wanted(v, t, s.trapShare)) wants.push({ type: 'placeNew', building: t });
  }
  if (countOf(v, 'mauer') < wanted(v, 'mauer', s.wallShare)) wants.push({ type: 'placeNew', building: 'mauer' });
  const defs = v.buildings.filter((b) => CONFIG.buildings[b.type].category === 'defense')
    .sort((a, b) => a.level - b.level || a.id - b.id);
  for (const b of defs) {
    const up = upgradeAction(v, b, s.payUpgrades);
    if (up) wants.push(up);
  }
  // Mauern nur bis zur höchsten Verteidigungsstufe nachziehen
  if (s.wallShare >= 50) {
    const top = defs.reduce((m, b) => Math.max(m, b.level), 0);
    const wall = v.buildings.filter((b) => b.type === 'mauer').sort((a, b) => a.level - b.level || a.id - b.id)[0];
    if (wall && wall.level < top) {
      const up = upgradeAction(v, wall, s.payUpgrades);
      if (up) wants.push(up);
    }
  }
  return wants;
}

/**
 * Wirtschaft: Minen, Generatoren, Lager (wenn der Vorrat an die Grenze stösst).
 * @param {Village} v
 * @param {any} s
 * @returns {Action[]}
 */
function economyWants(v, s) {
  /** @type {Action[]} */
  const wants = [];
  const cap = storageCap(v);
  if (v.gold * 100 >= cap.gold * STORAGE_FULL_PCT) wants.push(storageWant(v, 'goldlager', s));
  if (v.energy * 100 >= cap.energy * STORAGE_FULL_PCT) wants.push(storageWant(v, 'energiespeicher', s));
  const share = s.economy === 'früh' ? 100 : 34;
  for (const t of ['goldmine', 'energiegenerator']) {
    if (countOf(v, t) < wanted(v, t, share)) wants.push({ type: 'placeNew', building: t });
  }
  if (s.economy === 'früh') {
    for (const b of v.buildings.filter((x) => x.type === 'goldmine' || x.type === 'energiegenerator')) {
      const up = upgradeAction(v, b, s.payUpgrades);
      if (up) wants.push(up);
    }
  }
  return wants.filter(Boolean);
}

/**
 * Neues Lager oder Upgrade des kleinsten.
 * @param {Village} v
 * @param {string} type
 * @param {any} s
 * @returns {Action | null}
 */
function storageWant(v, type, s) {
  if (countOf(v, type) < (limitsFor(v.townHallLevel).get(type) ?? 0)) return { type: 'placeNew', building: type };
  const smallest = v.buildings.filter((b) => b.type === type).sort((a, b) => a.level - b.level || a.id - b.id)[0];
  return smallest ? upgradeAction(v, smallest, s.payUpgrades) : null;
}

/**
 * Rathaus: wenn die Wünsche erfüllt sind und genug Gold da ist. Liefert
 * zusätzlich, ob gespart werden soll (dann kein anderes Gold ausgeben).
 * @param {Village} v
 * @param {any} s
 * @returns {{action: Action | null, save: boolean}}
 */
function townHallWant(v, s) {
  const hall = v.buildings.find((b) => b.type === 'rathaus');
  if (!hall || !limitsFull(v, s)) return { action: null, save: false };
  const quote = upgradeCost(v, hall.id);
  if (!quote.ok) return { action: null, save: false };
  if (v.gold >= quote.amount) return { action: { type: 'upgrade', id: hall.id, gold: quote.amount, energy: 0 }, save: false };
  return { action: null, save: storageCap(v).gold >= quote.amount };
}

/** @param {Action} a */
function spendsGold(a) {
  return a.type === 'placeNew' || a.type === 'upgrade' && a.gold > 0;
}

/**
 * Plant alle Aktionen einer Bauphase.
 * @param {Village} village
 * @param {Army} army
 * @param {string} strategyName
 * @param {Rng} rng
 * @returns {Action[]}
 */
export function planBuild(village, army, strategyName, rng) {
  const s = /** @type {any} */ (STRATEGIES)[strategyName];
  if (!s) throw new Error(`Unbekannte Strategie «${strategyName}».`);
  const side = { village, army };
  /** @type {Action[]} */
  const actions = [];
  while (actions.length < MAX_ACTIONS) {
    const v = side.village;
    const hall = townHallWant(v, s);
    const value = investedValue(v, side.army);
    const defenseLow = value.defense * 100 < (value.attack + value.defense) * s.defenseShare;
    const att = attackWants(v, side.army, s, rng);
    const def = defenseWants(v, s);
    const eco = economyWants(v, s);
    /** @type {Action[]} */
    const wants = [];
    if (hall.action) wants.push(hall.action);
    if (s.economy === 'früh' && v.townHallLevel <= 2) wants.push(...eco);
    wants.push(...(defenseLow ? [...def, ...att] : [...att, ...def]));
    wants.push(...eco);
    let done = false;
    for (const want of wants) {
      if (hall.save && spendsGold(want) && !(want.type === 'placeNew' && want.building === 'goldlager')) continue;
      const trial = { village: side.village, army: side.army };
      if (applyBuildAction(trial, want).ok) {
        side.village = trial.village;
        side.army = trial.army;
        actions.push(want);
        done = true;
        break;
      }
    }
    if (!done) break;
  }
  return actions;
}
