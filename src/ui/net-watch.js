/**
 * Wache auf jedem Gerät im Netz-Match (Prompt 22): wer ist getrennt (Banner
 * mit Countdown), ist man selbst offline, und braucht es einen neuen Host
 * (host-watch.js)? Übernimmt dieses Gerät, legt es einen NetMatchHost an
 * und setzt das Match aus hostState/ fort. Läuft im Logik-Tick des
 * Netz-Controllers bzw. des Fake-Bots.
 */
import { CONFIG } from '../config.js';
import { NetMatchHost } from '../net/net-match.js';
import { HostWatch } from '../net/host-watch.js';
import { AwayWatch } from '../net/presence.js';
import { NETLOG } from '../net/net-log.js';
import { playerIdFor } from '../net/match-sync.js';

export class NetWatch {
  /**
   * @param {{client: import('../net/net-client.js').NetMatchClient, toast?: (msg: string) => void,
   *   getHost: () => NetMatchHost | null, setHost: (h: NetMatchHost | null) => void,
   *   hostLog?: (msg: string) => void}} o
   */
  constructor(o) {
    this.client = o.client;
    this.toast = o.toast ?? (() => {});
    this.getHost = o.getHost;
    this.setHost = o.setHost;
    this.hostLog = o.hostLog;
    const c = this.client;
    this.away = new AwayWatch(c.uid, (msg, _uid, gone) => {
      NETLOG.add('verbindung', msg);
      if (!gone) this.toast(msg);
    });
    this.hosts = new HostWatch(c.db, c.code, () => c.players, (old) => this.takeOver(old));
    /** @type {string[]} Banner-Zeilen */
    this.lines = [];
    this.online = true;
    /** @type {Set<number>} schon gemeldete Abwesende */
    this.absentSeen = new Set();
    this.resuming = false;
    /** Schonfrist: erst melden, wenn alle Zeit für einen Herzschlag hatten */
    this.quietUntil = c.now() + (CONFIG.net.goneAfterSeconds + 1) * 1000;
    this.stopConn = c.db.onConnected((on) => {
      if (on === this.online) return;
      this.online = on;
      if (on) this.quietUntil = c.now() + (CONFIG.net.goneAfterSeconds + 1) * 1000;
      NETLOG.add('verbindung', on ? 'Verbindung wieder da' : 'Verbindung verloren');
    });
  }

  /** Ein Logik-Tick. */
  tick() {
    const c = this.client;
    const absent = /** @type {number[]} */ (/** @type {any} */ (c.match)?.absent ?? []);
    const pidOf = (/** @type {string} */ uid) => {
      const p = c.players[uid];
      return p && (p.side === 0 || p.side === 1) ? playerIdFor(p.side, p.slot ?? 0) : -1;
    };
    // ohne eigene Verbindung sind die Daten der anderen veraltet: dann niemanden melden
    this.lines = this.online && c.now() >= this.quietUntil ? this.away.update(c.players, c.now(), (uid) => absent.includes(pidOf(uid))) : [];
    for (const [uid, p] of Object.entries(c.players)) {
      const pid = pidOf(uid);
      if (uid === c.uid || !absent.includes(pid) || this.absentSeen.has(pid)) continue;
      this.absentSeen.add(pid);
      const name = String(p.name ?? 'Spieler');
      this.toast(p.side === c.side ? `${name} ist weg – du spielst allein weiter` : `${name} ist weg`);
    }
    const host = this.getHost();
    if (host?.stopped) this.setHost(null);
    this.hosts.tick(Boolean(this.getHost()) || this.resuming);
    if (!this.getHost() && !this.resuming && this.hosts.orphaned()) this.takeOver('');
  }

  /** Dieses Gerät ist jetzt Host: Zustand laden und weitermachen. @param {string} old */
  async takeOver(old) {
    if (this.resuming) return;
    this.resuming = true;
    const c = this.client;
    try {
      const h = new NetMatchHost(c.db, c.code, this.hostLog ? { log: this.hostLog } : {});
      await h.resume();
      this.setHost(h);
      NETLOG.add('host', old ? `Host übernommen (vorher ${old})` : 'Host wieder aufgenommen');
      this.toast('Du bist jetzt Host.');
    } catch (err) {
      NETLOG.add('fehler', `Host übernehmen fehlgeschlagen: ${err}`);
    } finally {
      this.resuming = false;
    }
  }

  /** Zeilen fürs Banner (inkl. eigener Verbindung). */
  banner() {
    return this.online ? this.lines : ['Keine Verbindung – versuche neu …', ...this.lines];
  }

  stop() {
    this.hosts.stop();
    this.stopConn();
  }
}
