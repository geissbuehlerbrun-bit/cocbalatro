/**
 * Fake-Gegner fürs Testen allein (Prompt 20, ?fake=1): spielt eine Seite
 * über echte Netz-Daten – genau wie ein Mensch, nur ohne Szenen. Er hat
 * einen eigenen NetMatchClient (eigene uid, sieht nur die eigene Seite),
 * baut mit builder.js + layout.js (aiBuild), drückt «Bereit» und greift mit
 * attacker.js an (aiBattle). Seine Kämpfe rechnet er in Stücken
 * (BattleJobs) und meldet Ergebnis + Eingaben wie jeder Client.
 */
import { CONFIG } from '../config.js';
import { BUILD_PHASES, readyAllowed } from '../core/match-phases.js';
import { battleKind, pvpParams, raidParams } from '../net/match-sync.js';
import { BattleJobs } from './battle-jobs.js';
import { aiBattle, aiBuild, aiRng, chooseStrategy, fixedStrategy, readyDelayTicks } from './match-ai.js';

export class NetBot {
  /**
   * @param {import('../net/net-client.js').NetMatchClient} client
   * @param {{difficulty?: 'leicht' | 'mittel' | 'schwer'}} [o]
   */
  constructor(client, o = {}) {
    this.client = client;
    this.difficulty = o.difficulty ?? /** @type {'mittel'} */ (CONFIG.net.botDifficulty);
    this.jobs = new BattleJobs();
    this.phaseKey = '';
    /** @type {number | null} Match-Tick, ab dem «Bereit» gedrückt wird */
    this.readyAt = null;
    this.wantPvp = false;
    this.loading = false;
    /** @type {string[]} Protokoll (Tests) */
    this.log = [];
    client.onReject = (reason) => this.log.push(`abgelehnt: ${reason}`);
  }

  /** Ein Logik-Tick. */
  tick() {
    const c = this.client;
    const m = c.match;
    if (!m || m.phase === 'finished') return;
    this.jobs.work();
    const key = `${m.ante}:${m.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.enter(m);
    }
    if (this.wantPvp && !this.loading) this.startPvp(m);
    if (this.readyAt !== null && BUILD_PHASES.includes(m.phase) && m.tick >= this.readyAt) {
      this.readyAt = null;
      if (readyAllowed(m, m.sides[c.side]).ok) c.setReady(true);
    }
  }

  /** @param {any} m */
  enter(m) {
    const c = this.client;
    this.readyAt = null;
    this.wantPvp = false;
    if (BUILD_PHASES.includes(m.phase)) {
      const strategy = chooseStrategy(this.difficulty, {
        seed: m.seed, ante: m.ante, phase: m.phase, fixed: fixedStrategy(m.seed), lastPlayerVillage: null,
      });
      aiBuild(m, c.side, strategy, (_m, a) => {
        const r = c.apply(a);
        return r.ok ? { ok: true, match: c.match } : { ok: false, reason: r.reason };
      });
      this.readyAt = c.match.tick + readyDelayTicks(m.seed + c.side, m.ante, m.phase);
      this.log.push(`baut ${m.phase} (Ante ${m.ante}, ${strategy})`);
      return;
    }
    const kind = battleKind(m.phase);
    if (kind === 'pvp') { this.wantPvp = true; return; }
    if (!kind) return;
    const params = raidParams(m, m.sides[c.side], c.side, kind);
    this.fight(c.myBattleKey(kind), params, m.sides[c.side].army, `raid-${m.ante}-${kind}`, m.seed);
  }

  /** PvP: beide Snapshots laden (ab der Sperre lesbar), dann angreifen. @param {any} m */
  async startPvp(m) {
    const c = this.client;
    this.loading = true;
    try {
      const [own, opp] = await Promise.all([c.snapshot(m.ante, c.side), c.snapshot(m.ante, 1 - c.side)]);
      if (!own || !opp || !this.wantPvp) return;
      this.wantPvp = false;
      this.fight(c.myBattleKey('pvp'), pvpParams(m, own, opp, c.side), own.army, `pvp-${m.ante}`, m.seed);
    } catch {
      // noch nicht lesbar: nächster Tick
    } finally {
      this.loading = false;
    }
  }

  /**
   * @param {string} key @param {import('../core/battle.js').BattleParams} params
   * @param {any} army @param {string} label @param {number} seed
   */
  fight(key, params, army, label, seed) {
    const attack = CONFIG.singlePlayer.difficulties[this.difficulty].attack;
    const battle = aiBattle(params, army, attack, aiRng(seed + this.client.side, label));
    this.jobs.add({
      id: key, battle,
      onDone: (b) => {
        this.log.push(`${key}: ${b.result.stars} Sterne, ${b.result.percent} %`);
        this.client.report(key, b).catch((err) => this.log.push(`Melden fehlgeschlagen: ${err}`));
      },
    });
  }
}
