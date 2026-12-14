/**
 * Tick-Uhr der Simulation (SPEC 9: 10 Ticks pro Sekunde).
 * Die Logik zählt nur Ticks; Sekunden dienen der Anzeige und dem Umrechnen
 * von CONFIG-Werten.
 */
import { CONFIG } from '../config.js';

export class TickClock {
  constructor() {
    /** Aktueller Tick, beginnt bei 0. */
    this.tick = 0;
    /** Ticks pro Sekunde aus CONFIG. */
    this.ticksPerSecond = CONFIG.battle.ticksPerSecond;
  }

  /** Einen Tick weiterzählen. */
  advance() {
    this.tick += 1;
  }

  /**
   * Sekunden → Ticks (gerundet, z. B. 0.5 s → 5 Ticks).
   * @param {number} seconds
   * @returns {number}
   */
  secondsToTicks(seconds) {
    return Math.round(seconds * this.ticksPerSecond);
  }

  /**
   * Ticks → Sekunden, NUR zur Anzeige.
   * @param {number} ticks
   * @returns {number}
   */
  ticksToSeconds(ticks) {
    return ticks / this.ticksPerSecond;
  }
}
