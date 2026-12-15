/**
 * Eingabe-Schnittstelle der Kampf-Szene (SPEC 12).
 *
 * Die Szene ruft NIE battle.js direkt auf, sondern nur einen InputSink:
 *   sink.deploy({type, cellX, cellY})  → Truppe absetzen
 *   sink.surrender()                   → Aufgeben
 * Im Einzelspieler führt LocalInputSink den Befehl sofort im eigenen Kampf
 * aus (queueDeploy rechnet tick + Lockstep-Verzögerung). Im Netzwerk wird
 * später ein NetInputSink dieselben Befehle {Truppe, Feld, Tick} an die
 * anderen senden und sie erst beim gemeinsamen Ausführungs-Tick einreihen.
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

/**
 * Netz-Match (Prompt 20): Befehle gehen sofort in den eigenen Kampf (im
 * 1vs1 greift jeder allein an, kein Lockstep nötig) und werden laufend nach
 * battles/{key}/inputs geschrieben – für Replays und zum Nachrechnen.
 */
export class NetInputSink extends LocalInputSink {
  /**
   * @param {ReturnType<typeof import('../core/battle.js').createBattle>} battle
   * @param {number} playerId
   * @param {{uploadInputs: (key: string, inputs: any[], from: number) => number}} client
   * @param {string} key Kampf-Schlüssel
   */
  constructor(battle, playerId, client, key) {
    super(battle, playerId);
    this.client = client;
    this.key = key;
    /** schon hochgeladene Eingaben */
    this.sent = 0;
  }

  /** @param {DeployCommand} cmd */
  deploy(cmd) {
    const r = super.deploy(cmd);
    this.upload();
    return r;
  }

  surrender() {
    super.surrender();
    this.upload();
  }

  upload() {
    this.sent = this.client.uploadInputs(this.key, this.battle.inputs, this.sent);
  }
}
