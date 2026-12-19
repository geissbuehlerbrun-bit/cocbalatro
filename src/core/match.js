/**
 * Match-Logik von Kobold-Raid (SPEC 1, 2, 3, 10, 11). Rein, ohne Netzwerk
 * und Grafik: Bots, Einzelspieler und Multiplayer nutzen dieselben
 * Funktionen. Jede Funktion gibt einen NEUEN Zustand und eine Liste von
 * Ereignissen zurück; der übergebene Zustand wird nie verändert.
 *
 * Rückgabe: { ok: true, match, events } oder
 *           { ok: false, reason, match (unverändert), events: [] }.
 *
 * Teile: match-phases.js (Timer, Phasen), match-results.js (Raid/PvP),
 * match-tutorial.js (SPEC 8), economy.js (SPEC 3).
 */
import { CONFIG } from '../config.js';
import { createStartArmy, dismiss, research, train } from './army.js';
import {
  BUILD_PHASES, PHASE_ORDER, RAID_PHASES, cloneMatch, enterPhase, graceTicks, readyAllowed,
  rollKoboldLayouts, sideOfPlayer, startNextAnte, ticksFor, phaseSeconds,
} from './match-phases.js';
import { fillMissingPvp, fillMissingRaids, reject } from './match-results.js';
import { tutorialPlaceCannon, tutorialTrain, tutorialUpgradeCannon } from './match-tutorial.js';
import { arrange, createStartVillage, move, placeNew, upgrade, upgradeAllWalls } from './village.js';
import { absentPlayers, placeLeftovers } from './match-net.js';

export { submitRaidResult, submitPvpResult, pvpLoser, matchWinner } from './match-results.js';
export { forfeit, markAbsent, sideGone, absentPlayers } from './match-net.js';
export { PHASE_ORDER, rollKoboldLayouts, sideOfPlayer, ticksFor, phaseSeconds };

/** @typedef {import('./match-phases.js').Match} Match */
/** @typedef {import('./match-phases.js').Side} Side */
/** @typedef {import('./match-phases.js').MatchEvent} MatchEvent */
/** @typedef {import('./match-results.js').MatchUpdate} MatchUpdate */

/**
 * Spieler auf Seiten verteilen: entweder [[a], [b]] / [[a, b], [c, d]]
 * oder flach [a, b] / [a, b, c, d] (erste Hälfte = Seite 0).
 * @param {'1v1'|'2v2'} mode
 * @param {Array<number | number[]>} players
 * @returns {number[][] | string} Fehlertext bei ungültiger Eingabe
 */
function splitPlayers(mode, players) {
  const per = CONFIG.match.playersPerSide[mode];
  if (!Array.isArray(players)) return 'Spielerliste fehlt.';
  /** @type {number[][]} */
  const sides = players.every(Array.isArray)
    ? /** @type {number[][]} */ (players).map((p) => [...p])
    : [players.slice(0, per), players.slice(per)].map((p) => /** @type {number[]} */ (p));
  if (sides.length !== 2 || sides.some((s) => s.length !== per)) {
    return `Im Modus ${mode} braucht jede Seite ${per} Spieler.`;
  }
  const all = sides.flat();
  if (all.some((p) => !Number.isInteger(p) || p < 0)) return 'Spieler-IDs müssen ganze Zahlen sein.';
  if (new Set(all).size !== all.length) return 'Spieler-IDs müssen eindeutig sein.';
  return sides;
}

/**
 * Neues Match: Startdorf, Startarmee und Startressourcen für jede Seite,
 * Kobold-Layouts für Ante 1. Beginnt mit dem Raid auf das Kobold-Lager.
 * @param {{seed: number, mode?: '1v1'|'2v2', lives?: number,
 *   players: Array<number | number[]>, tutorial?: 'normal'|'kurz', startTick?: number}} options
 * @returns {{ok: true, match: Match, events: MatchEvent[]} | {ok: false, reason: string}}
 */
export function createMatch({ seed, mode = '1v1', lives = CONFIG.match.lives.default, players,
  tutorial = 'normal', startTick = 0 }) {
  if (!Number.isInteger(seed)) return { ok: false, reason: 'Seed muss eine ganze Zahl sein.' };
  if (!CONFIG.match.modes.includes(mode)) return { ok: false, reason: `Unbekannter Modus «${mode}».` };
  const { min, max } = CONFIG.match.lives;
  if (!Number.isInteger(lives) || lives < min || lives > max) {
    return { ok: false, reason: `Leben müssen zwischen ${min} und ${max} liegen.` };
  }
  if (!CONFIG.match.tutorialOptions.includes(tutorial)) return { ok: false, reason: 'Unbekannte Tutorial-Option.' };
  const split = splitPlayers(mode, players);
  if (typeof split === 'string') return { ok: false, reason: split };

  /** @type {Match} */
  const m = {
    seed, mode, livesStart: lives, tutorialMode: tutorial,
    ante: 1, phase: 'raidLager', phaseEndsAtTick: 0, tick: startTick,
    sides: split.map((ids, sideId) => ({
      sideId, players: ids, lives,
      village: createStartVillage(), army: createStartArmy(),
      ready: {}, pvpStarsTotal: 0, pvpPercentTotal: 0, history: [],
      tutorial: { kanone: false, upgrade: false, troops: false, trained: 0, kanoneId: null },
    })),
    koboldLayouts: rollKoboldLayouts(seed, 1),
    pendingResults: {},
    snapshots: null,
    winner: null,
  };
  /** @type {MatchEvent[]} */
  const events = [{ type: 'matchStart', mode, lives, koboldLayouts: { ...m.koboldLayouts } }];
  enterPhase(m, 'raidLager', startTick, events);
  return { ok: true, match: m, events };
}

/**
 * Alle Spieler beider Seiten bereit (und dürfen es noch sein)?
 * @param {Match} m
 */
function everyoneReady(m) {
  const absent = absentPlayers(m);
  return m.sides.every((s) => readyAllowed(m, s).ok && s.players.every((p) => s.ready[String(p)] || absent.includes(p)));
}

/**
 * Ein Phasenwechsel, falls fällig (verändert m).
 * @param {Match} m
 * @param {MatchEvent[]} events
 * @returns {boolean} true, wenn gewechselt wurde
 */
function stepPhase(m, events) {
  const end = /** @type {number} */ (m.phaseEndsAtTick);
  const now = m.tick;
  const allIn = m.sides.every((s) => m.pendingResults[String(s.sideId)]);
  switch (m.phase) {
    case 'raidLager':
    case 'raidFestung': {
      const next = m.phase === 'raidLager' ? 'buildA' : 'buildB';
      if (allIn) { enterPhase(m, next, now, events); return true; }
      if (now >= end + graceTicks()) {
        fillMissingRaids(m, events);
        enterPhase(m, next, end + graceTicks(), events);
        return true;
      }
      return false;
    }
    case 'buildA':
    case 'buildB': {
      const next = m.phase === 'buildA' ? 'raidFestung' : 'lock';
      if (everyoneReady(m)) { enterPhase(m, next, now, events); return true; }
      if (now >= end) {
        placeLeftovers(m, events); // Zeit um: Inventar automatisch setzen (Prompt 22)
        enterPhase(m, next, end, events);
        return true;
      }
      return false;
    }
    case 'lock':
      if (now >= end) { enterPhase(m, 'pvp', end, events); return true; }
      return false;
    case 'pvp':
      // Sind beide Ergebnisse da, hat submitPvpResult schon ausgewertet.
      if (now >= end + graceTicks()) { fillMissingPvp(m, end + graceTicks(), events); return true; }
      return false;
    case 'result':
      if (now >= end) { startNextAnte(m, end, events); return true; }
      return false;
    default:
      return false;
  }
}

/**
 * Prüft Timer und Bereit-Status und wechselt die Phase – auch mehrfach,
 * wenn nowTick weit hinter dem Timer liegt (jede Phase beginnt dann genau
 * zum Ende der vorigen).
 * @param {Match} match
 * @param {number} nowTick Match-Ticks (10 pro Sekunde)
 * @returns {MatchUpdate}
 */
export function advance(match, nowTick) {
  if (!Number.isInteger(nowTick)) return reject(match, 'nowTick muss eine ganze Zahl sein.');
  const m = cloneMatch(match);
  m.tick = Math.max(m.tick, nowTick);
  /** @type {MatchEvent[]} */
  const events = [];
  // Obergrenze nur als Schutz: mehr als eine Ante pro Aufruf ist nie nötig.
  for (let i = 0; i < PHASE_ORDER.length + 1 && stepPhase(m, events); i++);
  return { ok: true, match: m, events };
}

/**
 * «Bereit» setzen oder zurücknehmen. Die Bauphase endet (mit advance),
 * wenn ALLE Spieler beider Seiten bereit sind.
 * @param {Match} match
 * @param {number} playerId
 * @param {boolean} ready
 * @returns {MatchUpdate}
 */
export function setReady(match, playerId, ready) {
  if (!BUILD_PHASES.includes(match.phase)) return reject(match, '«Bereit» gibt es nur in Bauphasen.');
  const side = sideOfPlayer(match, playerId);
  if (!side) return reject(match, 'Unbekannter Spieler.');
  if (ready) {
    const allowed = readyAllowed(match, side);
    if (!allowed.ok) return reject(match, allowed.reason);
  }
  const m = cloneMatch(match);
  m.sides[side.sideId].ready[String(playerId)] = Boolean(ready);
  return { ok: true, match: m, events: [{ type: 'ready', playerId, sideId: side.sideId, ready: Boolean(ready) }] };
}

/**
 * Führt eine Bau-Aktion auf dem Dorf/der Armee der Seite aus (verändert
 * side). Auch von der Bau-KI benutzt, damit sie genau dieselben Regeln prüft.
 * @param {{village: any, army: any, tutorial?: any}} side
 * @param {any} a Aktion
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function applyBuildAction(side, a) {
  /** @type {any} */
  let r;
  switch (a.type) {
    case 'placeNew': r = placeNew(side.village, a.building, a.x ?? null, a.y ?? null); break;
    case 'move': r = move(side.village, a.id, a.x, a.y); break;
    case 'arrange': r = arrange(side.village, a.positions); break;
    case 'upgrade': r = upgrade(side.village, a.id, a.gold ?? 0, a.energy ?? 0); break;
    case 'upgradeAllWalls': r = upgradeAllWalls(side.village, a.currency); break;
    case 'research': r = research(side.village, a.troop); break;
    case 'train': r = train(side.village, side.army, a.troop, a.count); break;
    case 'dismiss': {
      const d = dismiss(side.army, a.troop, a.count);
      if (!d.ok) return d;
      side.army = d.army;
      return { ok: true };
    }
    case 'tutorialPlaceCannon': return tutorialPlaceCannon(/** @type {Side} */ (side), a.x ?? null, a.y ?? null);
    case 'tutorialUpgradeCannon': return tutorialUpgradeCannon(/** @type {Side} */ (side));
    case 'tutorialTrain': return tutorialTrain(/** @type {Side} */ (side));
    default: return { ok: false, reason: `Unbekannte Aktion «${a.type}».` };
  }
  if (!r.ok) return r;
  side.village = r.village;
  if (r.army) side.army = r.army;
  return { ok: true };
}

/**
 * Bau-Aktion eines Spielers (nur in Bauphasen). action.sideId muss die
 * Seite des Spielers sein.
 * Aktionen: placeNew {building, x, y} · move {id, x, y} ·
 * upgrade {id, gold, energy} · upgradeAllWalls {currency} ·
 * train {troop, count} · dismiss {troop, count} · research {troop} ·
 * tutorialPlaceCannon {x, y} · tutorialUpgradeCannon · tutorialTrain (je 1 Gratis-Truppe,
 * insgesamt CONFIG.tutorial.freeTroops) – nur Ante 1, Bauphase A, je einmal pro
 * Seite; im 2vs2 zählt der Spieler, der zuerst tippt.
 * @param {Match} match
 * @param {number} playerId
 * @param {{type: string, sideId: number} & Record<string, any>} action
 * @returns {MatchUpdate}
 */
export function applyAction(match, playerId, action) {
  if (!action || typeof action.type !== 'string') return reject(match, 'Ungültige Aktion.');
  const side = sideOfPlayer(match, playerId);
  if (!side) return reject(match, 'Unbekannter Spieler.');
  if (action.sideId !== side.sideId) return reject(match, 'Dieser Spieler gehört nicht zu dieser Seite.');
  if (!BUILD_PHASES.includes(match.phase)) return reject(match, 'Bauen geht nur in den Bauphasen.');
  if (action.type.startsWith('tutorial') && (match.ante !== 1 || match.phase !== 'buildA')) {
    return reject(match, 'Das Tutorial gibt es nur in Bauphase A von Ante 1.');
  }
  const m = cloneMatch(match);
  const target = m.sides[side.sideId];
  const r = applyBuildAction(target, action);
  if (!r.ok) return reject(match, r.reason);
  /** @type {MatchEvent[]} */
  const events = [{ type: 'action', playerId, sideId: side.sideId, action: { ...action } }];
  // Liegt danach etwas im Inventar, ist die Seite nicht mehr bereit.
  if (!readyAllowed(m, target).ok && target.players.some((p) => target.ready[String(p)])) {
    for (const p of target.players) target.ready[String(p)] = false;
    events.push({ type: 'readyReset', sideId: side.sideId });
  }
  return { ok: true, match: m, events };
}

/**
 * Eingefrorene Kopie von Dorf und Armee einer Seite für das PvP. Wird beim
 * Eintritt in 'lock' genommen; abrufbar in 'lock' und 'pvp'.
 * @param {Match} match
 * @param {number} sideId
 * @returns {{ok: true, village: import('./village-base.js').Village, army: import('./army.js').Army} |
 *   {ok: false, reason: string}}
 */
export function snapshotForPvp(match, sideId) {
  if (match.phase !== 'lock' && match.phase !== 'pvp') return { ok: false, reason: 'Snapshots gibt es nur in Sperre und PvP.' };
  const snap = match.snapshots?.[String(sideId)];
  if (!snap) return { ok: false, reason: 'Unbekannte Seite.' };
  const copy = deepFreeze(JSON.parse(JSON.stringify(snap)));
  return { ok: true, village: copy.village, army: copy.army };
}

/**
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function deepFreeze(obj) {
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
}

/** Ist die Phase ein Kobold-Raid? @param {Match} m */
export function isRaidPhase(m) {
  return RAID_PHASES.includes(m.phase);
}
