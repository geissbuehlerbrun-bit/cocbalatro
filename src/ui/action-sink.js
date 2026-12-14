/**
 * Schnittstelle der Bauphase (SPEC 2, 11): Die Szene ändert Dorf und Armee
 * NIE direkt, sondern nur über actionSink.apply(action). Aktionen sind die
 * von match.applyAction (placeNew, move, arrange, upgrade, upgradeAllWalls,
 * train, dismiss, research); sideId setzt der Sink.
 *
 * LocalMatchHost führt das Match im Gerät: lokal = match.applyAction. Ein
 * Netzwerk-Sink wird später dieselbe apply()-Methode anbieten, die Aktion
 * an den Host senden und dessen Antwort («Nicht genug Gold») zurückgeben.
 */
import { advance, applyAction, setReady, sideOfPlayer } from '../core/match.js';
import { readyAllowed } from '../core/match-phases.js';

/**
 * @typedef {object} ActionResult
 * @property {boolean} ok
 * @property {string} [reason]
 */

/**
 * @typedef {object} ActionSink
 * @property {(action: {type: string} & Record<string, any>) => ActionResult} apply
 * @property {(ready: boolean) => ActionResult} setReady
 */

/** Ein Match im Gerät (Einzelspieler, Sandbox, später Host). */
export class LocalMatchHost {
  /**
   * @param {import('../core/match.js').Match} match
   * @param {number} playerId
   */
  constructor(match, playerId) {
    this.match = match;
    this.playerId = playerId;
    /** @type {any[]} Ereignisse seit dem letzten Abholen */
    this.events = [];
  }

  /** Eigene Seite. */
  get side() {
    const s = sideOfPlayer(this.match, this.playerId);
    if (!s) throw new Error('Spieler gehört zu keiner Seite.');
    return s;
  }

  /** @param {{type: string} & Record<string, any>} action @returns {ActionResult} */
  apply(action) {
    const r = applyAction(this.match, this.playerId, { ...action, sideId: this.side.sideId });
    if (!r.ok) return { ok: false, reason: r.reason };
    this.match = r.match;
    this.events.push(...r.events);
    return { ok: true };
  }

  /** @param {boolean} ready @returns {ActionResult} */
  setReady(ready) {
    return this.readyFor(this.playerId, ready);
  }

  /** @param {number} playerId @param {boolean} ready @returns {ActionResult} */
  readyFor(playerId, ready) {
    const r = setReady(this.match, playerId, ready);
    if (!r.ok) return { ok: false, reason: r.reason };
    this.match = r.match;
    this.events.push(...r.events);
    return { ok: true };
  }

  /** Darf die eigene Seite «Bereit» drücken? */
  readyCheck() {
    return readyAllowed(this.match, this.side);
  }

  /** Ein Match-Tick (10 pro Sekunde): Timer und Phasenwechsel. */
  tick() {
    const r = advance(this.match, this.match.tick + 1);
    if (r.ok) {
      this.match = r.match;
      this.events.push(...r.events);
    }
  }
}
