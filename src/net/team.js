/**
 * Team im 2vs2 (Prompt 21, SPEC 11): alles, was nur die beiden Partner
 * einer Seite sehen. Die Datenbank-Regeln erlauben Lesen und Schreiben nur
 * der eigenen Seite.
 *   locks/{side}/{buildingId}  {uid, at}  Gebäude wird gerade verschoben.
 *        Per Transaktion gesetzt (schlägt fehl, wenn der Partner es hält),
 *        beim Loslassen gelöscht, nach lockSeconds ungültig, bei
 *        Verbindungsabbruch per onDisconnect entfernt.
 *   cursors/{side}/{uid}       {x, y, at} wo der Partner tippt (≤ 5/s)
 *   chat/{side}/{id}           {uid, msg, at} Schnell-Chat (Index in quickChat)
 *   pings/{kampf}/{id}         {uid, kind, cellX, cellY, at} im Kampf
 * Zeiten sind Server-Zeit (serverNow), damit beide Geräte gleich rechnen.
 */
import { CONFIG } from '../config.js';
import { PATHS } from './db.js';

const NET = CONFIG.net;
/** Chat-Nachrichten, die älter sind, werden beim Betreten nicht mehr gezeigt */
const CHAT_FRESH_MS = 10000;

export class TeamLink {
  /**
   * @param {import('./db.js').NetDb} db
   * @param {string} code
   * @param {number} side
   */
  constructor(db, code, side) {
    this.db = db;
    this.code = code;
    this.side = side;
    this.uid = db.uid;
    /** @type {Record<string, {uid: string, at: number}>} */
    this.locks = {};
    /** @type {Record<string, {x: number, y: number, at: number}>} */
    this.cursors = {};
    /** @type {Array<{uid: string, msg: number, at: number}>} */
    this.chat = [];
    /** @type {Map<number, {at: number, stop: () => void}>} eigene Sperren */
    this.mine = new Map();
    this.lastCursor = 0;
    /** @type {Array<() => void>} */
    this.stops = [];
  }

  listen() {
    this.stops.push(this.db.onValue(PATHS.locks(this.code, this.side), (v) => { this.locks = v ?? {}; }));
    this.stops.push(this.db.onValue(PATHS.cursors(this.code, this.side), (v) => { this.cursors = v ?? {}; }));
    this.stops.push(this.db.onChildAdded(PATHS.chat(this.code, this.side), (_k, v) => {
      if (v && Number.isInteger(v.msg) && v.at > this.db.serverNow() - CHAT_FRESH_MS) this.chat.push(v);
    }));
    return this;
  }

  stop() {
    this.releaseAll();
    for (const s of this.stops) s();
    this.stops = [];
  }

  // --- Sperren ---

  /** Hält der Partner dieses Gebäude gerade? @param {number} id */
  lockedByOther(id) {
    const l = this.locks[String(id)];
    return Boolean(l && l.uid !== this.uid && this.db.serverNow() - l.at < NET.lockSeconds * 1000);
  }

  /** Alle vom Partner gehaltenen Gebäude-IDs. */
  partnerLocks() {
    return Object.keys(this.locks).map(Number).filter((id) => this.lockedByOther(id));
  }

  /**
   * Gebäude sperren (alle oder keines). Schlägt fehl, wenn der Partner eines
   * davon hält.
   * @param {number[]} ids
   * @returns {Promise<boolean>}
   */
  async lock(ids) {
    /** @type {number[]} */
    const got = [];
    for (const id of ids) {
      const path = PATHS.lock(this.code, this.side, id);
      const at = this.db.serverNow();
      const r = await this.db.transaction(path, (cur) => {
        if (cur && cur.uid !== this.uid && at - cur.at < NET.lockSeconds * 1000) return undefined;
        return { uid: this.uid, at };
      }).catch(() => ({ committed: false, value: null }));
      if (!r.committed) {
        this.release(got);
        return false;
      }
      const od = this.db.onDisconnect(path);
      od.remove().catch(() => {});
      this.mine.set(id, { at, stop: () => { od.cancel().catch(() => {}); } });
      this.locks[String(id)] = { uid: this.uid, at };
      got.push(id);
    }
    return true;
  }

  /** Eigene Sperren lösen. @param {number[]} ids */
  release(ids) {
    for (const id of ids) {
      const own = this.mine.get(id);
      if (!own) continue;
      this.mine.delete(id);
      own.stop();
      if (this.locks[String(id)]?.uid === this.uid) delete this.locks[String(id)];
      this.db.remove(PATHS.lock(this.code, this.side, id)).catch(() => {});
    }
  }

  releaseAll() {
    this.release([...this.mine.keys()]);
  }

  /** Eigene Sperren nach lockSeconds automatisch lösen (pro Tick). */
  expire() {
    const now = this.db.serverNow();
    this.release([...this.mine.entries()].filter(([, v]) => now - v.at >= NET.lockSeconds * 1000).map(([id]) => id));
  }

  // --- Partner-Cursor ---

  /**
   * Eigene Fingerposition (Dorf-Feld) melden, höchstens cursorPerSecond mal.
   * @param {number} x @param {number} y
   */
  cursor(x, y) {
    const now = this.db.serverNow();
    if (now - this.lastCursor < 1000 / NET.cursorPerSecond) return;
    this.lastCursor = now;
    this.db.set(`${PATHS.cursors(this.code, this.side)}/${this.uid}`, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, at: now })
      .catch(() => {});
  }

  /** Cursor der Partner (nur frische). @returns {Array<{uid: string, x: number, y: number, age: number}>} */
  partnerCursors() {
    const now = this.db.serverNow();
    return Object.entries(this.cursors)
      .filter(([uid, c]) => uid !== this.uid && c && now - c.at < NET.cursorShowSeconds * 1000)
      .map(([uid, c]) => ({ uid, x: c.x, y: c.y, age: now - c.at }));
  }

  // --- Schnell-Chat ---

  /** @param {number} msg Index in CONFIG.net.quickChat */
  say(msg) {
    const base = PATHS.chat(this.code, this.side);
    this.db.set(`${base}/${this.db.newKey(base)}`, { uid: this.uid, msg, at: this.db.serverNow() }).catch(() => {});
  }

  /** Neueste Blase pro Spieler (falls noch sichtbar). @param {string} uid */
  bubble(uid) {
    const now = this.db.serverNow();
    for (let i = this.chat.length - 1; i >= 0; i--) {
      const c = this.chat[i];
      if (c.uid !== uid) continue;
      return now - c.at < NET.chatBubbleSeconds * 1000 ? NET.quickChat[c.msg] ?? null : null;
    }
    return null;
  }
}

/** Pings im gemeinsamen Kampf («Hier angreifen», «Vorsicht»). */
export class PingLink {
  /**
   * @param {import('./db.js').NetDb} db @param {string} code @param {string} battleKey
   */
  constructor(db, code, battleKey) {
    this.db = db;
    this.path = PATHS.pings(code, battleKey);
    /** @type {Array<{uid: string, kind: number, cellX: number, cellY: number, at: number}>} */
    this.list = [];
    this.stopFn = () => {};
  }

  listen() {
    this.stopFn = this.db.onChildAdded(this.path, (_k, v) => {
      if (v && Number.isInteger(v.kind) && v.at > this.db.serverNow() - NET.pingSeconds * 1000) this.list.push(v);
    });
    return this;
  }

  stop() {
    this.stopFn();
  }

  /** @param {number} kind Index in pingKinds @param {number} cellX @param {number} cellY */
  ping(kind, cellX, cellY) {
    const at = this.db.serverNow();
    this.db.set(`${this.path}/${this.db.newKey(this.path)}`, { uid: this.db.uid, kind, cellX, cellY, at }).catch(() => {});
  }

  /** Sichtbare Pings mit Alter 0..1. */
  active() {
    const now = this.db.serverNow();
    const ms = NET.pingSeconds * 1000;
    this.list = this.list.filter((p) => now - p.at < ms);
    return this.list.map((p) => ({ ...p, age: Math.max(0, (now - p.at) / ms) }));
  }
}
