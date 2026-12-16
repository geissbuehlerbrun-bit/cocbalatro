/**
 * Host-Seite des Netz-Matches (Prompt 20, SPEC 2, 10, 12). Läuft nur auf dem
 * Gerät des Hosts (zusätzlich zu dessen Client). Der Host ist die Autorität:
 *   - erzeugt den Seed und das Match (core/match.js), schreibt meta + match
 *   - führt die Phasen-Uhr in Server-Zeit (startAt, phaseEndsAt)
 *   - wendet actions/ in Ankunftsreihenfolge mit applyAction/setReady an,
 *     schreibt match/sides/{s} neu; Ablehnungen nach actionsResult/{id}
 *   - schreibt in der Sperre snapshots/{ante}/{side}
 *   - rechnet jedes gemeldete Kampfergebnis mit den Eingaben nach (in
 *     Stücken, BattleJobs); bei falscher Prüfsumme gilt sein Ergebnis
 *   - 2vs2: wartet auf die Ergebnisse beider Partner (höchstens
 *     resultWaitSeconds nach dem ersten). Weichen Prüfsummen ab, hält ein
 *     Desync-Bericht fest, ab welchem Tick (Zustands-Prüfsummen alle
 *     hashEveryTicks) ein Gerät vom Host-Ergebnis abwich
 * Alles, was der Host weiss, steht auch in Firebase: lädt er die Seite neu
 * oder übernimmt ein anderer, geht es mit resume() weiter.
 */
import { CONFIG } from '../config.js';
import { advance, applyAction, createMatch, setReady, submitPvpResult, submitRaidResult } from '../core/match.js';
import { createBattle, loadInputs } from '../core/battle.js';
import { BattleJobs } from '../ui/battle-jobs.js';
import { PATHS } from './db.js';
import {
  battleKey, battleKind, battleLeadMs, decodeHashes, decodeInputs, decodeState, encodePublic, encodeSide,
  firstDesync, joinMatch, playerIdFor, pvpParams, raidParams, tickAt,
} from './match-sync.js';
import { recordHash } from './lockstep.js';

/** Kampfphasen mit Vorlauf. */
const BATTLE_PHASES = ['raidLager', 'raidFestung', 'pvp'];

export class NetMatchHost {
  /**
   * @param {import('./db.js').NetDb} db
   * @param {string} code
   * @param {{jobs?: BattleJobs, log?: (msg: string) => void}} [o]
   */
  constructor(db, code, o = {}) {
    this.db = db;
    this.code = code;
    this.jobs = o.jobs ?? new BattleJobs();
    const out = o.log ?? ((/** @type {string} */ msg) => console.warn(`[Host ${code}] ${msg}`));
    this.log = (/** @type {string} */ msg) => { this.reports.push(msg); out(msg); };
    /** @type {any} */
    this.match = null;
    this.startAt = 0;
    /** @type {Record<string, {side: number, playerId: number}>} uid → Platz */
    this.seats = {};
    /** @type {Record<string, string>} uid → letzte verarbeitete Aktion */
    this.acks = {};
    /** @type {Array<{key: string, value: any}>} */
    this.queue = [];
    /** @type {Array<() => void>} */
    this.stops = [];
    /** @type {Map<string, () => void>} Kampf-Schlüssel → Abmelden */
    this.watching = new Map();
    /** @type {Set<string>} schon verarbeitete Ergebnisse */
    this.checked = new Set();
    /** @type {Map<string, {sideId: number, kind: any, reports: Record<string, any>, until: number}>} gesammelte Ergebnisse */
    this.collecting = new Map();
    /** @type {Record<string, any>} Spieler (verbunden?) */
    this.players = {};
    /** @type {string[]} Protokoll: Desync-Berichte, fehlende Ergebnisse */
    this.reports = [];
    this.dirty = { pub: false, sides: new Set() };
    this.lastFlush = 0;
    this.stopped = false;
    this.snapAnte = 0;
  }

  /**
   * Neues Match aus der Lobby: Seed, Match, alles schreiben, dann meta.state.
   * @param {{mode: '1v1' | '2v2', lives: number, tutorial: 'normal' | 'kurz'}} meta
   * @param {Record<string, {side: number, slot: number}>} players
   * @param {number} [seed]
   */
  async start(meta, players, seed = Math.floor(Math.random() * 2147483647)) {
    this.seatPlayers(players);
    const per = CONFIG.match.playersPerSide[meta.mode];
    const ids = [0, 1].map((side) => Array.from({ length: per }, (_, slot) => playerIdFor(side, slot)));
    const r = createMatch({ seed, mode: meta.mode, lives: meta.lives, players: ids, tutorial: meta.tutorial });
    if (!r.ok) throw new Error(r.reason);
    this.match = r.match;
    this.startAt = this.db.serverNow() + battleLeadMs(); // erste Phase ist ein Kampf
    await this.db.update(PATHS.match(this.code), this.encodeAll());
    await this.db.update(PATHS.meta(this.code), { seed, state: 'playing' });
    this.listen();
    this.enterBattlePhase();
  }

  /** Nach Neuladen oder Host-Wechsel: Zustand aus Firebase lesen. */
  async resume() {
    const [pubRec, s0, s1, players] = await Promise.all([
      this.db.get(PATHS.matchPublic(this.code)), this.db.get(PATHS.side(this.code, 0)),
      this.db.get(PATHS.side(this.code, 1)), this.db.get(PATHS.players(this.code)),
    ]);
    const pub = decodeState(pubRec);
    const sides = [decodeState(s0), decodeState(s1)];
    if (!pub || !sides[0] || !sides[1]) throw new Error('Kein Match zum Fortsetzen.');
    this.seatPlayers(players ?? {});
    this.acks = { ...(s0?.acks ?? {}), ...(s1?.acks ?? {}) };
    this.startAt = pubRec.startAt;
    let snapshots = null;
    if (['lock', 'pvp'].includes(pub.phase)) {
      const snaps = await Promise.all([0, 1].map((s) => this.db.get(PATHS.snapshot(this.code, pub.ante, s))));
      if (snaps[0] && snaps[1]) { snapshots = { 0: decodeState(snaps[0]), 1: decodeState(snaps[1]) }; this.snapAnte = pub.ante; }
    }
    this.match = joinMatch(pub, sides, snapshots);
    this.listen();
    this.enterBattlePhase(false);
  }

  /** @param {Record<string, any>} players */
  seatPlayers(players) {
    this.seats = {};
    for (const [uid, p] of Object.entries(players)) {
      if (p.side === 0 || p.side === 1) this.seats[uid] = { side: p.side, playerId: playerIdFor(p.side, p.slot ?? 0) };
    }
  }

  listen() {
    this.stops.push(this.db.onChildAdded(PATHS.actions(this.code), (key, value) => this.queue.push({ key, value })));
    this.stops.push(this.db.onValue(PATHS.players(this.code), (v) => { this.players = v ?? {}; }));
  }

  stop() {
    this.stopped = true;
    for (const s of this.stops) s();
    for (const s of this.watching.values()) s();
    this.stops = [];
    this.watching.clear();
    this.jobs.clear();
  }

  /** Alles für match/ (public + beide Seiten). */
  encodeAll() {
    /** @type {Record<string, any>} */
    const out = { public: encodePublic(this.match, this.startAt) };
    for (const side of this.match.sides) out[`sides/${side.sideId}`] = encodeSide(side, this.acksOf(side.sideId));
    return out;
  }

  /** Bestätigungen der Spieler einer Seite. @param {number} sideId */
  acksOf(sideId) {
    /** @type {Record<string, string>} */
    const out = {};
    for (const [uid, key] of Object.entries(this.acks)) if (this.seats[uid]?.side === sideId) out[uid] = key;
    return out;
  }

  /** Ein Logik-Tick (10 pro Sekunde). */
  tick() {
    if (!this.match || this.stopped || this.match.phase === 'finished') return;
    this.jobs.work();
    while (this.queue.length > 0) this.handleAction(/** @type {{key: string, value: any}} */ (this.queue.shift()));
    this.checkCollected();
    const before = `${this.match.ante}:${this.match.phase}`;
    const r = advance(this.match, Math.max(this.match.tick, tickAt(this.startAt, this.db.serverNow())));
    if (r.ok) this.match = r.match;
    if (`${this.match.ante}:${this.match.phase}` !== before) this.onPhase(r.events);
    this.flush();
  }

  /**
   * Eine Aktion eines Spielers (Bauen oder «Bereit»).
   * @param {{key: string, value: any}} item
   */
  handleAction({ key, value }) {
    const uid = String(value?.uid ?? '');
    if (this.acks[uid] && key <= this.acks[uid]) return; // schon verarbeitet (nach resume)
    const seat = this.seats[uid];
    if (!seat) return;
    this.acks[uid] = key;
    this.dirty.sides.add(seat.side);
    /** @type {any} */
    let a = {};
    try {
      a = typeof value.action === 'string' ? JSON.parse(value.action) : {};
    } catch {
      a = {};
    }
    const r = a.type === 'ready'
      ? setReady(this.match, seat.playerId, Boolean(a.ready))
      : applyAction(this.match, seat.playerId, { ...a, sideId: seat.side });
    if (!r.ok) {
      this.db.set(`${PATHS.actionsResult(this.code)}/${key}`, { uid, ok: false, reason: r.reason }).catch(() => {});
      return;
    }
    this.match = r.match;
    if (a.type === 'ready') this.dirty.pub = true;
  }

  /**
   * Phase gewechselt: Vorlauf, Snapshots, Ergebnisse beobachten.
   * @param {any[]} events
   */
  onPhase(events) {
    this.dirty.pub = true;
    for (const s of this.match.sides) this.dirty.sides.add(s.sideId);
    for (const e of events) if (e.type === 'resultMissing') this.log(`Ergebnis fehlt: Seite ${e.sideId}, ${e.phase}`);
    // auch wenn die Sperre beim Aufholen übersprungen wurde
    if (['lock', 'pvp'].includes(this.match.phase) && this.snapAnte !== this.match.ante && this.match.snapshots) {
      this.snapAnte = this.match.ante;
      for (const s of this.match.sides) {
        this.db.set(PATHS.snapshot(this.code, this.match.ante, s.sideId),
          { state: JSON.stringify(this.match.snapshots[String(s.sideId)]) }).catch((err) => this.log(String(err)));
      }
    }
    this.enterBattlePhase();
  }

  /**
   * Kampfphase: Uhr um den Vorlauf anhalten (nur beim Betreten, nicht nach
   * resume) und die Ergebnisse beider Seiten beobachten.
   * @param {boolean} [fresh]
   */
  enterBattlePhase(fresh = true) {
    for (const s of this.watching.values()) s();
    this.watching.clear();
    const m = this.match;
    const kind = battleKind(m.phase);
    if (!kind || !BATTLE_PHASES.includes(m.phase)) return;
    if (fresh && this.match.tick > 0) {
      this.startAt += battleLeadMs();
      this.dirty.pub = true;
    }
    this.collecting.clear();
    for (const side of m.sides) {
      const key = battleKey(m.ante, kind, side.sideId);
      if (m.pendingResults[String(side.sideId)]) continue;
      this.watching.set(key, this.db.onValue(PATHS.results(this.code, key), (all) => {
        if (!all || this.checked.has(key)) return;
        const c = this.collecting.get(key)
          ?? { sideId: side.sideId, kind, reports: {}, until: this.db.serverNow() + CONFIG.net.resultWaitSeconds * 1000 };
        c.reports = { ...all };
        this.collecting.set(key, c);
        this.checkCollected();
      }));
    }
  }

  /** Spieler einer Seite, deren Ergebnis erwartet wird (nicht getrennt). @param {number} sideId */
  expectedUids(sideId) {
    return Object.keys(this.seats).filter((uid) => this.seats[uid].side === sideId && this.players[uid]?.connected !== false);
  }

  /** Alle Partner gemeldet oder Wartezeit um → nachrechnen. */
  checkCollected() {
    const now = this.db.serverNow();
    for (const [key, c] of this.collecting) {
      const all = this.expectedUids(c.sideId).every((uid) => c.reports[uid]);
      if (!all && now < c.until) continue;
      this.collecting.delete(key);
      this.checked.add(key);
      this.verify(key, c.sideId, c.kind, c.reports);
    }
  }

  /**
   * Gemeldete Ergebnisse nachrechnen und ins Match übernehmen. Es gilt immer
   * das Host-Ergebnis; Abweichungen landen im Desync-Bericht.
   * @param {string} key @param {number} sideId @param {'lager' | 'festung' | 'pvp'} kind
   * @param {Record<string, any>} reports uid → gemeldetes Ergebnis
   */
  async verify(key, sideId, kind, reports) {
    const m = this.match;
    const [raw, late] = await Promise.all([
      this.db.get(PATHS.inputs(this.code, key)).catch(() => null), this.db.get(PATHS.late(this.code, key)).catch(() => null),
    ]);
    const inputs = decodeInputs(raw, late);
    if (late) this.log(`${key}: ${Object.keys(late).length} Befehl(e) kamen beim Partner zu spät und zählen nicht`);
    for (const [uid, rep] of Object.entries(reports)) {
      const pid = this.seats[uid]?.playerId;
      const n = inputs.filter((i) => i.playerId === pid).length;
      if (Number.isInteger(rep.inputCount) && n !== rep.inputCount) this.log(`${key}: von Spieler ${pid} ${n} statt ${rep.inputCount} Eingaben angekommen`);
    }
    const snaps = m.snapshots;
    const params = kind === 'pvp'
      ? pvpParams(m, snaps[String(sideId)], snaps[String(1 - sideId)], sideId)
      : raidParams(m, m.sides[sideId], sideId, kind);
    const battle = createBattle(params);
    loadInputs(battle, inputs);
    /** @type {number[]} */
    const hashes = [];
    this.jobs.add({
      id: key, battle,
      onStep: (b) => recordHash(b, hashes),
      onDone: (b) => {
        const desync = this.desyncReport(key, reports, b.result.checksum, hashes);
        this.db.set(PATHS.verdict(this.code, key), {
          ok: Object.keys(desync).length === 0, stars: b.result.stars, percent: b.result.percent, ticks: b.result.ticksUsed,
          checksum: b.result.checksum, desync,
        }).catch(() => {});
        this.submit(sideId, kind, b.result);
      },
    });
  }

  /**
   * Prüfsummen vergleichen und Abweichungen festhalten.
   * @param {string} key @param {Record<string, any>} reports @param {number} checksum Host
   * @param {number[]} hashes Host
   * @returns {Record<string, number>} uid → Tick, ab dem abgewichen (-1 = unbekannt)
   */
  desyncReport(key, reports, checksum, hashes) {
    /** @type {Record<string, number>} */
    const out = {};
    const sums = Object.values(reports).map((r) => r.checksum);
    if (sums.length > 1 && sums.some((x) => x !== sums[0])) this.log(`${key}: Partner melden verschiedene Prüfsummen (${sums.join(' / ')})`);
    for (const [uid, rep] of Object.entries(reports)) {
      if (rep.checksum === checksum) continue;
      const d = firstDesync(decodeHashes(rep), hashes);
      out[uid] = d ? d.from : -1;
      this.log(`Desync ${key}: Spieler ${this.seats[uid]?.playerId ?? uid} Prüfsumme ${rep.checksum} ≠ Host ${checksum}`
        + (d ? `, auseinander zwischen Tick ${d.from} und ${d.to}` : ', Tick nicht ermittelbar') + ' – es gilt das Host-Ergebnis');
    }
    return out;
  }

  /** @param {number} sideId @param {string} kind @param {any} result */
  submit(sideId, kind, result) {
    if (battleKind(this.match.phase) !== kind) return; // zu spät, Phase vorbei
    const before = `${this.match.ante}:${this.match.phase}`;
    const r = kind === 'pvp' ? submitPvpResult(this.match, sideId, result) : submitRaidResult(this.match, sideId, result);
    if (!r.ok) { this.log(`Ergebnis Seite ${sideId}: ${r.reason}`); return; }
    const a = advance(r.match, r.match.tick);
    this.match = a.ok ? a.match : r.match;
    this.dirty.pub = true;
    this.dirty.sides.add(sideId);
    if (`${this.match.ante}:${this.match.phase}` !== before) this.onPhase([...r.events, ...(a.ok ? a.events : [])]);
    this.flush(true);
  }

  /** Geänderte Teile schreiben (höchstens alle flushMs). @param {boolean} [now] */
  flush(now = false) {
    if (!this.dirty.pub && this.dirty.sides.size === 0) return;
    const t = this.db.serverNow();
    if (!now && t - this.lastFlush < CONFIG.net.flushMs) return;
    this.lastFlush = t;
    /** @type {Record<string, any>} */
    const out = {};
    if (this.dirty.pub) out.public = encodePublic(this.match, this.startAt);
    for (const s of this.dirty.sides) out[`sides/${s}`] = encodeSide(this.match.sides[s], this.acksOf(s));
    this.dirty = { pub: false, sides: new Set() };
    this.db.update(PATHS.match(this.code), out).catch((err) => this.log(`Schreiben fehlgeschlagen: ${err}`));
  }
}
