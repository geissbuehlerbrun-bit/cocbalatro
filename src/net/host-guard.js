/**
 * Wache des Hosts (Prompt 22, SPEC 12): alles, was der Host gegen
 * Funklöcher, geschlossene Apps und Host-Wechsel tut. Läuft im Logik-Tick
 * von NetMatchHost mit.
 *   - Herzschlag: meta/hostHeartbeat jede Sekunde (fehlt er 5 s, übernimmt
 *     ein anderer Spieler, siehe host-watch.js)
 *   - Absetzen: merkt, wenn der Host nicht mehr Host ist (Übernahme), und
 *     hört dann auf
 *   - Kampf: wer getrennt ist (presence.js), wird unter
 *     battles/{key}/dropped/{uid} = {tick, key} eingetragen – ab seinem
 *     letzten Eintrag zählen seine Befehle für niemanden mehr
 *   - nach reconnectSeconds: 1vs1 → Seite verliert (forfeit), 2vs2 → Spieler
 *     ist abwesend (markAbsent), sind beide weg → Seite verliert
 *   - Match-Ende: meta.state = 'finished', Raum nach cleanupMinutes löschen
 */
import { CONFIG } from '../config.js';
import { forfeit, markAbsent, sideGone, absentPlayers } from '../core/match.js';
import { PATHS } from './db.js';
import { battleKey, battleKind, lastEntryOf } from './match-sync.js';
import { isAbandoned, isAway } from './presence.js';
import { cleanupLater } from './room.js';

const NET = CONFIG.net;

export class HostGuard {
  /** @param {import('./net-match.js').NetMatchHost} host */
  constructor(host) {
    this.host = host;
    this.lastBeat = -Infinity;
    this.lastCheck = -Infinity;
    /** @type {Set<string>} laufende Trenn-Einträge «key|uid» */
    this.marking = new Set();
    this.finishedWritten = false;
    /** @type {any} */
    this.meta = null;
    this.demoted = false;
    this.online = true;
    /** Schonfrist (Server-Zeit): vor Start/Übernahme bzw. offline war niemand verpflichtet zu schlagen */
    this.quietUntil = -Infinity;
  }

  /** Schonfrist ab jetzt (Herzschläge brauchen bis goneAfterSeconds). */
  quiet() {
    this.quietUntil = this.host.db.serverNow() + (NET.goneAfterSeconds + 1) * 1000;
  }

  /** Meta beobachten (merkt die Übernahme durch einen anderen Host). */
  listen() {
    const h = this.host;
    // ohne eigene Verbindung sind die Daten der anderen veraltet: dann niemanden trennen
    const stopConn = h.db.onConnected((on) => { this.online = on; if (on) this.quiet(); });
    this.quiet();
    const stopMeta = h.db.onValue(PATHS.meta(h.code), (meta) => {
      this.meta = meta;
      if (meta && meta.hostId && meta.hostId !== h.db.uid && !this.demoted) {
        this.demoted = true;
        h.log(`Nicht mehr Host (übernommen von ${meta.hostId})`);
        h.stop();
      }
    });
    return () => { stopConn(); stopMeta(); };
  }

  /** Ein Tick: Herzschlag, Trennungen, Aufgaben, Ende. */
  tick() {
    const h = this.host;
    const now = h.db.serverNow();
    if (now - this.lastBeat >= NET.hostBeatSeconds * 1000) {
      this.lastBeat = now;
      this.write(PATHS.meta(h.code), { hostHeartbeat: h.db.serverTimestamp() });
    }
    if (h.match?.phase === 'finished') { this.finish(); return; }
    if (!this.online || now < this.quietUntil || now - this.lastCheck < NET.dropCheckMs) return;
    this.lastCheck = now;
    this.checkDrops(now);
    this.checkAbsent(now);
  }

  /** @param {string} path @param {Record<string, any>} v */
  write(path, v) {
    try {
      this.host.db.update(path, v).catch(() => {});
    } catch {
      // offline
    }
  }

  /** Kampfphase: getrennte Spieler eintragen. @param {number} now */
  checkDrops(now) {
    const h = this.host;
    const m = h.match;
    const kind = battleKind(m.phase);
    if (!kind) return;
    for (const side of m.sides) {
      if (m.pendingResults[String(side.sideId)]) continue;
      const key = battleKey(m.ante, kind, side.sideId);
      for (const [uid, seat] of Object.entries(h.seats)) {
        if (uid === h.db.uid || seat.side !== side.sideId || h.drops[key]?.[uid] || this.marking.has(`${key}|${uid}`)) continue;
        if (isAway(h.players[uid], now) || absentPlayers(m).includes(seat.playerId)) this.drop(key, uid);
      }
    }
  }

  /**
   * battles/{key}/dropped/{uid} schreiben: letzter Eintrag des Spielers in
   * der Eingabe-Liste (nur einmal, per Transaktion).
   * @param {string} key @param {string} uid
   */
  async drop(key, uid) {
    const h = this.host;
    const id = `${key}|${uid}`;
    this.marking.add(id);
    try {
      const raw = await h.db.get(PATHS.inputs(h.code, key));
      const last = lastEntryOf(raw, uid);
      const r = await h.db.transaction(`${PATHS.dropped(h.code, key)}/${uid}`, (cur) => (cur ? undefined : last));
      const drop = r.value ?? last;
      h.drops[key] = { ...(h.drops[key] ?? {}), [uid]: drop };
      h.log(`${key}: Spieler ${h.seats[uid]?.playerId ?? uid} getrennt ab Tick ${drop.tick} – spätere Befehle zählen nicht`, 'verbindung');
      h.checkCollected();
    } catch (err) {
      this.marking.delete(id); // nächster Versuch
      h.log(`Trennung eintragen fehlgeschlagen: ${err}`, 'fehler');
    }
  }

  /** Länger als reconnectSeconds weg: abwesend bzw. Aufgabe. @param {number} now */
  checkAbsent(now) {
    const h = this.host;
    for (const [uid, seat] of Object.entries(h.seats)) {
      if (h.match.phase === 'finished') return;
      if (uid === h.db.uid || absentPlayers(h.match).includes(seat.playerId) || !isAbandoned(h.players[uid], now)) continue;
      const name = String(h.players[uid]?.name ?? uid);
      const r = markAbsent(h.match, seat.playerId);
      if (!r.ok) continue;
      h.match = r.match;
      h.dirty.pub = true;
      h.log(`${name} ist seit ${NET.reconnectSeconds} s weg`, 'verbindung');
      if (h.match.mode === '1v1' || sideGone(h.match, seat.side)) {
        const f = forfeit(h.match, seat.side);
        if (f.ok) {
          h.match = f.match;
          h.log(`Seite ${seat.side} verliert: niemand mehr da`, 'verbindung');
          h.onPhase(f.events);
        }
      }
      h.flush(true);
    }
  }

  /** Match vorbei: meta.state = 'finished' und Raum später löschen. */
  finish() {
    if (this.finishedWritten) return;
    this.finishedWritten = true;
    const h = this.host;
    const at = h.db.serverNow();
    this.write(PATHS.meta(h.code), { state: 'finished', finishedAt: at });
    cleanupLater(h.db, h.code, at);
    h.log('Match beendet – Raum wird in 10 Minuten gelöscht', 'host');
  }
}
