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
 * die Szene «Warte auf Partner …».
 * Getrennt (Prompt 22): Der Host schreibt battles/{key}/dropped/{uid} =
 * {tick, key} (letzter Eintrag des Spielers). Ab da wartet niemand mehr auf
 * ihn, und alle Geräte (auch der Host beim Nachrechnen) ignorieren seine
 * Einträge nach diesem Schlüssel – deterministisch für alle. Vorher wird
 * noch gewartet, bis alle seine Einträge bis zu diesem Schlüssel da sind.
 * Ist man selbst getrennt worden, schaut man nur noch zu (onSelfDrop).
 * Zuschauer (spectator, nach dem Wiederverbinden): sendet nichts, liest
 * auch die eigenen früheren Einträge und holt schnell auf.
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
import { NETLOG } from './net-log.js';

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
 * @property {boolean} [spectator] nur zuschauen (nach dem Wiederverbinden)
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
    this.spectator = Boolean(o.spectator);
    /** Spieler, deren Einträge gelesen werden (Zuschauer: auch die eigenen) */
    this.players = this.spectator ? [...o.partners, { uid: this.uid, playerId: o.playerId }] : o.partners;
    this.log = o.log ?? ((msg) => { NETLOG.add('lockstep', `${o.key}: ${msg}`); console.warn(`[Lockstep ${o.key}] ${msg}`); });
    this.delay = NET.lockstepDelayTicks;
    /** @type {Map<string, number>} gemeldeter Tick je Partner (jeder Befehl hat tick ≥ 0) */
    this.clocks = new Map(this.players.map((p) => [p.uid, 0]));
    /** @type {Map<string, string>} letzter gelesener Schlüssel je Spieler */
    this.seenKey = new Map();
    /** @type {Record<string, {tick: number, key: string}>} getrennte Spieler (vom Host) */
    this.drops = {};
    /** @type {Array<{k: string, uid: string, input: any}>} angenommene fremde Befehle */
    this.received = [];
    /** selbst getrennt worden: nur noch zuschauen */
    this.selfDropped = false;
    /** @type {() => void} */
    this.onSelfDrop = () => {};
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

  /** Listener anmelden (Eingaben nur mit Partnern bzw. als Zuschauer nötig). */
  start() {
    this.stops.push(this.db.onValue(PATHS.dropped(this.code, this.key), (v) => this.onDrops(v ?? {})));
    if (this.players.length === 0) return this;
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
   * Neue Einträge unter dropped/: eigene → zuschauen; fremde → seine
   * späteren Befehle zurücknehmen und nicht mehr auf ihn warten.
   * @param {Record<string, any>} all
   */
  onDrops(all) {
    for (const [uid, d] of Object.entries(all)) {
      if (this.drops[uid] || !d) continue;
      const drop = { tick: Number(d.tick) || 0, key: String(d.key ?? '') };
      this.drops[uid] = drop;
      if (uid === this.uid && !this.spectator) {
        this.selfDropped = true;
        this.log('Verbindung war zu lange weg – ab jetzt nur zuschauen');
        this.onSelfDrop();
        continue;
      }
      for (const r of this.received.filter((x) => x.uid === uid && x.k > drop.key)) this.unaccept(r);
    }
  }

  /**
   * Einen schon angenommenen Befehl eines Getrennten zurücknehmen.
   * @param {{k: string, uid: string, input: any}} r
   */
  unaccept(r) {
    const same = (/** @type {any} */ i) => i.playerId === r.input.playerId && i.seq === r.input.seq && i.kind === r.input.kind;
    const before = this.battle.pending.length;
    this.battle.pending = this.battle.pending.filter((/** @type {any} */ i) => !same(i));
    this.battle.inputs = this.battle.inputs.filter((/** @type {any} */ i) => !same(i));
    this.received = this.received.filter((x) => x !== r);
    if (this.battle.pending.length === before) this.log(`Befehl von Spieler ${r.input.playerId} war schon ausgeführt (Desync möglich)`);
  }

  /**
   * Eintrag aus battles/{key}/inputs (Partner; als Zuschauer auch eigene).
   * @param {string} k push-Schlüssel @param {any} v
   */
  remote(k, v) {
    if (!v || (v.uid === this.uid && !this.spectator)) return;
    const p = this.players.find((x) => x.uid === v.uid);
    if (!p || !Number.isInteger(v.tick)) return;
    if (k > (this.seenKey.get(p.uid) ?? '')) this.seenKey.set(p.uid, k);
    const drop = this.drops[p.uid];
    if (drop && k > drop.key) return; // nach der Trennung: zählt nicht
    this.clocks.set(p.uid, Math.max(this.clocks.get(p.uid) ?? 0, v.tick));
    const input = decodeInput(v);
    if (!input || input.playerId !== p.playerId) return;
    const r = acceptInput(this.battle, input);
    if (r.ok) { this.received.push({ k, uid: p.uid, input }); return; }
    if (!r.late) return;
    this.lateIn += 1;
    this.log(`zu spät: ${input.kind} von Spieler ${p.playerId} (Ausführung ${input.execTick}, hier schon Tick ${this.battle.tick})`);
    if (!this.spectator) this.db.set(`${PATHS.late(this.code, this.key)}/${k}`, { uid: this.uid, from: v.uid, tick: this.battle.tick }).catch(() => {});
  }

  /**
   * Darf der nächste Tick gerechnet werden? Auf Getrennte wird nur noch
   * gewartet, bis ihre Einträge bis zum Trenn-Schlüssel angekommen sind.
   */
  canStep() {
    const need = this.battle.tick - (this.delay - 1);
    return this.players.every((p) => {
      const drop = this.drops[p.uid];
      if (drop) return drop.key === '' || (this.seenKey.get(p.uid) ?? '') >= drop.key;
      return (this.clocks.get(p.uid) ?? 0) >= need;
    });
  }

  /** Spieler, auf die noch gewartet wird (nicht getrennt). */
  live() {
    return this.players.filter((p) => !this.drops[p.uid]);
  }

  /** Langsamster Partner (für die Anzeige). */
  behind() {
    let min = Infinity;
    for (const p of this.live()) min = Math.min(min, this.clocks.get(p.uid) ?? 0);
    return min === Infinity ? 0 : Math.max(0, this.battle.tick - min);
  }

  /** Nur zuschauen (Zuschauer oder selbst getrennt)? */
  get spectating() {
    return this.spectator || this.selfDropped;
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
    this.stepOnce(stepFn);
    // Zuschauer: aufholen, solange der Partner weit voraus ist
    for (let n = 1; this.spectator && n < CONFIG.net.spectatorCatchUpTicks && !this.battle.ended
      && this.lead() > this.delay && this.canStep(); n++) this.stepOnce(stepFn);
    return true;
  }

  /** @param {() => void} stepFn */
  stepOnce(stepFn) {
    stepFn();
    recordHash(this.battle, this.hashes);
    if (this.battle.ended || this.battle.tick % NET.heartbeatTicks === 0) this.beat();
  }

  /** So weit ist der schnellste nicht getrennte Spieler voraus. */
  lead() {
    let max = -Infinity;
    for (const p of this.live()) max = Math.max(max, this.clocks.get(p.uid) ?? 0);
    return max === -Infinity ? 0 : max - this.battle.tick;
  }

  /** Herzschlag senden (nur mit Partnern). */
  beat() {
    if (this.partners.length === 0 || this.spectator || this.selfDropped || this.lastBeat === this.battle.tick) return;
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
    if (this.spectator || this.selfDropped) return { ok: false, reason: 'Du schaust zu – ab dem nächsten Kampf spielst du wieder mit.' };
    const r = queueDeploy(this.battle, {
      playerId: this.playerId, type: cmd.type, cellX: cmd.cellX, cellY: cmd.cellY, tick: this.battle.tick,
    });
    if (r.ok) this.upload();
    return r;
  }

  surrender() {
    if (this.spectator || this.selfDropped) return;
    surrender(this.battle, this.playerId, this.partners.length > 0 ? this.delay : 0);
    this.upload();
  }
}
