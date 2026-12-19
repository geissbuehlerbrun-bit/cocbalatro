/**
 * Sandbox «Bauphase testen»: ein echtes Match (Spieler 1 gegen Bot 2,
 * Tutorial «kurz»), vorgespult bis Bauphase A von Ante 1. Danach bekommt
 * Spieler 1 die Test-Werte aus CONFIG.buildUi.sandbox (5000 Gold,
 * 5000 Energie, Rathaus 3). Nur dieses Vorbereiten ändert das Match direkt;
 * die Szene selbst geht ausschliesslich über den actionSink.
 */
import { CONFIG } from '../config.js';
import { advance, createMatch } from '../core/match.js';
import { graceTicks } from '../core/match-phases.js';
import { LocalMatchHost } from './action-sink.js';

export const PLAYER_ID = 1;
export const BOT_ID = 2;

/**
 * @param {number} [seed]
 * @returns {LocalMatchHost}
 */
export function createSandboxHost(seed = 4711) {
  const created = createMatch({ seed, players: [PLAYER_ID, BOT_ID], tutorial: 'kurz' });
  if (!created.ok) throw new Error(created.reason);
  let match = created.match;
  // Kobold-Raid überspringen: Timer + Gnadenfrist ablaufen lassen → Bauphase A
  const r = advance(match, /** @type {number} */ (match.phaseEndsAtTick) + graceTicks());
  if (!r.ok) throw new Error(r.reason);
  match = r.match;
  const sb = CONFIG.buildUi.sandbox;
  const side = match.sides[0];
  side.village.gold = sb.gold;
  side.village.energy = sb.energy;
  side.village.townHallLevel = sb.townHall;
  for (const b of side.village.buildings) if (b.type === 'rathaus') b.level = sb.townHall;
  return new LocalMatchHost(match, PLAYER_ID);
}
