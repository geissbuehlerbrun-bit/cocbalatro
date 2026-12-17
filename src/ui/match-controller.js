/**
 * Dirigent des Einzelspieler-Matches (Prompt 17, SPEC 1, 2, 10).
 * Verbindet match.js, die Bau-Szene, die Kampf-Szene und die KI:
 *   Kobold-Raid → Kampf-Szene, Bauphase → Bau-Szene, Sperre → «PvP!»,
 *   PvP → Kampf-Szene gegen den Snapshot des KI-Dorfs (deren Ergebnis-
 *   Karte ist die Ergebnis-Karte), Ende → Match-Ende-Bildschirm.
 * Seite 0 = Spieler, Seite 1 = KI. Der Controller kennt keine Grafik: er
 * spricht nur mit einem «view» (Browser: Szenen; Node-Test: ein Bot).
 *
 * Zeit: tick() kommt 10× pro Sekunde. In Bauphasen und der Sperre läuft die
 * Match-Uhr mit; während Kämpfen und Ergebnis-Karten wartet sie auf den
 * Spieler (Einzelspieler: niemand muss auf ihn warten ausser der KI).
 * KI-Kämpfe rechnen in kleinen Stücken pro Tick (BattleJobs).
 */
import { CONFIG } from '../config.js';
import { buildKoboldVillage, koboldLoot } from '../core/kobold.js';
import { advance, applyAction, createMatch, setReady, snapshotForPvp } from '../core/match.js';
import { BUILD_PHASES, raidSeconds, readyAllowed } from '../core/match-phases.js';
import { submitPvpResult, submitRaidResult } from '../core/match-results.js';
import { KOBOLD_LAYOUTS } from '../../data/kobold-layouts.js';
import { BattleJobs } from './battle-jobs.js';
import { aiBattle, aiBuild, aiReady, aiRng, chooseStrategy, fixedStrategy, readyDelayTicks } from './match-ai.js';
import { clearMatch, defaultStore, saveMatch } from './match-save.js';

const SP = CONFIG.singlePlayer;
const PLAYER = 0;
const AI = 1;

/**
 * @typedef {object} MatchOptions
 * @property {number} lives 1–5
 * @property {'leicht' | 'mittel' | 'schwer'} difficulty
 * @property {'normal' | 'kurz'} tutorial
 * @property {number} [seed]
 */

/**
 * @typedef {object} Card
 * @property {string} title
 * @property {string} [text]
 * @property {boolean} [moon] roter Blutmond
 * @property {boolean} [hold] bleibt, bis der Controller weiterschaltet
 */

/**
 * @typedef {object} MatchView
 * @property {(card: Card, onDone: () => void) => void} card
 * @property {(setup: any) => void} battle   Parameter der Kampf-Szene (mit onDone)
 * @property {(host: any) => void} build      Host für die Bau-Szene (actionSink)
 * @property {(summary: any) => void} end
 */

/** @param {{ok: boolean, reason?: string, match?: any}} r */
function must(r) {
  if (!r.ok) throw new Error(`Match: ${r.reason}`);
  return r.match;
}

/** Name eines Kobold-Layouts. @param {'lager'|'festung'} art @param {string} id */
function layoutName(art, id) {
  return KOBOLD_LAYOUTS[art].find((l) => l.id === id)?.name ?? id;
}

export class MatchController {
  /** @param {{view: MatchView, store?: Storage | null, jobs?: BattleJobs}} o */
  constructor(o) {
    this.view = o.view;
    this.store = o.store !== undefined ? o.store : defaultStore();
    this.jobs = o.jobs ?? new BattleJobs();
    /** @type {any} */
    this.match = null;
    this.phaseKey = '';
    this.ended = false;
  }

  /**
   * Neues Match.
   * @param {MatchOptions} options
   */
  start(options) {
    const seed = options.seed ?? ((Date.now() % 2147483647) >>> 0);
    this.options = { ...options, seed };
    this.match = must(createMatch({ seed, lives: options.lives, players: [SP.playerId, SP.aiId], tutorial: options.tutorial }));
    this.aiFixed = fixedStrategy(seed);
    this.lastPlayerVillage = null;
    this.stats = { longestTicks: 0, troopScore: /** @type {Record<string, number>} */ ({}) };
    this.reset();
  }

  /** Gespeichertes Match fortsetzen (die Phase beginnt von vorne). @param {any} saved */
  resume(saved) {
    this.options = saved.options;
    this.match = saved.match;
    this.aiFixed = saved.aiFixed;
    this.lastPlayerVillage = saved.lastPlayerVillage ?? null;
    this.stats = saved.stats;
    this.reset();
  }

  reset() {
    this.phaseKey = '';
    this.ended = false;
    this.jobs.clear();
    this.aiReadyAt = 0;
    /** @type {any} KI-Angriff im PvP (für Ergebnis und Replay) */
    this.aiPvp = null;
    this.playerDone = false;
    this.checkPhase();
  }

  get seed() {
    return this.options.seed;
  }

  /** Ein Logik-Tick (10 pro Sekunde). */
  tick() {
    if (!this.match || this.ended) return;
    this.jobs.work();
    const m = this.match;
    if (BUILD_PHASES.includes(m.phase) || m.phase === 'lock') {
      if (BUILD_PHASES.includes(m.phase) && this.aiReadyAt && m.tick >= this.aiReadyAt) {
        this.aiReadyAt = 0;
        this.match = aiReady(this.match, AI);
      }
      this.match = must(advance(this.match, this.match.tick + 1));
    }
    this.checkPhase();
  }

  /** Nach jeder Änderung: neue Phase betreten? */
  checkPhase() {
    if (!this.match || this.ended) return;
    const key = `${this.match.ante}:${this.match.phase}`;
    if (key === this.phaseKey) return;
    this.phaseKey = key;
    this.enterPhase();
  }

  save() {
    saveMatch(this.store, {
      options: this.options, match: this.match, aiFixed: this.aiFixed,
      lastPlayerVillage: this.lastPlayerVillage, stats: this.stats,
    });
  }

  enterPhase() {
    const m = this.match;
    if (m.phase !== 'finished') this.save();
    this.playerDone = false;
    switch (m.phase) {
      case 'raidLager': case 'raidFestung': this.startRaid(); break;
      case 'buildA': case 'buildB': this.startBuild(); break;
      case 'lock': this.view.card({ title: 'PvP!', text: 'Gleich greifen beide Seiten an.', hold: true }, () => {}); break;
      case 'pvp': this.startPvp(); break;
      case 'result':
        // Die Ergebnis-Karte hat der Spieler schon in der Kampf-Szene gesehen
        this.match = must(advance(m, /** @type {number} */ (m.phaseEndsAtTick)));
        this.checkPhase();
        break;
      case 'finished': this.finish(); break;
      default: break;
    }
  }

  /**
   * Karten nacheinander zeigen, dann weiter.
   * @param {Card[]} cards @param {() => void} then
   */
  showCards(cards, then) {
    if (cards.length === 0) { then(); return; }
    const key = this.phaseKey;
    this.view.card(cards[0], () => { if (this.phaseKey === key) this.showCards(cards.slice(1), then); });
  }

  // --- Kobold-Raids ---

  startRaid() {
    const m = this.match;
    const art = m.phase === 'raidLager' ? 'lager' : 'festung';
    const name = layoutName(art, m.koboldLayouts[art]);
    const village = buildKoboldVillage(art, m.koboldLayouts[art], m.ante);
    const seconds = raidSeconds(art, m.ante, m.tutorialMode);
    /** @param {number} side */
    const params = (side) => ({
      defenderVillage: village, attackerArmy: m.sides[side].army, attackerResearch: m.sides[side].village.research,
      seed: (this.seed * 131 + m.ante * 17 + side * 7 + (art === 'lager' ? 0 : 3)) >>> 0, mode: /** @type {const} */ ('kobold'),
      koboldLoot: koboldLoot(art, m.ante), durationSeconds: seconds,
    });
    const key = this.phaseKey;
    const ai = SP.difficulties[this.options.difficulty];
    this.jobs.add({
      id: `${key}:ki`, battle: aiBattle(params(AI), m.sides[AI].army, ai.attack, aiRng(this.seed, `raid-${key}`)),
      onDone: (b) => { if (this.phaseKey === key) this.submit(() => submitRaidResult(this.match, AI, b.result)); },
    });
    /** @type {Card[]} */
    const cards = art === 'lager'
      ? [{ title: `Ante ${m.ante}`, text: `Kobold-Lager: ${name}` }]
      : [{ title: 'Kobold-Festung', text: name }];
    if (art === 'lager' && m.ante === CONFIG.match.bloodMoonFromAnte) {
      const loss = CONFIG.match.lifeLoss.bloodMoon.loser;
      cards.push({ title: 'Blutmond!', text: `Niederlagen kosten jetzt ${loss} Leben`, moon: true });
    }
    this.showCards(cards, () => this.view.battle({
      params: params(PLAYER), kind: art, title: name, ante: m.ante, playerId: SP.playerId, color: 'blau',
      // erster Raid mit Tutorial «normal»: Hinweise von Knirps (60 s statt 45 s)
      tutorial: art === 'lager' && m.ante === 1 && m.tutorialMode === 'normal',
      onDone: (/** @type {any} */ s) => {
        if (this.phaseKey !== key) return;
        this.record(s);
        this.playerDone = true;
        this.submit(() => submitRaidResult(this.match, PLAYER, s.result));
        if (this.phaseKey === key) this.view.card({ title: 'Warte auf den Gegner …', hold: true }, () => {});
      },
    }));
  }

  /**
   * Ergebnis abgeben und sofort weiterschalten, falls beide fertig sind.
   * @param {() => {ok: boolean, reason?: string, match?: any}} fn
   */
  submit(fn) {
    this.match = must(fn());
    this.match = must(advance(this.match, this.match.tick));
    this.checkPhase();
  }

  /** Statistik aus einem Kampf des Spielers. @param {{result: any, inputs?: any[]}} s */
  record(s) {
    if (!s.result) return;
    this.stats.longestTicks = Math.max(this.stats.longestTicks, s.result.ticksUsed);
    for (const i of s.inputs ?? []) {
      if (i.kind !== 'deploy') continue;
      this.stats.troopScore[i.type] = (this.stats.troopScore[i.type] ?? 0) + Math.max(1, s.result.percent);
    }
  }

  // --- Bauphasen ---

  startBuild() {
    const m = this.match;
    const strategy = chooseStrategy(this.options.difficulty, {
      seed: this.seed, ante: m.ante, phase: m.phase, fixed: this.aiFixed, lastPlayerVillage: this.lastPlayerVillage,
    });
    this.match = aiBuild(m, AI, strategy);
    this.aiReadyAt = this.match.tick + readyDelayTicks(this.seed, m.ante, m.phase);
    this.view.build(this.host());
  }

  /** actionSink für die Bau-Szene (alle Änderungen über match.applyAction). */
  host() {
    const c = this;
    return {
      playerId: SP.playerId,
      events: [],
      get match() { return c.match; },
      get side() { return c.match.sides[PLAYER]; },
      /** @param {any} action */
      apply(action) {
        const r = applyAction(c.match, SP.playerId, { ...action, sideId: PLAYER });
        if (!r.ok) return { ok: false, reason: r.reason };
        c.match = r.match;
        return { ok: true };
      },
      /** @param {boolean} ready */
      setReady(ready) {
        const r = setReady(c.match, SP.playerId, ready);
        if (!r.ok) return { ok: false, reason: r.reason };
        c.match = must(advance(r.match, r.match.tick));
        return { ok: true };
      },
      readyFor() { return { ok: false, reason: 'Nur der eigene Spieler.' }; },
      readyCheck() { return readyAllowed(c.match, c.match.sides[PLAYER]); },
      tick() { /* die Uhr führt der Controller */ },
    };
  }

  // --- PvP ---

  startPvp() {
    const m = this.match;
    const key = this.phaseKey;
    const snaps = [PLAYER, AI].map((id) => /** @type {any} */ (snapshotForPvp(m, id)));
    this.lastPlayerVillage = snaps[PLAYER].village;
    /** @param {number} side */
    const params = (side) => ({
      defenderVillage: snaps[1 - side].village, attackerArmy: snaps[side].army,
      attackerResearch: snaps[side].village.research, seed: (this.seed * 131 + m.ante * 17 + side * 7 + 11) >>> 0,
      mode: /** @type {const} */ ('pvp'), durationSeconds: CONFIG.timers.pvp,
    });
    const ai = SP.difficulties[this.options.difficulty];
    const aiParams = params(AI);
    this.aiPvp = null;
    this.jobs.add({
      id: `${key}:ki`, battle: aiBattle(aiParams, snaps[AI].army, ai.attack, aiRng(this.seed, `pvp-${key}`)),
      onDone: (b) => {
        this.aiPvp = { params: aiParams, inputs: b.inputs, result: b.result };
        if (this.phaseKey === key) this.submit(() => submitPvpResult(this.match, AI, b.result));
      },
    });
    const c = this;
    const lives = /** @type {[number, number]} */ ([m.sides[PLAYER].lives, m.sides[AI].lives]);
    this.view.battle({
      params: params(PLAYER), title: `KI (${ai.label})`, ante: m.ante, playerId: SP.playerId, color: 'blau',
      pvp: {
        lives,
        // Die Ergebnis-Karte braucht den KI-Angriff: notfalls jetzt fertig rechnen
        get opponent() {
          if (!c.aiPvp) c.jobs.finish(`${key}:ki`);
          return c.aiPvp;
        },
      },
      onDone: (/** @type {any} */ s) => {
        if (this.phaseKey !== key) return;
        this.record(s);
        if (!this.aiPvp) this.jobs.finish(`${key}:ki`);
        this.submit(() => submitPvpResult(this.match, PLAYER, s.result));
      },
    });
  }

  // --- Ende ---

  finish() {
    this.ended = true;
    this.jobs.clear();
    clearMatch(this.store);
    this.view.end(this.summary());
  }

  /** Zahlen für den Match-Ende-Bildschirm. */
  summary() {
    const m = this.match;
    const me = m.sides[PLAYER];
    const best = Object.entries(this.stats.troopScore).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return {
      outcome: m.winner === 'draw' ? 'draw' : m.winner === PLAYER ? 'win' : 'loss',
      antes: m.ante,
      pvpStars: me.pvpStarsTotal,
      aiStars: m.sides[AI].pvpStarsTotal,
      lives: [me.lives, m.sides[AI].lives],
      bestTroop: best ? CONFIG.troops[best[0]]?.name ?? best[0] : '–',
      longestSeconds: Math.ceil(this.stats.longestTicks / CONFIG.battle.ticksPerSecond),
      pvp: me.history.map((/** @type {any} */ h) => ({ ante: h.ante, stars: h.stars, percent: h.percent, outcome: h.outcome })),
      townHall: me.village.townHallLevel ?? 1,
      difficulty: SP.difficulties[this.options.difficulty].label,
      options: this.options,
    };
  }
}
