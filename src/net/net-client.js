/**
 * Client-Seite des Netz-Matches (Prompt 20). Jedes Gerät hat einen Client,
 * auch der Host. Der Client
 *   - liest match/public und NUR die eigene Seite match/sides/{seite}
 *   - baut daraus ein Match aus seiner Sicht (Gegenseite ohne Dorf)
 *   - sendet Bau-Aktionen und «Bereit» nach actions/ und zeigt sie sofort
 *     an («optimistisch»): angezeigt wird der letzte Host-Stand plus alle
 *     eigenen Aktionen, die der Host noch nicht bestätigt hat (acks).
 *     Lehnt der Host ab, verschwindet die Aktion und onReject meldet den Grund.
 *   - lädt Snapshots und Kampfdaten, meldet eigene Kampfergebnisse
 * Uhr: verbleibende Zeit = phaseEndsAt − Server-Zeit (Date.now() + Offset).
 */
import { applyAction, setReady } from '../core/match.js';
import { PATHS } from './db.js';
import {
  battleKey, decodeInputs, decodeState, encodeInput, encodeResult, playerIdFor, tickAt, viewMatch,
} from './match-sync.js';

export class NetMatchClient {
  /**
   * @param {import('./db.js').NetDb} db
   * @param {string} code
   * @param {{side: number, slot: number}} seat
   */
  constructor(db, code, seat) {
    this.db = db;
    this.code = code;
    this.uid = db.uid;
    this.side = seat.side;
    this.playerId = playerIdFor(seat.side, seat.slot);
    /** @type {any} öffentlicher Datensatz (phase, ante, phaseEndsAt, startAt) */
    this.pubRec = null;
    /** @type {any} entschlüsselter öffentlicher Zustand */
    this.pub = null;
    /** @type {any} eigene Seite vom Host */
    this.own = null;
    this.ackKey = '';
    /** @type {Array<{key: string, action: any}>} gesendet, noch nicht bestätigt */
    this.pending = [];
    /** @type {any} zwischengespeicherte Sicht */
    this.cached = null;
    /** @type {(reason: string) => void} */
    this.onReject = () => {};
    /** @type {Array<() => void>} */
    this.stops = [];
    /** @type {Set<string>} schon gemeldete Ablehnungen */
    this.rejected = new Set();
  }

  /** Listener anmelden. */
  listen() {
    this.stops.push(this.db.onValue(PATHS.matchPublic(this.code), (rec) => {
      this.pubRec = rec;
      this.pub = decodeState(rec);
      this.cached = null;
    }));
    this.stops.push(this.db.onValue(PATHS.side(this.code, this.side), (rec) => {
      const own = decodeState(rec);
      if (!own) return;
      this.own = own;
      this.ackKey = rec.acks?.[this.uid] ?? '';
      this.pending = this.pending.filter((p) => p.key > this.ackKey);
      this.cached = null;
    }));
    this.stops.push(this.db.onChildAdded(PATHS.actionsResult(this.code), (key, v) => {
      if (v?.uid !== this.uid || v.ok !== false || this.rejected.has(key)) return;
      this.rejected.add(key);
      this.pending = this.pending.filter((p) => p.key !== key);
      this.cached = null;
      this.onReject(v.reason ?? 'Abgelehnt.');
    }));
    return this;
  }

  stop() {
    for (const s of this.stops) s();
    this.stops = [];
  }

  /** Sind öffentlicher Teil und eigene Seite angekommen? */
  get ready() {
    return Boolean(this.pub && this.own);
  }

  /** Server-Zeit in ms. */
  now() {
    return this.db.serverNow();
  }

  /** Millisekunden bis zum Phasenende (Server-Zeit). */
  msLeft() {
    return Math.max(0, (this.pubRec?.phaseEndsAt ?? 0) - this.now());
  }

  /**
   * Match aus eigener Sicht inkl. unbestätigter eigener Aktionen; tick folgt
   * der Server-Uhr, damit die Bau-Szene die richtige Restzeit zeigt.
   */
  get match() {
    if (!this.ready) return null;
    if (!this.cached) {
      let m = viewMatch(this.pub, this.own, this.side);
      for (const p of this.pending) {
        const r = p.action.type === 'ready'
          ? setReady(m, this.playerId, Boolean(p.action.ready))
          : applyAction(m, this.playerId, { ...p.action, sideId: this.side });
        if (r.ok) m = r.match;
      }
      this.cached = m;
    }
    const m = this.cached;
    const end = m.phaseEndsAtTick ?? 0;
    // Restzeit der Bau-Szene = phaseEndsAt − Server-Zeit
    m.tick = Math.min(end, tickAt(this.pubRec?.startAt ?? 0, this.now()));
    return m;
  }

  /** Eigene Seite (mit unbestätigten Aktionen). */
  get mySide() {
    return this.match?.sides[this.side] ?? null;
  }

  /**
   * Bau-Aktion: lokal prüfen, sofort anzeigen, an den Host senden.
   * @param {{type: string} & Record<string, any>} action
   * @returns {{ok: boolean, reason?: string}}
   */
  apply(action) {
    const m = this.match;
    if (!m) return { ok: false, reason: 'Noch keine Verbindung.' };
    const { sideId: _s, ...clean } = action;
    const r = clean.type === 'ready'
      ? setReady(m, this.playerId, Boolean(clean.ready))
      : applyAction(m, this.playerId, { ...clean, sideId: this.side });
    if (!r.ok) return { ok: false, reason: r.reason };
    this.send(clean);
    return { ok: true };
  }

  /** @param {boolean} ready */
  setReady(ready) {
    return this.apply({ type: 'ready', ready });
  }

  /**
   * An den Host senden (als JSON-Text: Firebase würde null-Werte und leere
   * Listen in der Aktion löschen).
   * @param {any} action
   */
  send(action) {
    const key = this.db.newKey(PATHS.actions(this.code));
    this.pending.push({ key, action: JSON.parse(JSON.stringify(action)) });
    this.cached = null;
    this.db.set(`${PATHS.actions(this.code)}/${key}`, { uid: this.uid, action: JSON.stringify(action), clientTs: this.db.serverTimestamp() })
      .catch(() => {
        this.pending = this.pending.filter((p) => p.key !== key);
        this.cached = null;
        this.onReject('Keine Verbindung – Aktion nicht gesendet.');
      });
  }

  /**
   * Snapshot einer Seite (ab der Sperre lesbar).
   * @param {number} ante @param {number} side
   */
  async snapshot(ante, side) {
    return decodeState(await this.db.get(PATHS.snapshot(this.code, ante, side)));
  }

  /**
   * Eingaben eines Kampfs hochladen (ab Index from).
   * @param {string} key @param {any[]} inputs @param {number} from
   */
  uploadInputs(key, inputs, from) {
    const base = PATHS.inputs(this.code, key);
    for (let i = from; i < inputs.length; i++) {
      const k = this.db.newKey(base);
      this.db.set(`${base}/${k}`, encodeInput(inputs[i], this.uid)).catch(() => {});
    }
    return inputs.length;
  }

  /**
   * Eigenen Kampf melden: fehlende Eingaben, dann das Ergebnis (Firebase
   * hält die Reihenfolge der Schreibvorgänge eines Geräts ein).
   * @param {string} key @param {{inputs: any[], result: any}} battle @param {number} [uploaded] schon hochgeladen
   */
  async report(key, battle, uploaded = 0) {
    this.uploadInputs(key, battle.inputs, uploaded);
    await this.db.set(PATHS.result(this.code, key), encodeResult(battle.result, battle.inputs.length));
  }

  /** Schlüssel des eigenen Kampfs in der laufenden Phase. @param {string} kind */
  myBattleKey(kind) {
    return battleKey(this.pub?.ante ?? 0, kind, this.side);
  }

  /** Eingaben eines Kampfs (z. B. Angriff des Gegners fürs Replay). @param {string} key */
  async inputs(key) {
    return decodeInputs(await this.db.get(PATHS.inputs(this.code, key)));
  }
}
