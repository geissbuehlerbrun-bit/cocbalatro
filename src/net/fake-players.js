/**
 * Fake-Spieler für Tests allein (Prompt 19, ?fake=N): Bots mit eigener
 * Verbindung und eigener uid, die dem Raum des Spielers beitreten, sich
 * verbunden halten und auf Wunsch die Verbindung verlieren. Sie benutzen
 * dieselben Funktionen wie echte Spieler (room.js).
 */
import { CONFIG } from '../config.js';
import { joinRoom, keepPresence, leaveRoom } from './room.js';

export class FakePlayers {
  /**
   * @param {number} count
   * @param {(i: number) => Promise<import('./db.js').NetDb>} connect
   * @param {number} [joinMs] Pause vor jedem Beitritt
   */
  constructor(count, connect, joinMs = CONFIG.net.fakeJoinMs) {
    this.count = count;
    this.joinMs = joinMs;
    this.connect = connect;
    /** @type {Array<{db: import('./db.js').NetDb, name: string, stop: () => void, online: boolean}>} */
    this.bots = [];
    this.code = '';
  }

  /** Alle Bots treten dem Raum bei (nacheinander, wie echte Spieler). @param {string} code */
  async follow(code) {
    if (this.code === code) return;
    await this.leave();
    this.code = code;
    for (let i = 0; i < this.count; i++) {
      await new Promise((r) => setTimeout(r, this.joinMs));
      if (this.code !== code) return;
      const db = await this.connect(i);
      const name = `Bot ${i + 1}`;
      const r = await joinRoom(db, code, name);
      if (!r.ok) continue;
      this.bots.push({ db, name, stop: keepPresence(db, code), online: true });
    }
  }

  /** Bot mit dieser uid? @param {string} uid */
  has(uid) {
    return this.bots.some((b) => b.db.uid === uid);
  }

  /** Verbindung eines Bots trennen bzw. wiederherstellen (grauer/grüner Punkt). @param {string} uid */
  toggle(uid) {
    const b = this.bots.find((x) => x.db.uid === uid);
    if (!b) return;
    b.online = !b.online;
    if (b.online) b.db.goOnline();
    else b.db.goOffline();
  }

  /** Alle Bots verlassen den Raum. */
  async leave() {
    const code = this.code;
    this.code = '';
    for (const b of this.bots) {
      b.stop();
      if (!b.online) b.db.goOnline();
      await leaveRoom(b.db, code).catch(() => {});
    }
    this.bots = [];
  }
}
