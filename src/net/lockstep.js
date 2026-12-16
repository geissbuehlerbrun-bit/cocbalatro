/**
 * Lockstep für gemeinsame Angriffe (Prompt 21, SPEC 11, 12). Beide Handys
 * eines Teams rechnen denselben Kampf. Es werden nur Befehle gesendet:
 *   - Absetzen/Aufgeben gehen nach battles/{key}/inputs mit
 *     tick = aktueller Tick, ausgeführt bei tick + lockstepDelayTicks (5)
 *   - alle heartbeatTicks (2) ein «Herzschlag» {kind: 'clock', tick} in
 *     DIESELBE Liste: Firebase liefert die Einträge eines Absenders in
 *     Schreib-Reihenfolge, ein Herzschlag kommt also nie vor einem älteren
 *     Befehl an.
 * Tor: Tick T darf nur gerechnet werden, wenn jeder Partner mindestens
 * T − (Verzögerung − 1) gemeldet hat. Jeder spätere Befehl des Partners
 * trägt dann einen Tick ≥ T − 4 und wird bei ≥ T + 1 ausgeführt – für T
 * kann nichts mehr kommen. Sonst wartet das Gerät; nach maxWaitTicks zeigt
 * die Szene «Warte auf Partner …». Ist der Partner getrennt (players/…/
 * connected = false), spielt man allein weiter (SPEC 12).
 * Kommt trotzdem ein Befehl zu spät, wird er verworfen, gezählt und unter
 * battles/{key}/late gemeldet; der Absender sieht «zu spät», der Host lässt
 * ihn beim Nachrechnen weg.
 *
 * Im 1vs1 (keine Partner) ist das Tor immer offen und es gibt keine
 * Herzschläge; Befehle gehen trotzdem sofort hoch (Replay, Nachrechnen).
 */
import { CONFIG } from '../config.js';
import { acceptInput, queueDeploy, surrender } from '../core/battle.js';
import { stateHash } from '../core/battle-result.js';
import { PATHS } from './db.js';
import { decodeInput, encodeClock, encodeInput } from './match-sync.js';

const NET = CONFIG.net;

/**
 * Nach einem Tick ggf. eine Zustands-Prüfsumme festhalten (Desync-Bericht).
 * Gleiche Regel auf jedem Gerät und beim Host.
 * @param {any} battle @param {number[]} hashes
 */
export function recordHash(battle, hashes) {
  if (battle.tick > 0 && battle.tick % NET.hashEveryTicks === 0) hashes.push(stateHash(battle));
}

/**
 * @typedef {object} LockstepOptions
 * @property {import('./db.js').NetDb} db
 * @property {string} code
 * @property {string} key       Kampf-Schlüssel «3_pvp_0»
 * @property {any} battle       aus core/battle.js
 * @property {number} playerId
 * @property {Array<{uid: string, playerId: number}>} partners  andere Spieler im selben Kampf
 * @property {(uid: string) => boolean} [isGone]  Partner getrennt?
 * @property {(msg: string) => void} [log]
 */

export class Lockstep {
  /** @param {LockstepOptions} o */
  constructor(o) {
    this.db = o.db;
    this.code = o.code;
    this.key = o.key;
    this.battle = o.battle;
    this.playerId = o.playerId;
    this.uid = o.db.uid;
    this.partners = o.partners;
    this.isGone = o.isGone ?? (() => false);
    this.log = o.log ?? ((msg) => console.warn(`[Lockstep ${o.key}] ${msg}`));
    this.delay = NET.lockstepDelayTicks;
    /** @type {Map<string, number>} gemeldeter Tick je Partner (jeder Befehl hat tick ≥ 0) */
    this.clocks = new Map(o.partners.map((p) => [p.uid, 0]));
    /** schon hochgeladene eigene Eingaben */
    this.sent = 0;
    /** @type {number[]} Zustands-Prüfsummen */
    this.hashes = [];
    /** Ticks in Folge gewartet */
    this.waited = 0;
    /** beim eigenen Gerät zu spät angekommene Partner-Befehle */
    this.lateIn = 0;
    /** eigene Befehle, die beim Partner zu spät kamen */
    this.lateOut = 0;
    /** @type {(msg: string) => void} */
    this.onLate = () => {};
    /** @type {Array<() => void>} */
    this.stops = [];
    this.lastBeat = -1;
  }

  /** Listener anmelden (nur mit Partnern nötig). */
  start() {
    if (this.partners.length === 0) return this;
    this.stops.push(this.db.onChildAdded(PATHS.inputs(this.code, this.key), (k, v) => this.remote(k, v)));
    this.stops.push(this.db.onChildAdded(PATHS.late(this.code, this.key), (_k, v) => {
      if (v?.from !== this.uid) return;
      this.lateOut += 1;
      this.onLate('Befehl kam beim Partner zu spät.');
    }));
    return this;
  }

  stop() {
    for (const s of this.stops) s();
    this.stops = [];
  }

  /**
   * Eintrag eines Partners aus battles/{key}/inputs.
   * @param {string} k push-Schlüssel @param {any} v
   */
  remote(k, v) {
    if (!v || v.uid === this.uid) return;
    const p = this.partners.find((x) => x.uid === v.uid);
    if (!p || !Number.isInteger(v.tick)) return;
    this.clocks.set(p.uid, Math.max(this.clocks.get(p.uid) ?? 0, v.tick));
    const input = decodeInput(v);
    if (!input || input.playerId !== p.playerId) return;
    const r = acceptInput(this.battle, input);
    if (r.ok || !r.late) return;
    this.lateIn += 1;
    this.log(`zu spät: ${input.kind} von Spieler ${p.playerId} (Ausführung ${input.execTick}, hier schon Tick ${this.battle.tick})`);
    this.db.set(`${PATHS.late(this.code, this.key)}/${k}`, { uid: this.uid, from: v.uid, tick: this.battle.tick }).catch(() => {});
  }

  /** Darf der nächste Tick gerechnet werden? */
  canStep() {
    const need = this.battle.tick - (this.delay - 1);
    return this.partners.every((p) => this.isGone(p.uid) || (this.clocks.get(p.uid) ?? 0) >= need);
  }

  /** Langsamster Partner (für die Anzeige). */
  behind() {
    let min = Infinity;
    for (const p of this.partners) if (!this.isGone(p.uid)) min = Math.min(min, this.clocks.get(p.uid) ?? 0);
    return min === Infinity ? 0 : Math.max(0, this.battle.tick - min);
  }

  /** Wartet das Gerät schon länger als maxWaitTicks auf den Partner? */
  get waiting() {
    return this.waited > NET.maxWaitTicks;
  }

  /**
   * Einen Tick rechnen, falls das Tor offen ist. stepFn rechnet (die Szene
   * merkt sich dabei die Positionen fürs Zeichnen).
   * @param {() => void} stepFn
   * @returns {boolean} gerechnet?
   */
  tryStep(stepFn) {
    if (this.battle.ended) return false;
    if (this.lastBeat < 0) this.beat(); // «bin da» – auch während der Partner noch zählt
    if (!this.canStep()) {
      this.waited += 1;
      return false;
    }
    this.waited = 0;
    stepFn();
    recordHash(this.battle, this.hashes);
    if (this.battle.ended || this.battle.tick % NET.heartbeatTicks === 0) this.beat();
    return true;
  }

  /** Herzschlag senden (nur mit Partnern). */
  beat() {
    if (this.partners.length === 0 || this.lastBeat === this.battle.tick) return;
    this.lastBeat = this.battle.tick;
    this.write(encodeClock(this.battle.tick, this.playerId, this.uid));
  }

  /** @param {any} value */
  write(value) {
    const base = PATHS.inputs(this.code, this.key);
    this.db.set(`${base}/${this.db.newKey(base)}`, value).catch(() => {});
  }

  /** Eigene Eingaben (in Reihenfolge). */
  ownInputs() {
    return this.battle.inputs.filter((/** @type {any} */ i) => i.playerId === this.playerId);
  }

  /** Neue eigene Eingaben hochladen. */
  upload() {
    const own = this.ownInputs();
    for (let i = this.sent; i < own.length; i++) this.write(encodeInput(own[i], this.uid));
    this.sent = own.length;
  }

  // --- InputSink der Kampf-Szene ---

  /** @param {import('../ui/input-sink.js').DeployCommand} cmd */
  deploy(cmd) {
    const r = queueDeploy(this.battle, {
      playerId: this.playerId, type: cmd.type, cellX: cmd.cellX, cellY: cmd.cellY, tick: this.battle.tick,
    });
    if (r.ok) this.upload();
    return r;
  }

  surrender() {
    surrender(this.battle, this.playerId, this.partners.length > 0 ? this.delay : 0);
    this.upload();
  }
}
