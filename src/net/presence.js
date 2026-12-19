/**
 * Anwesenheit im Match (Prompt 22, SPEC 12). Zwei Zeichen für «getrennt»:
 *   - connected === false: der Server hat die Verbindung verloren
 *     (onDisconnect, siehe room.js keepPresence)
 *   - lastSeen älter als goneAfterSeconds: das Handy schreibt seinen
 *     Herzschlag nicht mehr (Funkloch, App im Hintergrund). onDisconnect
 *     merkt das bei Firebase oft erst nach vielen Sekunden.
 * Wer länger als reconnectSeconds weg ist, ist «abwesend»: im 1vs1
 * verliert er, im 2vs2 spielt der Partner allein weiter.
 */
import { CONFIG } from '../config.js';
import { PATHS } from './db.js';

const NET = CONFIG.net;

/**
 * Seit wann ist der Spieler weg? 0 = er ist da.
 * @param {any} p Eintrag aus players/
 * @param {number} now Server-Zeit
 * @returns {number} ms
 */
export function awayMs(p, now) {
  if (!p) return 0;
  const seen = typeof p.lastSeen === 'number' ? p.lastSeen : now;
  const quiet = now - seen;
  if (p.connected === false) return Math.max(1, quiet);
  return quiet > NET.goneAfterSeconds * 1000 ? quiet : 0;
}

/** Gilt als getrennt? @param {any} p @param {number} now */
export function isAway(p, now) {
  return awayMs(p, now) > 0;
}

/** Länger als reconnectSeconds weg? @param {any} p @param {number} now */
export function isAbandoned(p, now) {
  return awayMs(p, now) > NET.reconnectSeconds * 1000;
}

/** Restliche Sekunden bis zur Aufgabe. @param {any} p @param {number} now */
export function secondsLeft(p, now) {
  return Math.max(0, Math.ceil((NET.reconnectSeconds * 1000 - awayMs(p, now)) / 1000));
}

/**
 * Meldung für die anderen Spieler.
 * @param {string} name @param {number} left Sekunden
 */
export function awayText(name, left) {
  return `${name} hat die Verbindung verloren – warte bis ${NET.reconnectSeconds} s (noch ${left} s)`;
}

/**
 * Herzschlag dieses Geräts: schreibt lastSeen (Server-Zeit) alle
 * presenceBeatSeconds. Wird aus dem Logik-Tick aufgerufen.
 */
export class Pulse {
  /** @param {import('./db.js').NetDb} db @param {string} code */
  constructor(db, code) {
    this.db = db;
    this.code = code;
    this.last = -Infinity;
  }

  tick() {
    const now = this.db.serverNow();
    if (now - this.last < NET.presenceBeatSeconds * 1000) return;
    this.last = now;
    try {
      this.db.update(PATHS.player(this.code, this.db.uid), { connected: true, lastSeen: this.db.serverTimestamp() }).catch(() => {});
    } catch {
      // offline
    }
  }
}

/**
 * Beobachtet die Mitspieler und meldet, wer weg ist bzw. zurückkommt.
 * Liefert Zeilen für das Banner.
 */
export class AwayWatch {
  /** @param {string} myUid @param {(msg: string, uid: string, away: boolean) => void} [onChange] */
  constructor(myUid, onChange = () => {}) {
    this.uid = myUid;
    this.onChange = onChange;
    /** @type {Set<string>} */
    this.away = new Set();
  }

  /**
   * @param {Record<string, any>} players @param {number} now
   * @param {(uid: string) => boolean} [ignore] z. B. abwesend (schon aufgegeben)
   * @returns {string[]} Banner-Zeilen
   */
  update(players, now, ignore = () => false) {
    /** @type {string[]} */
    const lines = [];
    for (const [uid, p] of Object.entries(players)) {
      if (uid === this.uid || (p.side !== 0 && p.side !== 1)) continue;
      const gone = isAway(p, now) && !ignore(uid);
      const name = String(p.name ?? 'Spieler');
      if (gone && !this.away.has(uid)) { this.away.add(uid); this.onChange(`${name} hat die Verbindung verloren`, uid, true); }
      if (!gone && this.away.has(uid)) { this.away.delete(uid); this.onChange(`${name} ist wieder da`, uid, false); }
      if (gone) lines.push(awayText(name, secondsLeft(p, now)));
    }
    return lines;
  }
}
