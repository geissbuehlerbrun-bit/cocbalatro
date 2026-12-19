/**
 * Dirigent des Netz-Matches auf einem Gerät (Prompt 20): wie der
 * Einzelspieler-Controller, aber die Phasen kommen vom Host. Der
 * Controller folgt match/public (über den NetMatchClient) und zeigt
 *   Kobold-Raid → Kampf-Szene (lokal gerechnet, Eingaben laufend hochladen,
 *                 Ergebnis sofort melden)
 *   Bauphase    → Bau-Szene; Aktionen gehen optimistisch an den Host
 *   Sperre      → «PvP!»; Snapshots werden lesbar
 *   PvP         → Angriff auf den Snapshot der Gegenseite; Ergebnis-Karte
 *                 wartet auf den Host und zeigt dessen Auswertung, dazu das
 *                 Replay des gegnerischen Angriffs aus dessen Eingaben
 *   Ende        → Match-Ende-Bildschirm
 * Läuft auf dem Gerät auch der Host oder ein Fake-Bot, tickt er hier mit.
 * 2vs2 (Prompt 21): Kämpfe laufen im Lockstep mit dem Partner
 * (src/net/lockstep.js), dazu Pings; in der Bauphase Sperren, Partner-Cursor,
 * Bereit-Anzeige und Schnell-Chat (build-coop.js, src/net/team.js).
 * Prompt 22: Herzschlag, Banner für getrennte Mitspieler, Host-Übernahme
 * (net-watch.js). Nach dem Wiederverbinden mitten in einem Kampf schaut man
 * zu (spectate) und spielt ab dem nächsten wieder mit; wer selbst als
 * getrennt eingetragen wurde, schaut ebenfalls nur noch zu.
 */
import { CONFIG } from '../config.js';
import { BUILD_PHASES, readyAllowed } from '../core/match-phases.js';
import { battleKey, battleKind, pvpParams, raidParams } from '../net/match-sync.js';
import { KOBOLD_LAYOUTS } from '../../data/kobold-layouts.js';
import { Lockstep } from '../net/lockstep.js';
import { PingLink, TeamLink } from '../net/team.js';
import { BuildCoop } from './build-coop.js';
import { NetWatch } from './net-watch.js';

/**
 * @typedef {object} NetControllerOptions
 * @property {import('./match-controller.js').MatchView} view
 * @property {import('../net/net-client.js').NetMatchClient} client
 * @property {import('../net/net-match.js').NetMatchHost | null} [host]
 * @property {Array<{tick: () => void}>} [extras] Fake-Bots
 * @property {string} [opponentName]
 * @property {(msg: string) => void} [toast]  kurze Meldung in der aktuellen Szene
 * @property {boolean} [rejoin]  wieder verbunden: ein laufender Kampf wird nur zugeschaut
 */

export class NetMatchController {
  /** @param {NetControllerOptions} o */
  constructor(o) {
    this.view = o.view;
    this.client = o.client;
    this.host = o.host ?? null;
    this.extras = o.extras ?? [];
    this.opponentName = o.opponentName ?? 'Gegner';
    this.toast = o.toast ?? (() => {});
    /** @type {TeamLink | null} 2vs2: Sperren, Cursor, Chat */
    this.team = null;
    /** @type {{lock: Lockstep, pings: PingLink | null} | null} laufender Kampf */
    this.active = null;
    this.phaseKey = '';
    this.ended = false;
    /** @type {any} geladene Snapshots der laufenden Ante */
    this.snaps = null;
    this.loadingSnaps = false;
    this.wantPvp = false;
    /** @type {any} Angriff des Gegners (Replay) */
    this.oppRec = null;
    this.loadingOpp = false;
    /** Spieler hat die PvP-Ergebnis-Karte mit «Weiter» verlassen */
    this.pvpSeen = false;
    /** @type {number} Server-Zeit, ab der das Match-Ende gezeigt wird */
    this.endAt = 0;
    this.stats = { longestTicks: 0, troopScore: /** @type {Record<string, number>} */ ({}) };
    /** erste Phase nach dem Wiederverbinden: laufender Kampf → zuschauen */
    this.rejoin = Boolean(o.rejoin);
    this.watch = new NetWatch({
      client: this.client, toast: (m) => this.toast(m), getHost: () => this.host, setHost: (h) => { this.host = h; },
    });
  }

  /** Ein Logik-Tick (10 pro Sekunde). */
  tick() {
    this.host?.tick();
    for (const x of this.extras) x.tick();
    this.client.pulse();
    this.watch.tick();
    if (this.ended) return;
    const m = this.client.match;
    if (!m) return;
    const key = `${m.ante}:${m.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.enterPhase(m);
    }
    if (this.wantPvp) this.tryPvp(m);
    if (this.endAt && this.client.now() >= this.endAt) this.finish();
  }

  /** @param {any} m */
  enterPhase(m) {
    this.wantPvp = false;
    const rejoin = this.rejoin;
    this.rejoin = false;
    if (rejoin && (m.phase === 'raidLager' || m.phase === 'raidFestung' || m.phase === 'pvp')) {
      this.spectate(m);
      return;
    }
    if (m.phase !== 'pvp' && m.phase !== 'result' && m.phase !== 'finished') { this.snaps = null; this.oppRec = null; }
    if (BUILD_PHASES.includes(m.phase)) { this.view.build(this.buildHost()); return; }
    switch (m.phase) {
      case 'raidLager': case 'raidFestung': this.startRaid(m); break;
      case 'lock':
        this.view.card({ title: 'PvP!', text: `Gleich greifst du ${this.opponentName} an.`, hold: true }, () => {});
        break;
      case 'pvp': this.pvpSeen = false; this.wantPvp = true; break;
      case 'result': if (this.pvpSeen) this.waitCard('Gleich beginnt die nächste Ante'); break;
      case 'finished':
        // Ergebnis-Karte noch zeigen lassen, höchstens so lange wie die Ergebnis-Phase
        if (this.pvpSeen) this.finish();
        else this.endAt = this.client.now() + CONFIG.timers.result * 1000;
        break;
      default: break;
    }
  }

  /** @param {string} title */
  waitCard(title) {
    this.view.card({ title, hold: true }, () => {});
  }

  // --- Zuschauen (Prompt 22) ---

  /**
   * Wieder verbunden mitten in einem Kampf: sich als getrennt eintragen
   * (eigene Befehle danach zählen nicht) und – falls ein Partner noch
   * kämpft – live zuschauen; sonst warten.
   * @param {any} m
   */
  async spectate(m) {
    const c = this.client;
    const kind = /** @type {'lager' | 'festung' | 'pvp'} */ (battleKind(m.phase));
    const key = c.myBattleKey(kind);
    const phaseKey = this.phaseKey;
    this.waitCard('Verbinde mit dem Kampf …');
    await c.dropSelf(key).catch(() => {});
    const done = Boolean(m.pendingResults?.[String(c.side)]);
    const fighting = this.partners().filter((p) => c.players[p.uid]?.connected !== false);
    if (this.phaseKey !== phaseKey) return;
    if (done || fighting.length === 0) {
      this.waitCard(kind === 'pvp' ? 'Gleich beginnt die nächste Ante' : 'Dein Kampf läuft ohne dich zu Ende');
      if (kind === 'pvp') this.pvpSeen = true;
      return;
    }
    let params;
    if (kind === 'pvp') {
      const [own, opp] = await Promise.all([c.snapshot(m.ante, c.side), c.snapshot(m.ante, 1 - c.side)]).catch(() => [null, null]);
      if (!own || !opp || this.phaseKey !== phaseKey) { this.waitCard('Gleich beginnt die nächste Ante'); this.pvpSeen = true; return; }
      params = pvpParams(m, own, opp, c.side);
    } else {
      params = raidParams(m, m.sides[c.side], c.side, kind);
    }
    this.battle(key, {
      params, title: 'Zuschauer', ante: m.ante, spectator: true,
      onDone: () => {
        if (kind === 'pvp') this.pvpSeen = true;
        if (this.phaseKey === phaseKey) this.waitCard(kind === 'pvp' ? 'Gleich beginnt die nächste Ante' : 'Warte auf den Gegner …');
      },
    });
  }

  // --- Kobold-Raids ---

  /** @param {any} m */
  startRaid(m) {
    const c = this.client;
    const kind = /** @type {'lager' | 'festung'} */ (battleKind(m.phase));
    const key = c.myBattleKey(kind);
    const phaseKey = this.phaseKey;
    const name = KOBOLD_LAYOUTS[kind].find((l) => l.id === m.koboldLayouts[kind])?.name ?? kind;
    /** @type {import('./match-controller.js').Card[]} */
    const cards = kind === 'lager'
      ? [{ title: `Ante ${m.ante}`, text: `Kobold-Lager: ${name}` }]
      : [{ title: 'Kobold-Festung', text: name }];
    if (kind === 'lager' && m.ante === CONFIG.match.bloodMoonFromAnte) {
      cards.push({ title: 'Blutmond!', text: `Niederlagen kosten jetzt ${CONFIG.match.lifeLoss.bloodMoon.loser} Leben`, moon: true });
    }
    const params = raidParams(m, m.sides[c.side], c.side, kind);
    this.showCards(cards, () => this.battle(key, {
      params, kind, title: name, ante: m.ante,
      tutorial: kind === 'lager' && m.ante === 1 && m.tutorialMode === 'normal',
      onDone: () => { if (this.phaseKey === phaseKey) this.waitCard('Warte auf den Gegner …'); },
    }));
  }

  /** Mitspieler im eigenen Team (leer im 1vs1). */
  partners() {
    return this.client.partners();
  }

  /**
   * Kampf-Szene mit Netz-Eingaben (Lockstep mit dem Partner, im 1vs1 allein);
   * meldet Ergebnis + Prüfsummen, sobald der Kampf endet.
   * @param {string} key @param {any} setup
   */
  battle(key, setup) {
    const c = this.client;
    this.stopBattle();
    const partners = this.partners();
    const coop = partners.length > 0;
    const pings = coop ? new PingLink(c.db, c.code, key).listen() : null;
    /** @type {Lockstep | null} */
    let lock = null;
    const { spectator = false, ...rest } = setup;
    this.view.battle({
      ...rest, spectator, playerId: c.playerId, color: CONFIG.net.sideColors[c.side],
      coop: coop ? { players: [c, ...partners].sort((a, b) => a.slot - b.slot).map((p) => p.playerId), pings, uid: c.uid } : undefined,
      makeSink: (/** @type {any} */ b, /** @type {number} */ id) => {
        lock = new Lockstep({ db: c.db, code: c.code, key, battle: b, playerId: id, partners, spectator }).start();
        lock.onLate = (msg) => this.toast(msg);
        lock.onSelfDrop = () => this.toast('Verbindung war zu lange weg – du schaust zu.');
        this.active = { lock, pings };
        return lock;
      },
      onEnd: (/** @type {any} */ rec) => {
        if (!lock?.spectating) {
          this.record(rec);
          c.report(key, rec, { sent: lock?.sent ?? 0, hashes: lock?.hashes ?? [] }).catch((err) => console.warn('Ergebnis melden:', err));
        }
        lock?.stop();
      },
    });
  }

  /** Listener des letzten Kampfs abmelden. */
  stopBattle() {
    this.active?.lock.stop();
    this.active?.pings?.stop();
    this.active = null;
  }

  /** @param {any[]} cards @param {() => void} then */
  showCards(cards, then) {
    if (cards.length === 0) { then(); return; }
    const key = this.phaseKey;
    this.view.card(cards[0], () => { if (this.phaseKey === key) this.showCards(cards.slice(1), then); });
  }

  /** @param {{result: any, inputs?: any[]}} s */
  record(s) {
    if (!s.result) return;
    this.stats.longestTicks = Math.max(this.stats.longestTicks, s.result.ticksUsed);
    for (const i of s.inputs ?? []) {
      if (i.kind === 'deploy') this.stats.troopScore[i.type] = (this.stats.troopScore[i.type] ?? 0) + Math.max(1, s.result.percent);
    }
  }

  // --- Bauphasen ---

  /** Host-Schnittstelle der Bau-Szene: alles über den Client (2vs2: mit Partner-Funktionen). */
  buildHost() {
    const c = this.client;
    const partners = this.partners();
    if (partners.length > 0 && !this.team) this.team = new TeamLink(c.db, c.code, c.side).listen();
    const coop = this.team
      ? new BuildCoop({ team: this.team, color: CONFIG.net.sideColors[c.side], slot: c.slot, playerId: c.playerId, partners })
      : null;
    return {
      coop,
      playerId: c.playerId,
      events: [],
      get match() { return c.match; },
      get side() { return c.mySide; },
      apply: (/** @type {any} */ a) => c.apply(a),
      setReady: (/** @type {boolean} */ r) => c.setReady(r),
      readyFor: () => ({ ok: false, reason: 'Nur der eigene Spieler.' }),
      readyCheck: () => readyAllowed(c.match, c.mySide),
      tick: () => {},
    };
  }

  // --- PvP ---

  /** Snapshots laden (ab der Sperre lesbar), dann angreifen. @param {any} m */
  async tryPvp(m) {
    if (this.loadingSnaps) return;
    const c = this.client;
    if (!this.snaps) {
      this.loadingSnaps = true;
      try {
        const [own, opp] = await Promise.all([c.snapshot(m.ante, c.side), c.snapshot(m.ante, 1 - c.side)]);
        if (own && opp) this.snaps = { own, opp, ante: m.ante };
      } catch {
        // noch nicht lesbar
      } finally {
        this.loadingSnaps = false;
      }
      return;
    }
    if (!this.wantPvp || m.phase !== 'pvp') return;
    this.wantPvp = false;
    const me = m.sides[c.side];
    const other = m.sides[1 - c.side];
    const ctrl = this;
    this.battle(battleKey(m.ante, 'pvp', c.side), {
      params: pvpParams(m, this.snaps.own, this.snaps.opp, c.side), title: this.opponentName, ante: m.ante,
      pvp: {
        lives: [me.lives, other.lives],
        ready: () => ctrl.pvpReady(),
        get official() { return ctrl.official(); },
        get opponent() { return ctrl.oppRec; },
      },
      onDone: () => {
        this.pvpSeen = true;
        const now = this.client.match;
        if (now?.phase === 'finished') this.finish();
        else if (now?.phase === 'result' || now?.phase === 'pvp') this.waitCard('Gleich beginnt die nächste Ante');
      },
    });
  }

  /** Auswertung des Hosts für diese Ante (aus dem öffentlichen Verlauf). */
  official() {
    const m = this.client.match;
    const ante = this.snaps?.ante;
    if (!m || !ante) return null;
    const mine = m.sides[this.client.side].history.find((/** @type {any} */ h) => h.ante === ante);
    const theirs = m.sides[1 - this.client.side].history.find((/** @type {any} */ h) => h.ante === ante);
    if (!mine || !theirs) return null;
    return {
      mine: { stars: mine.stars, percent: mine.percent }, opp: { stars: theirs.stars, percent: theirs.percent },
      livesBefore: [mine.livesAfter + mine.livesLost, theirs.livesAfter + theirs.livesLost],
      livesAfter: [mine.livesAfter, theirs.livesAfter], outcome: mine.outcome,
    };
  }

  /** Host hat ausgewertet und der gegnerische Angriff ist geladen? */
  pvpReady() {
    const off = this.official();
    if (!off) return false;
    if (!this.oppRec && !this.loadingOpp) this.loadOpponent(off);
    return Boolean(this.oppRec);
  }

  /** Angriff des Gegners aufs eigene Dorf (Replay aus seinen Eingaben). @param {any} off */
  async loadOpponent(off) {
    const c = this.client;
    const s = /** @type {any} */ (this.snaps);
    this.loadingOpp = true;
    try {
      const other = 1 - c.side;
      const inputs = await c.inputs(battleKey(s.ante, 'pvp', other));
      const m = { seed: c.match.seed, ante: s.ante };
      this.oppRec = { params: pvpParams(m, s.opp, s.own, other), inputs, result: { ...off.opp, ticksUsed: 0 } };
    } catch (err) {
      console.warn('Gegner-Replay:', err);
      this.oppRec = { params: pvpParams({ seed: c.match.seed, ante: s.ante }, s.opp, s.own, 1 - c.side), inputs: [], result: { ...off.opp, ticksUsed: 0 } };
    } finally {
      this.loadingOpp = false;
    }
  }

  // --- Ende ---

  finish() {
    if (this.ended) return;
    this.ended = true;
    this.endAt = 0;
    this.view.end(this.summary());
  }

  summary() {
    const m = this.client.match;
    const me = m.sides[this.client.side];
    const other = m.sides[1 - this.client.side];
    const best = Object.entries(this.stats.troopScore).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return {
      outcome: m.winner === 'draw' ? 'draw' : m.winner === this.client.side ? 'win' : 'loss',
      antes: m.ante, pvpStars: me.pvpStarsTotal, aiStars: other.pvpStarsTotal, lives: [me.lives, other.lives],
      bestTroop: best ? CONFIG.troops[best[0]]?.name ?? best[0] : '–',
      longestSeconds: Math.ceil(this.stats.longestTicks / CONFIG.battle.ticksPerSecond),
      pvp: me.history.map((/** @type {any} */ h) => ({ ante: h.ante, stars: h.stars, percent: h.percent, outcome: h.outcome })),
      townHall: me.village.townHallLevel ?? 1,
      versus: `gegen ${this.opponentName}`, opponent: this.opponentName, network: true, options: { lives: m.livesStart },
    };
  }

  /** Alles beenden (Menü, Verlassen). */
  stop() {
    this.ended = true;
    this.watch.stop();
    this.stopBattle();
    this.team?.stop();
    this.host?.stop();
    this.client.stop();
  }
}
