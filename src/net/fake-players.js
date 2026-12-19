/**
 * Fake-Spieler für Tests allein (Prompt 19/21, ?fake=N): Bots mit eigener
 * Verbindung und eigener uid, die dem Raum des Spielers beitreten, sich
 * verbunden halten, auf Wunsch die Verbindung verlieren und (Prompt 20/21)
 * im Match mitspielen. Jeder Bot ist ein «Griff» mit derselben
 * Schnittstelle – ob er in einem eigenen Worker läuft (ui/bot-spawn.js)
 * oder im Hauptprogramm (ui/bot-runner.js), sieht FakePlayers nicht.
 */
import { CONFIG } from '../config.js';

/**
 * @typedef {object} BotHandle
 * @property {string} uid
 * @property {(code: string, name: string) => Promise<{ok: boolean, reason?: string}>} join
 * @property {() => void} toggle     Verbindung trennen bzw. wiederherstellen
 * @property {() => Promise<void>} leave
 */

export class FakePlayers {
  /**
   * @param {number} count
   * @param {(i: number) => Promise<BotHandle>} spawn neuer Bot
   * @param {number} [joinMs] Pause vor jedem Beitritt
   */
  constructor(count, spawn, joinMs = CONFIG.net.fakeJoinMs) {
    this.count = count;
    this.joinMs = joinMs;
    this.spawn = spawn;
    /** @type {Array<{handle: BotHandle, uid: string, name: string, online: boolean}>} */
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
      const handle = await this.spawn(i);
      const name = `Bot ${i + 1}`;
      const r = await handle.join(code, name);
      if (!r.ok || this.code !== code) { await handle.leave().catch(() => {}); continue; }
      this.bots.push({ handle, uid: handle.uid, name, online: true });
    }
  }

  /** Bot mit dieser uid? @param {string} uid */
  has(uid) {
    return this.bots.some((b) => b.uid === uid);
  }

  /** Verbindung eines Bots trennen bzw. wiederherstellen (grauer/grüner Punkt). @param {string} uid */
  toggle(uid) {
    const b = this.bots.find((x) => x.uid === uid);
    if (!b) return;
    b.online = !b.online;
    b.handle.toggle();
  }

  /** Alle Bots verlassen den Raum. */
  async leave() {
    this.code = '';
    const bots = this.bots;
    this.bots = [];
    for (const b of bots) await b.handle.leave().catch(() => {});
  }
}
