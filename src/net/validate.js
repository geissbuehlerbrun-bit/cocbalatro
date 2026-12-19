/**
 * Prüfung aller eingehenden Netz-Daten (Prompt 22, Anti-Schummeln). Der
 * Host vertraut keinem Gerät: Bau-Aktionen, Kampf-Eingaben und Snapshots
 * werden hier auf Form und erlaubte Werte geprüft, bevor die Spiellogik sie
 * sieht. Die Regeln des Spiels selbst (Gold, Platz, Phase, Feld) prüft
 * danach core/ – für alle Geräte gleich.
 */
import { CONFIG } from '../config.js';
import { validateVillage } from '../core/village-io.js';

const DELAY = CONFIG.net.lockstepDelayTicks;
const MAX_TICK = 1_000_000;

/** @param {unknown} v @param {number} lo @param {number} hi */
const intIn = (v, lo, hi) => Number.isInteger(v) && /** @type {number} */ (v) >= lo && /** @type {number} */ (v) <= hi;

/** @param {unknown} v */
const isTroop = (v) => typeof v === 'string' && Object.hasOwn(CONFIG.troops, v);

/** @param {unknown} v */
const isBuilding = (v) => typeof v === 'string' && Object.hasOwn(CONFIG.buildings, v);

/** @param {unknown} v */
const cell = (v) => v === null || v === undefined || intIn(v, 0, 999);

/** Erlaubte Bau-Aktionen und ihre Felder (siehe core/match.js applyAction). */
const ACTIONS = /** @type {Record<string, (a: any) => boolean>} */ ({
  ready: (a) => typeof a.ready === 'boolean',
  placeNew: (a) => isBuilding(a.building) && cell(a.x) && cell(a.y),
  move: (a) => intIn(a.id, 0, 1e6) && cell(a.x) && cell(a.y),
  arrange: (a) => Array.isArray(a.positions) && a.positions.length <= 500
    && a.positions.every((/** @type {any} */ p) => p && intIn(p.id, 0, 1e6) && cell(p.x) && cell(p.y)),
  upgrade: (a) => intIn(a.id, 0, 1e6) && intIn(a.gold ?? 0, 0, 1e9) && intIn(a.energy ?? 0, 0, 1e9),
  upgradeAllWalls: (a) => a.currency === 'gold' || a.currency === 'energy',
  research: (a) => isTroop(a.troop),
  train: (a) => isTroop(a.troop) && intIn(a.count ?? 1, 1, 1000),
  dismiss: (a) => isTroop(a.troop) && intIn(a.count ?? 1, 1, 1000),
  tutorialPlaceCannon: (a) => cell(a.x) && cell(a.y),
  tutorialUpgradeCannon: () => true,
  tutorialTrain: () => true,
});

/**
 * Bau-Aktion aus actions/ (schon aus JSON gelesen).
 * @param {any} a
 * @returns {string | null} Fehlertext oder null = in Ordnung
 */
export function invalidAction(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return 'Ungültige Aktion.';
  const check = typeof a.type === 'string' && Object.hasOwn(ACTIONS, a.type) ? ACTIONS[a.type] : null;
  if (!check) return `Unbekannte Aktion «${String(a.type).slice(0, 20)}».`;
  return check(a) ? null : 'Aktion mit ungültigen Werten.';
}

/**
 * Kampf-Eingabe aus battles/{key}/inputs (ohne Herzschläge): nur bekannte
 * Truppen, ganze Zahlen, Ausführung genau nach der Lockstep-Verzögerung.
 * Ob das Feld erlaubt ist und noch Truppen da sind, prüft core/battle.js
 * beim Ausführen.
 * @param {any} v
 * @returns {boolean}
 */
export function validInput(v) {
  if (!v || !intIn(v.playerId, 1, 99) || !intIn(v.seq, 0, MAX_TICK) || !intIn(v.tick, 0, MAX_TICK)) return false;
  if (v.kind === 'surrender') return intIn(v.execTick - v.tick, 0, DELAY);
  if (v.kind !== 'deploy') return false;
  return v.execTick === v.tick + DELAY && isTroop(v.type) && intIn(v.cellX, 0, 999) && intIn(v.cellY, 0, 999);
}

/**
 * Snapshot einer Seite (Dorf + Armee) aus snapshots/.
 * @param {any} s
 * @returns {string | null} Fehlertext oder null
 */
export function invalidSnapshot(s) {
  if (!s || typeof s !== 'object') return 'Kein Snapshot.';
  const v = validateVillage(s.village);
  if (!v.ok) return `Dorf: ${v.reason}`;
  const troops = s.army?.troops;
  if (!troops || typeof troops !== 'object') return 'Armee fehlt.';
  for (const [t, n] of Object.entries(troops)) if (!isTroop(t) || !intIn(n, 0, 10000)) return `Armee: ${t}`;
  return null;
}
