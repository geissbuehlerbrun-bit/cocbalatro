/**
 * Match-Regeln für Verbindungsabbrüche (Prompt 22, SPEC 12). Rein und
 * deterministisch wie der Rest von core/:
 *   - placeLeftovers: Bauphase abgelaufen → Gebäude im Inventar werden mit
 *     autoPlace gesetzt (z. B. wenn ein Spieler die Verbindung verlor)
 *   - markAbsent: ein Spieler ist länger als reconnectSeconds weg → im 2vs2
 *     zählt sein «Bereit» nicht mehr, der Partner spielt allein weiter
 *   - forfeit: eine Seite ist ganz weg → sie verliert das Match
 */
import { cloneMatch, enterPhase } from './match-phases.js';
import { reject } from './match-results.js';
import { autoPlace } from './village.js';

/** @typedef {import('./match-phases.js').Match} Match */
/** @typedef {import('./match-phases.js').MatchEvent} MatchEvent */
/** @typedef {import('./match-results.js').MatchUpdate} MatchUpdate */

/**
 * Ungesetzte Gebäude aller Seiten automatisch platzieren (verändert m).
 * Reihenfolge nach Gebäude-ID, damit jedes Gerät dasselbe Dorf erhält.
 * @param {Match} m
 * @param {MatchEvent[]} events
 */
export function placeLeftovers(m, events) {
  for (const side of m.sides) {
    const open = side.village.buildings.filter((b) => b.x === null || b.y === null).map((b) => b.id).sort((a, b) => a - b);
    /** @type {number[]} */
    const placed = [];
    for (const id of open) {
      const r = autoPlace(side.village, id);
      if (!r.ok) continue;
      side.village = r.village;
      placed.push(id);
    }
    if (placed.length > 0) events.push({ type: 'autoPlaced', sideId: side.sideId, ids: placed });
  }
}

/**
 * Spieler, die nicht mehr mitspielen (länger als reconnectSeconds getrennt).
 * @param {Match} m
 * @returns {number[]}
 */
export function absentPlayers(m) {
  return Array.isArray(/** @type {any} */ (m).absent) ? /** @type {any} */ (m).absent : [];
}

/**
 * Spieler ist endgültig weg (2vs2: sein «Bereit» wird nicht mehr verlangt).
 * @param {Match} match
 * @param {number} playerId
 * @returns {MatchUpdate}
 */
export function markAbsent(match, playerId) {
  const side = match.sides.find((s) => s.players.includes(playerId));
  if (!side) return reject(match, 'Unbekannter Spieler.');
  if (absentPlayers(match).includes(playerId)) return reject(match, 'Schon abwesend.');
  const m = /** @type {any} */ (cloneMatch(match));
  m.absent = [...absentPlayers(match), playerId].sort((a, b) => a - b);
  return { ok: true, match: m, events: [{ type: 'playerAbsent', playerId, sideId: side.sideId }] };
}

/**
 * Sind alle Spieler einer Seite abwesend?
 * @param {Match} m
 * @param {number} sideId
 */
export function sideGone(m, sideId) {
  const absent = absentPlayers(m);
  return m.sides[sideId].players.every((p) => absent.includes(p));
}

/**
 * Eine Seite gibt auf (alle Spieler weg): sie verliert alle Leben, die
 * andere Seite gewinnt, das Match endet sofort.
 * @param {Match} match
 * @param {number} sideId
 * @returns {MatchUpdate}
 */
export function forfeit(match, sideId) {
  if (match.phase === 'finished') return reject(match, 'Das Match ist schon vorbei.');
  if (sideId !== 0 && sideId !== 1) return reject(match, 'Unbekannte Seite.');
  const m = cloneMatch(match);
  /** @type {MatchEvent[]} */
  const events = [{ type: 'forfeit', sideId }];
  m.sides[sideId].lives = 0;
  m.winner = 1 - sideId;
  enterPhase(m, 'finished', m.tick, events);
  events.push({ type: 'matchEnd', winner: m.winner });
  return { ok: true, match: m, events };
}
