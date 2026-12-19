/**
 * Kampfergebnisse im Match (SPEC 2, 3, 10): Kobold-Raids gutschreiben,
 * PvP auswerten, Leben abziehen, Trotz-Bonus, Matchende mit Tiebreak.
 */
import { CONFIG } from '../config.js';
import { applyIncome, incomeAfterRaid, lootForKobold, trotzBonus } from './economy.js';
import {
  RAID_PHASES, cloneMatch, enterPhase, raidSeconds,
} from './match-phases.js';

/** @typedef {import('./match-phases.js').Match} Match */
/** @typedef {import('./match-phases.js').Side} Side */
/** @typedef {import('./match-phases.js').MatchEvent} MatchEvent */
/**
 * @typedef {{ok: true, match: Match, events: MatchEvent[]} |
 *   {ok: false, reason: string, match: Match, events: MatchEvent[]}} MatchUpdate
 */
/** @typedef {{stars: number, percent: number, ticksUsed: number}} PvpScore */

/**
 * @param {Match} match
 * @param {string} reason
 * @returns {MatchUpdate}
 */
export function reject(match, reason) {
  return { ok: false, reason, match, events: [] };
}

/**
 * Prüft ein Kampfergebnis auf ganze Zahlen in gültigen Bereichen.
 * @param {any} r
 * @returns {string | null} Fehlertext oder null
 */
function invalidResult(r) {
  if (!r || typeof r !== 'object') return 'Kein Ergebnis.';
  const intIn = (/** @type {unknown} */ v, /** @type {number} */ lo, /** @type {number} */ hi) =>
    Number.isInteger(v) && /** @type {number} */ (v) >= lo && /** @type {number} */ (v) <= hi;
  if (!intIn(r.stars, 0, 3)) return 'Ungültige Sterne.';
  if (!intIn(r.percent, 0, 100)) return 'Ungültige Prozent.';
  if (!intIn(r.ticksUsed, 0, Number.MAX_SAFE_INTEGER)) return 'Ungültige Kampfdauer.';
  return null;
}

/**
 * Schreibt Beute + Grundeinkommen + Minen/Generatoren gut (verändert side).
 * @param {Side} side
 * @param {{gold: number, energy: number}} loot
 * @param {MatchEvent[]} events
 */
function creditRaid(side, loot, events) {
  const income = incomeAfterRaid(side.village);
  const gold = loot.gold + income.gold;
  const energy = loot.energy + income.energy;
  const r = applyIncome(side.village, gold, energy);
  side.village = r.village;
  events.push({
    type: 'raidIncome', sideId: side.sideId,
    loot: { ...loot }, base: income.base, mines: income.mines, generators: income.generators,
    gold, energy,
  });
  if (r.lostGold > 0 || r.lostEnergy > 0) {
    events.push({ type: 'storageOverflow', sideId: side.sideId, lostGold: r.lostGold, lostEnergy: r.lostEnergy });
  }
}

/**
 * Bucht ein Raid-Ergebnis in m (verändert m). Beute wird auf die volle
 * Kobold-Beute dieser Ante begrenzt.
 * @param {Match} m
 * @param {Side} side
 * @param {any} battleResult
 * @param {MatchEvent[]} events
 */
function bookRaid(m, side, battleResult, events) {
  const max = lootForKobold(m.phase === 'raidLager' ? 'lager' : 'festung', m.ante);
  const clamp = (/** @type {unknown} */ v, /** @type {number} */ hi) =>
    (Number.isInteger(v) ? Math.min(Math.max(/** @type {number} */ (v), 0), hi) : 0);
  const loot = {
    gold: clamp(battleResult.loot?.gold, max.gold),
    energy: clamp(battleResult.loot?.energy, max.energy),
  };
  m.pendingResults[String(side.sideId)] = {
    stars: battleResult.stars, percent: battleResult.percent, ticksUsed: battleResult.ticksUsed, loot,
  };
  events.push({ type: 'raidResult', sideId: side.sideId, phase: m.phase, stars: battleResult.stars,
    percent: battleResult.percent });
  creditRaid(side, loot, events);
}

/**
 * Ergebnis eines Kobold-Raids einer Seite. Die Phase wechselt erst mit
 * advance(), sobald beide Seiten fertig sind.
 * @param {Match} match
 * @param {number} sideId
 * @param {any} battleResult aus battle-result.js ({stars, percent, ticksUsed, loot})
 * @returns {MatchUpdate}
 */
export function submitRaidResult(match, sideId, battleResult) {
  if (!RAID_PHASES.includes(match.phase)) return reject(match, 'Gerade läuft kein Kobold-Raid.');
  if (!match.sides[sideId]) return reject(match, 'Unbekannte Seite.');
  if (match.pendingResults[String(sideId)]) return reject(match, 'Ergebnis wurde schon gemeldet.');
  const bad = invalidResult(battleResult);
  if (bad) return reject(match, bad);
  const m = cloneMatch(match);
  /** @type {MatchEvent[]} */
  const events = [];
  bookRaid(m, m.sides[sideId], battleResult, events);
  return { ok: true, match: m, events };
}

/**
 * Raid-Timer + Nachfrist abgelaufen: fehlende Seiten bekommen ein leeres
 * Ergebnis (keine Beute, Einkommen gibt es trotzdem). Verändert m.
 * @param {Match} m
 * @param {MatchEvent[]} events
 */
export function fillMissingRaids(m, events) {
  for (const side of m.sides) {
    if (m.pendingResults[String(side.sideId)]) continue;
    events.push({ type: 'resultMissing', sideId: side.sideId, phase: m.phase });
    bookRaid(m, side, emptyResult(m), events);
  }
}

/**
 * Ergebnis «nichts erreicht, volle Zeit».
 * @param {Match} m
 */
function emptyResult(m) {
  const seconds = m.phase === 'raidLager' ? raidSeconds('lager', m.ante, m.tutorialMode)
    : m.phase === 'raidFestung' ? CONFIG.timers.koboldFortress : CONFIG.timers.pvp;
  return { stars: 0, percent: 0, ticksUsed: seconds * CONFIG.battle.ticksPerSecond, loot: { gold: 0, energy: 0 } };
}

/**
 * PvP-Ergebnis einer Seite (ihr Angriff auf das gegnerische Snapshot-Dorf).
 * Sind beide da, wird sofort ausgewertet.
 * @param {Match} match
 * @param {number} sideId Angreifer
 * @param {any} battleResult
 * @returns {MatchUpdate}
 */
export function submitPvpResult(match, sideId, battleResult) {
  if (match.phase !== 'pvp') return reject(match, 'Gerade läuft kein PvP.');
  if (!match.sides[sideId]) return reject(match, 'Unbekannte Seite.');
  if (match.pendingResults[String(sideId)]) return reject(match, 'Ergebnis wurde schon gemeldet.');
  const bad = invalidResult(battleResult);
  if (bad) return reject(match, bad);
  const m = cloneMatch(match);
  /** @type {MatchEvent[]} */
  const events = [];
  m.pendingResults[String(sideId)] = {
    stars: battleResult.stars, percent: battleResult.percent, ticksUsed: battleResult.ticksUsed,
  };
  if (m.sides.every((s) => m.pendingResults[String(s.sideId)])) resolvePvp(m, m.tick, events);
  return { ok: true, match: m, events };
}

/**
 * PvP-Timer + Nachfrist abgelaufen: fehlende Ergebnisse = 0 Sterne, 0 %,
 * volle Zeit; dann auswerten. Verändert m.
 * @param {Match} m
 * @param {number} startTick
 * @param {MatchEvent[]} events
 */
export function fillMissingPvp(m, startTick, events) {
  for (const side of m.sides) {
    if (m.pendingResults[String(side.sideId)]) continue;
    events.push({ type: 'resultMissing', sideId: side.sideId, phase: 'pvp' });
    const { stars, percent, ticksUsed } = emptyResult(m);
    m.pendingResults[String(side.sideId)] = { stars, percent, ticksUsed };
  }
  resolvePvp(m, startTick, events);
}

/**
 * Verlierer nach SPEC 10: weniger Sterne → weniger % → mehr Zeit.
 * @param {PvpScore} a Seite 0
 * @param {PvpScore} b Seite 1
 * @returns {0 | 1 | null} sideId des Verlierers, null = Unentschieden
 */
export function pvpLoser(a, b) {
  if (a.stars !== b.stars) return a.stars < b.stars ? 0 : 1;
  if (a.percent !== b.percent) return a.percent < b.percent ? 0 : 1;
  if (a.ticksUsed !== b.ticksUsed) return a.ticksUsed > b.ticksUsed ? 0 : 1;
  return null;
}

/**
 * Wertet das PvP aus: Leben, Trotz-Bonus, Statistik, Matchende (verändert m).
 * @param {Match} m
 * @param {number} startTick Beginn der nächsten Phase
 * @param {MatchEvent[]} events
 */
function resolvePvp(m, startTick, events) {
  const scores = m.sides.map((s) => /** @type {PvpScore} */ (m.pendingResults[String(s.sideId)]));
  const loser = pvpLoser(scores[0], scores[1]);
  const bloodMoon = m.ante >= CONFIG.match.bloodMoonFromAnte;
  const loss = bloodMoon ? CONFIG.match.lifeLoss.bloodMoon : CONFIG.match.lifeLoss.normal;

  for (const side of m.sides) {
    const own = scores[side.sideId];
    const other = scores[1 - side.sideId];
    /** @type {'win'|'loss'|'draw'} */
    const outcome = loser === null ? 'draw' : loser === side.sideId ? 'loss' : 'win';
    const lost = outcome === 'draw' ? loss.draw : outcome === 'loss' ? loss.loser : 0;
    side.lives = Math.max(0, side.lives - lost);
    side.pvpStarsTotal += own.stars;
    side.pvpPercentTotal += own.percent;
    side.history.push({
      ante: m.ante, stars: own.stars, percent: own.percent, ticksUsed: own.ticksUsed,
      opponentStars: other.stars, outcome, livesLost: lost, livesAfter: side.lives,
    });
    if (lost > 0) events.push({ type: 'livesLost', sideId: side.sideId, amount: lost, lives: side.lives });
    if (outcome === 'loss') {
      const bonus = trotzBonus(m.ante);
      const r = applyIncome(side.village, bonus.gold, bonus.energy);
      side.village = r.village;
      events.push({ type: 'defianceBonus', sideId: side.sideId, gold: bonus.gold, energy: bonus.energy });
      if (r.lostGold > 0 || r.lostEnergy > 0) {
        events.push({ type: 'storageOverflow', sideId: side.sideId, lostGold: r.lostGold, lostEnergy: r.lostEnergy });
      }
    }
  }
  events.push({ type: 'pvpResult', ante: m.ante, loser, bloodMoon, scores: scores.map((s) => ({ ...s })) });

  const winner = matchWinner(m);
  if (winner === null) {
    enterPhase(m, 'result', startTick, events);
  } else {
    m.winner = winner;
    enterPhase(m, 'finished', startTick, events);
    events.push({ type: 'matchEnd', winner });
  }
}

/**
 * Sieger, falls das Match vorbei ist. Beide auf 0 → mehr PvP-Sterne, dann
 * mehr PvP-Prozent, sonst Unentschieden.
 * @param {Match} m
 * @returns {number | 'draw' | null} null = Match läuft weiter
 */
export function matchWinner(m) {
  const [a, b] = m.sides;
  if (a.lives > 0 && b.lives > 0) return null;
  if (a.lives > 0) return a.sideId;
  if (b.lives > 0) return b.sideId;
  if (a.pvpStarsTotal !== b.pvpStarsTotal) return a.pvpStarsTotal > b.pvpStarsTotal ? a.sideId : b.sideId;
  if (a.pvpPercentTotal !== b.pvpPercentTotal) {
    return a.pvpPercentTotal > b.pvpPercentTotal ? a.sideId : b.sideId;
  }
  return 'draw';
}
