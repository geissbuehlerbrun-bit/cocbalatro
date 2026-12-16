/**
 * Eingabe-Schnittstelle der Kampf-Szene (SPEC 12).
 *
 * Die Szene ruft NIE battle.js direkt auf, sondern nur einen InputSink:
 *   sink.deploy({type, cellX, cellY})  → Truppe absetzen
 *   sink.surrender()                   → Aufgeben
 * Im Einzelspieler führt LocalInputSink den Befehl sofort im eigenen Kampf
 * aus (queueDeploy rechnet tick + Lockstep-Verzögerung). Im Netz ist der
 * Sink ein Lockstep (src/net/lockstep.js): er sendet dieselben Befehle
 * {Truppe, Feld, Tick} und hat zusätzlich tryStep() (Tor) und waiting.
 */
import { queueDeploy, surrender } from '../core/battle.js';

/**
 * @typedef {object} DeployCommand
 * @property {string} type   Truppentyp
 * @property {number} cellX  Feld im Kampf-Raster (0..29)
 * @property {number} cellY
 */

/**
 * @typedef {object} InputSink
 * @property {(cmd: DeployCommand) => {ok: boolean, reason?: string}} deploy
 * @property {() => void} surrender
 * @property {(stepFn: () => void) => boolean} [tryStep]  Netz: Tick nur rechnen, wenn das Lockstep-Tor offen ist
 * @property {boolean} [waiting]  Netz: wartet schon länger auf den Partner
 * @property {boolean} [spectating]  Netz (Prompt 22): nur zuschauen, Absetzen geht nicht
 */

/** Einzelspieler: Befehle gehen direkt in den lokalen Kampf. */
export class LocalInputSink {
  /**
   * @param {ReturnType<typeof import('../core/battle.js').createBattle>} battle
   * @param {number} playerId
   */
  constructor(battle, playerId) {
    this.battle = battle;
    this.playerId = playerId;
  }

  /** @param {DeployCommand} cmd */
  deploy(cmd) {
    return queueDeploy(this.battle, {
      playerId: this.playerId, type: cmd.type, cellX: cmd.cellX, cellY: cmd.cellY, tick: this.battle.tick,
    });
  }

  surrender() {
    surrender(this.battle, this.playerId);
  }
}
