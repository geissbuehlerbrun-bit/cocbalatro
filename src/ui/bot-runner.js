/**
 * Ein Fake-Spieler von Anfang bis Ende (Prompt 21, ?fake=N): tritt dem
 * Raum bei, hält die Verbindung (Anwesenheit), markiert sich als Bot und
 * spielt, sobald das Match läuft, mit einem NetBot – 10 Ticks pro Sekunde.
 * Läuft in einem eigenen Worker (bot-worker.js) oder, wo das nicht geht,
 * im Hauptprogramm. Schnittstelle wie FakePlayers sie braucht:
 * uid, join, toggle, leave.
 * Prompt 22: Ein Bot kann auch Host werden (NetWatch übernimmt, wenn der
 * Host verschwindet) und tickt den Host dann selbst.
 */
import { CONFIG } from '../config.js';
import { PATHS } from '../net/db.js';
import { joinRoom, keepPresence, leaveRoom } from '../net/room.js';
import { NetMatchClient } from '../net/net-client.js';
import { NetBot } from './net-bot.js';
import { NetWatch } from './net-watch.js';

const TICK_MS = 1000 / CONFIG.battle.ticksPerSecond;

export class BotRunner {
  /**
   * @param {import('../net/db.js').NetDb} db eigene Verbindung (eigene uid)
   * @param {(msg: string) => void} [log]
   */
  constructor(db, log = () => {}) {
    this.db = db;
    this.uid = db.uid;
    this.log = log;
    this.code = '';
    this.online = true;
    /** @type {NetBot | null} */
    this.bot = null;
    /** @type {import('../net/net-match.js').NetMatchHost | null} übernommener Host */
    this.host = null;
    /** @type {NetWatch | null} */
    this.watch = null;
    /** @type {ReturnType<typeof setInterval> | null} */
    this.timer = null;
    /** @type {Array<() => void>} */
    this.stops = [];
    this.starting = false;
  }

  /**
   * Beitreten (wie ein Mensch), dann auf den Start warten.
   * @param {string} code @param {string} name
   */
  async join(code, name) {
    const r = await joinRoom(this.db, code, name);
    if (!r.ok) return r;
    this.code = code;
    await this.db.update(PATHS.player(code, this.uid), { bot: true }).catch(() => {});
    this.stops.push(keepPresence(this.db, code));
    this.stops.push(this.db.onValue(PATHS.meta(code), (meta) => {
      if (meta?.state === 'playing') this.play().catch((err) => this.log(`Start fehlgeschlagen: ${err}`));
    }));
    return r;
  }

  /** Match läuft: Client + Bot anlegen und ticken. */
  async play() {
    if (this.bot || this.starting) return;
    this.starting = true;
    const players = await this.db.get(PATHS.players(this.code));
    const seat = players?.[this.uid];
    if (!seat || (seat.side !== 0 && seat.side !== 1)) { this.starting = false; return; }
    const client = new NetMatchClient(this.db, this.code, seat).listen();
    client.players = players;
    this.bot = new NetBot(client);
    this.watch = new NetWatch({
      client, getHost: () => this.host, setHost: (h) => { this.host = h; }, hostLog: (m) => this.log(`Host: ${m}`),
    });
    let logged = 0;
    this.timer = setInterval(() => {
      const bot = /** @type {NetBot} */ (this.bot);
      try {
        this.watch?.tick();
        this.host?.tick();
        bot.tick();
      } catch (err) {
        this.log(`Fehler: ${err}`);
      }
      while (logged < bot.log.length) this.log(bot.log[logged++]);
    }, TICK_MS);
  }

  /** Verbindung trennen bzw. wiederherstellen (Lobby: Tipp auf den Bot). */
  toggle() {
    this.online = !this.online;
    if (this.online) this.db.goOnline();
    else this.db.goOffline();
  }

  /** Aufhören und den Raum verlassen. */
  async leave() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.bot?.stop();
    this.bot = null;
    this.watch?.stop();
    this.watch = null;
    this.host?.stop();
    this.host = null;
    for (const s of this.stops) s();
    this.stops = [];
    if (!this.online) this.toggle();
    if (this.code) await leaveRoom(this.db, this.code).catch(() => {});
  }
}
