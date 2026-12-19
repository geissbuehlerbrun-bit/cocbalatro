/**
 * Host-Wechsel (Prompt 22, SPEC 12): Jedes Gerät beobachtet
 * meta/hostHeartbeat. Fehlt der Herzschlag länger als hostTimeoutSeconds
 * (oder ist der Host als getrennt gemeldet), übernimmt der verbundene
 * Spieler mit der kleinsten uid – per Transaktion auf meta, damit es nur
 * einer wird. Der neue Host liest den vollen Zustand aus hostState/ (bzw.
 * match/) und macht dort weiter (NetMatchHost.resume).
 */
import { CONFIG } from '../config.js';
import { PATHS } from './db.js';
import { isAway } from './presence.js';

const NET = CONFIG.net;

/**
 * Ist der Host weg?
 * @param {any} meta @param {Record<string, any>} players @param {number} now
 */
export function hostStale(meta, players, now) {
  if (!meta || meta.state !== 'playing') return false;
  const beat = typeof meta.hostHeartbeat === 'number' ? meta.hostHeartbeat : 0;
  return now - beat > NET.hostTimeoutSeconds * 1000 || players[meta.hostId]?.connected === false;
}

/**
 * Wer soll übernehmen? Verbundene Spieler mit Platz, kleinste uid zuerst
 * (ohne den alten Host).
 * @param {any} meta @param {Record<string, any>} players @param {number} now
 * @returns {string | null}
 */
export function successor(meta, players, now) {
  const list = Object.entries(players)
    .filter(([uid, p]) => uid !== meta?.hostId && (p.side === 0 || p.side === 1) && !isAway(p, now))
    .map(([uid]) => uid).sort();
  return list[0] ?? null;
}

/**
 * Host übernehmen (Transaktion: nur wenn der alte Host noch eingetragen und
 * immer noch still ist).
 * @param {import('./db.js').NetDb} db @param {string} code @param {string} oldHost
 * @param {Record<string, any>} players
 * @returns {Promise<boolean>}
 */
export async function takeOver(db, code, oldHost, players) {
  const r = await db.transaction(PATHS.meta(code), (cur) => {
    // Firebase ruft zuerst mit dem lokalen Stand auf (oft noch null): dann
    // null zurückgeben, der Server meldet den echten Wert und es gibt einen 2. Versuch
    if (cur === null) return null;
    if (!cur || cur.hostId !== oldHost || !hostStale(cur, players, db.serverNow())) return undefined;
    return { ...cur, hostId: db.uid, hostHeartbeat: db.serverNow() };
  });
  return r.committed;
}

export class HostWatch {
  /**
   * @param {import('./db.js').NetDb} db @param {string} code
   * @param {() => Record<string, any>} players aktuelle Spielerliste
   * @param {(oldHost: string) => void} onTakeOver dieses Gerät ist jetzt Host
   */
  constructor(db, code, players, onTakeOver) {
    this.db = db;
    this.code = code;
    this.players = players;
    this.onTakeOver = onTakeOver;
    /** @type {any} */
    this.meta = null;
    this.trying = false;
    this.stop = db.onValue(PATHS.meta(code), (m) => { this.meta = m; });
  }

  /** Aus dem Logik-Tick: ggf. übernehmen. @param {boolean} amHost läuft hier schon ein Host? */
  tick(amHost) {
    const meta = this.meta;
    if (amHost || this.trying || !meta || meta.hostId === this.db.uid) return;
    const players = this.players();
    const now = this.db.serverNow();
    if (!hostStale(meta, players, now) || successor(meta, players, now) !== this.db.uid) return;
    this.trying = true;
    const old = meta.hostId;
    takeOver(this.db, this.code, old, players)
      .then((ok) => { if (ok) this.onTakeOver(old); })
      .catch(() => {})
      .finally(() => { this.trying = false; });
  }

  /** Bin ich laut meta Host, ohne dass hier ein Host läuft (z. B. nach Neuladen)? */
  orphaned() {
    return this.meta?.hostId === this.db.uid && this.meta?.state === 'playing';
  }
}
