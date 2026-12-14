/**
 * Phasen-Maschine des Matches (SPEC 1, 2): Timer, Phasenwechsel, neue Ante,
 * Kobold-Layouts aus dem Seed. Wird von match.js und match-results.js
 * genutzt; nach aussen ist match.js der Einstiegspunkt.
 */
import { CONFIG } from '../config.js';
import { pickLayouts } from './kobold.js';
import { autoTutorial } from './match-tutorial.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {import('./army.js').Army} Army */

/**
 * @typedef {'raidLager'|'buildA'|'raidFestung'|'buildB'|'lock'|'pvp'|'result'|'finished'} Phase
 */

/**
 * @typedef {object} HistoryEntry
 * @property {number} ante
 * @property {number} stars eigene Sterne im PvP
 * @property {number} percent
 * @property {number} ticksUsed
 * @property {number} opponentStars
 * @property {'win'|'loss'|'draw'} outcome
 * @property {number} livesLost
 * @property {number} livesAfter
 */

/**
 * @typedef {object} Side
 * @property {number} sideId
 * @property {number[]} players
 * @property {number} lives
 * @property {Village} village
 * @property {Army} army
 * @property {Record<string, boolean>} ready
 * @property {number} pvpStarsTotal
 * @property {number} pvpPercentTotal
 * @property {HistoryEntry[]} history
 * @property {{kanone: boolean, upgrade: boolean, troops: boolean, trained?: number, kanoneId: number | null}} tutorial
 *   trained = bisher gratis ausgebildete Tutorial-Truppen
 */

/**
 * @typedef {object} Match
 * @property {number} seed
 * @property {'1v1'|'2v2'} mode
 * @property {number} livesStart
 * @property {'normal'|'kurz'} tutorialMode
 * @property {number} ante
 * @property {Phase} phase
 * @property {number | null} phaseEndsAtTick null in 'finished'
 * @property {number} tick
 * @property {Side[]} sides
 * @property {{lager: string, festung: string}} koboldLayouts
 * @property {Record<string, object>} pendingResults Ergebnisse der laufenden Kampfphase je sideId
 * @property {Record<string, {village: Village, army: Army}> | null} snapshots ab 'lock'
 * @property {number | 'draw' | null} winner
 */

/** @typedef {Record<string, unknown> & {type: string}} MatchEvent */

/** Reihenfolge innerhalb einer Ante (ohne 'finished'). */
export const PHASE_ORDER = Object.freeze(
  /** @type {Phase[]} */ (['raidLager', 'buildA', 'raidFestung', 'buildB', 'lock', 'pvp', 'result']),
);

/** Bauphasen: nur hier sind Bau-Aktionen und «Bereit» erlaubt. */
export const BUILD_PHASES = Object.freeze(['buildA', 'buildB']);

/** Raid-Phasen gegen Kobold-Dörfer. */
export const RAID_PHASES = Object.freeze(['raidLager', 'raidFestung']);

/**
 * Sekunden → Match-Ticks (gleicher Takt wie der Kampf, 10 pro Sekunde).
 * @param {number} seconds
 * @returns {number}
 */
export function ticksFor(seconds) {
  return seconds * CONFIG.battle.ticksPerSecond;
}

/**
 * Kampfdauer eines Kobold-Raids in Sekunden. Der allererste Raid (Ante 1,
 * Lager) dauert im Tutorial «normal» länger, damit die Hinweise keine Zeit
 * kosten (für alle Spieler gleich).
 * @param {'lager' | 'festung'} art
 * @param {number} ante
 * @param {string} [tutorialMode]
 * @returns {number}
 */
export function raidSeconds(art, ante, tutorialMode) {
  const t = CONFIG.timers;
  if (art === 'festung') return t.koboldFortress;
  return ante === 1 && tutorialMode === 'normal' ? t.raidLagerTutorial : t.koboldCamp;
}

/**
 * Dauer einer Phase in Sekunden (SPEC 2). Ante 1: Bauphase A = 90 s.
 * @param {Phase} phase
 * @param {number} ante
 * @param {string} [tutorialMode]
 * @returns {number}
 */
export function phaseSeconds(phase, ante, tutorialMode) {
  const t = CONFIG.timers;
  switch (phase) {
    case 'raidLager': return raidSeconds('lager', ante, tutorialMode);
    case 'buildA': return ante === 1 ? t.buildAFirstAnte : t.buildA;
    case 'raidFestung': return t.koboldFortress;
    case 'buildB': return t.buildB;
    case 'lock': return t.lock;
    case 'pvp': return t.pvp;
    case 'result': return t.result;
    default: throw new Error(`Phase ohne Timer: ${phase}`);
  }
}

/** Nachfrist in Ticks für fehlende Kampfergebnisse. */
export function graceTicks() {
  return ticksFor(CONFIG.match.resultGraceSeconds);
}

/**
 * Kobold-Layouts einer Ante, nur aus Seed und Ante-Nummer: Alle Spieler
 * greifen dasselbe Layout an (SPEC 7).
 * @param {number} seed
 * @param {number} ante
 * @returns {{lager: string, festung: string}}
 */
export function rollKoboldLayouts(seed, ante) {
  return pickLayouts(seed, ante);
}

/**
 * Tiefe Kopie (der Zustand ist reines JSON).
 * @param {Match} match
 * @returns {Match}
 */
export function cloneMatch(match) {
  return JSON.parse(JSON.stringify(match));
}

/**
 * Seite eines Spielers oder null.
 * @param {Match} match
 * @param {number} playerId
 * @returns {Side | null}
 */
export function sideOfPlayer(match, playerId) {
  return match.sides.find((s) => s.players.includes(playerId)) ?? null;
}

/**
 * Wechselt in eine Phase (verändert m). Setzt Timer, «Bereit» und
 * Ergebnisse zurück; erledigt im Tutorial-Modus «kurz» das Tutorial; nimmt
 * in 'lock' die Snapshots.
 * @param {Match} m
 * @param {Phase} phase
 * @param {number} startTick
 * @param {MatchEvent[]} events
 */
export function enterPhase(m, phase, startTick, events) {
  const from = m.phase;
  m.phase = phase;
  m.pendingResults = {};
  if (phase === 'finished') {
    m.phaseEndsAtTick = null;
  } else {
    m.phaseEndsAtTick = startTick + ticksFor(phaseSeconds(phase, m.ante, m.tutorialMode));
  }
  for (const side of m.sides) {
    side.ready = {};
    for (const p of side.players) side.ready[String(p)] = false;
  }
  if (phase === 'buildA' && m.ante === 1 && m.tutorialMode === 'kurz') {
    for (const side of m.sides) autoTutorial(side, events);
  }
  if (phase === 'lock') {
    m.snapshots = {};
    for (const side of m.sides) {
      m.snapshots[String(side.sideId)] = JSON.parse(JSON.stringify({ village: side.village, army: side.army }));
    }
  }
  events.push({ type: 'phase', from, to: phase, ante: m.ante, startTick, endsAtTick: m.phaseEndsAtTick });
}

/**
 * Startet die nächste Ante mit neuen Kobold-Layouts (verändert m).
 * @param {Match} m
 * @param {number} startTick
 * @param {MatchEvent[]} events
 */
export function startNextAnte(m, startTick, events) {
  m.ante += 1;
  m.koboldLayouts = rollKoboldLayouts(m.seed, m.ante);
  m.snapshots = null;
  events.push({ type: 'ante', ante: m.ante, koboldLayouts: { ...m.koboldLayouts } });
  enterPhase(m, 'raidLager', startTick, events);
}

/**
 * Darf diese Seite «Bereit» drücken? Alle Gebäude platziert und in Ante 1
 * das Tutorial erledigt.
 * @param {Match} m
 * @param {Side} side
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function readyAllowed(m, side) {
  if (!side.village.buildings.every((b) => b.x !== null && b.y !== null)) {
    return { ok: false, reason: 'Zuerst alle Gebäude platzieren.' };
  }
  const t = side.tutorial;
  if (m.ante === 1 && !(t.kanone && t.upgrade && t.troops)) {
    return { ok: false, reason: 'Zuerst das Tutorial abschliessen.' };
  }
  return { ok: true };
}
