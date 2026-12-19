/**
 * Fake-Spieler fürs Testen allein (Prompt 20/21, ?fake=N): spielt einen
 * Platz über echte Netz-Daten – genau wie ein Mensch, nur ohne Szenen. Er
 * hat einen eigenen NetMatchClient (eigene uid, sieht nur die eigene Seite).
 *
 * Bauen: builder.js + layout.js (aiBuild), dann «Bereit». Im 2vs2 baut nur
 * der «Chef» des Teams (Platz 0 eines reinen Bot-Teams); ist der Partner ein
 * Mensch, bildet der Bot nur Truppen aus und sagt das im Schnell-Chat.
 * Angreifen: attacker.js (planAttack).
 *   1vs1: Kampf in Stücken gerechnet (BattleJobs), dann gemeldet.
 *   2vs2: Lockstep in Echtzeit mit dem Partner (src/net/lockstep.js), mit
 *         der Hälfte der gemeinsamen Armee; Befehle zum geplanten Tick.
 */
import { CONFIG } from '../config.js';
import { BUILD_PHASES, readyAllowed } from '../core/match-phases.js';
import { canDeployAt, createBattle, step } from '../core/battle.js';
import { planAttack } from '../core/ai/attacker.js';
import { battleKind, pvpParams, raidParams } from '../net/match-sync.js';
import { Lockstep, recordHash } from '../net/lockstep.js';
import { TeamLink } from '../net/team.js';
import { BattleJobs } from './battle-jobs.js';
import { aiBattle, aiBuild, aiRng, chooseStrategy, fixedStrategy, readyDelayTicks } from './match-ai.js';

const CHAT_TROOPS = 1;
const CHAT_READY = 4;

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
    /** @type {{key: string, battle: any, lock: Lockstep, plan: any[], i: number} | null} laufender Lockstep-Kampf */
    this.fight = null;
    /** @type {TeamLink | null} */
    this.team = null;
    /** @type {string[]} Protokoll (Tests) */
    this.log = [];
    client.onReject = (reason) => this.log.push(`abgelehnt: ${reason}`);
  }

  /** Ein Logik-Tick (10 pro Sekunde). */
  tick() {
    const c = this.client;
    c.pulse(); // Herzschlag (Prompt 22)
    const m = c.match;
    if (!m || m.phase === 'finished') { this.stopFight(); return; }
    this.jobs.work();
    const key = `${m.ante}:${m.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.enter(m);
    }
    if (this.wantPvp && !this.loading) this.startPvp(m);
    if (this.fight) this.stepFight();
    const side = m.sides[c.side];
    if (this.readyAt !== null && BUILD_PHASES.includes(m.phase) && m.tick >= this.readyAt && readyAllowed(m, side).ok) {
      this.readyAt = null;
      c.setReady(true);
      if (this.humanPartner()) this.say(CHAT_READY);
    }
  }

  /** Ist ein Mensch im eigenen Team? */
  humanPartner() {
    return this.client.partners().some((p) => !this.client.players[p.uid]?.bot);
  }

  /** Baut dieser Bot das Dorf (oder hilft er nur mit Truppen)? */
  leads() {
    const partners = this.client.partners();
    return partners.length === 0 || (!this.humanPartner() && partners.every((p) => p.slot > this.client.slot));
  }

  /** @param {number} msg Index im Schnell-Chat */
  say(msg) {
    this.team ??= new TeamLink(this.client.db, this.client.code, this.client.side);
    this.team.say(msg);
  }

  /** @param {any} m */
  enter(m) {
    const c = this.client;
    this.readyAt = null;
    this.wantPvp = false;
    this.stopFight();
    if (BUILD_PHASES.includes(m.phase)) {
      const strategy = chooseStrategy(this.difficulty, {
        seed: m.seed, ante: m.ante, phase: m.phase, fixed: fixedStrategy(m.seed), lastPlayerVillage: null,
      });
      const lead = this.leads();
      aiBuild(m, c.side, strategy, (_m, a) => {
        const r = c.apply(a);
        return r.ok ? { ok: true, match: c.match } : { ok: false, reason: r.reason };
      }, { armyOnly: !lead });
      if (!lead && this.humanPartner()) this.say(CHAT_TROOPS);
      this.readyAt = c.match.tick + readyDelayTicks(m.seed + c.side * 2 + c.slot, m.ante, m.phase);
      this.log.push(`${lead ? 'baut' : 'hilft'} ${m.phase} (Ante ${m.ante}, ${strategy})`);
      return;
    }
    const kind = battleKind(m.phase);
    if (kind === 'pvp') { this.wantPvp = true; return; }
    if (!kind) return;
    const params = raidParams(m, m.sides[c.side], c.side, kind);
    this.attack(c.myBattleKey(kind), params, m.sides[c.side].army, `raid-${m.ante}-${kind}`, m.seed);
  }

  /** PvP: beide Snapshots laden (ab der Sperre lesbar), dann angreifen. @param {any} m */
  async startPvp(m) {
    const c = this.client;
    this.loading = true;
    try {
      const [own, opp] = await Promise.all([c.snapshot(m.ante, c.side), c.snapshot(m.ante, 1 - c.side)]);
      if (!own || !opp || !this.wantPvp) return;
      this.wantPvp = false;
      this.attack(c.myBattleKey('pvp'), pvpParams(m, own, opp, c.side), own.army, `pvp-${m.ante}`, m.seed);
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
  attack(key, params, army, label, seed) {
    const attack = CONFIG.singlePlayer.difficulties[this.difficulty].attack;
    const rng = aiRng(seed + this.client.side * 2 + this.client.slot, label);
    if (this.client.partners().length > 0) { this.fightLive(key, params, army, attack, rng); return; }
    const battle = aiBattle(params, army, attack, rng);
    for (const list of [battle.inputs, battle.pending]) for (const i of list) i.playerId = this.client.playerId;
    /** @type {number[]} */
    const hashes = [];
    this.jobs.add({
      id: key, battle,
      onStep: (b) => recordHash(b, hashes),
      onDone: (b) => {
        this.log.push(`${key}: ${b.result.stars} Sterne, ${b.result.percent} %`);
        this.client.report(key, b, { hashes }).catch((err) => this.log.push(`Melden fehlgeschlagen: ${err}`));
      },
    });
  }

  /**
   * 2vs2: gemeinsamer Kampf im Lockstep, mit der eigenen Hälfte der Armee.
   * @param {string} key @param {any} params @param {any} army @param {number} attack @param {any} rng
   */
  fightLive(key, params, army, attack, rng) {
    const c = this.client;
    const battle = createBattle(params);
    /** @type {Record<string, number>} */
    const share = {};
    for (const [t, n] of Object.entries(army.troops ?? {})) {
      const half = c.slot === 0 ? Math.ceil(n / 2) : Math.floor(n / 2);
      if (half > 0) share[t] = half;
    }
    const plan = planAttack(params.defenderVillage, { troops: share }, {
      rng, difficulty: attack, kobold: params.mode === 'kobold', canDeploy: (x, y) => canDeployAt(battle, x, y),
    });
    const lock = new Lockstep({
      db: c.db, code: c.code, key, battle, playerId: c.playerId, partners: c.partners(),
      log: (msg) => this.log.push(msg),
    }).start();
    this.fight = { key, battle, lock, plan, i: 0 };
  }

  /** Ein Tick des Lockstep-Kampfs: fällige Befehle, dann (falls erlaubt) rechnen. */
  stepFight() {
    const f = /** @type {NonNullable<NetBot['fight']>} */ (this.fight);
    while (f.i < f.plan.length && f.plan[f.i].tick <= f.battle.tick && !f.battle.ended) {
      const cmd = f.plan[f.i++];
      f.lock.deploy({ type: cmd.type, cellX: cmd.cellX, cellY: cmd.cellY });
    }
    f.lock.tryStep(() => step(f.battle));
    if (!f.battle.ended) return;
    this.log.push(`${f.key}: ${f.battle.result.stars} Sterne, ${f.battle.result.percent} % (Lockstep, ${f.lock.lateIn} zu spät)`);
    this.client.report(f.key, f.battle, { sent: f.lock.sent, hashes: f.lock.hashes })
      .catch((err) => this.log.push(`Melden fehlgeschlagen: ${err}`));
    this.stopFight();
  }

  stopFight() {
    this.fight?.lock.stop();
    this.fight = null;
  }

  /** Alles abmelden. */
  stop() {
    this.stopFight();
    this.client.stop();
  }
}
