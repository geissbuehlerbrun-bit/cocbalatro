/**
 * Spielt ein komplettes Bot-Match über src/core/match.js (Prompt 11):
 * Kobold-Raids und PvP mit echten Kämpfen (runFast), Bauphasen mit
 * Bau-KI + Layout-KI. Liefert die Rohdaten für tools/bot-test.mjs.
 */
import { CONFIG } from '../../src/config.js';
import { raidSeconds } from '../../src/core/match-phases.js';
import { Rng } from '../../src/core/rng.js';
import { canDeployAt, createBattle, queueDeploy, runFast } from '../../src/core/battle.js';
import { buildKoboldVillage, koboldLoot } from '../../src/core/kobold.js';
import { advance, applyAction, createMatch, setReady, snapshotForPvp, submitPvpResult, submitRaidResult } from '../../src/core/match.js';
import { allPlaced, autoPlace } from '../../src/core/village.js';
import { planBuild } from '../../src/core/ai/builder.js';
import { planLayout } from '../../src/core/ai/layout.js';
import { planAttack } from '../../src/core/ai/attacker.js';
import { STRATEGIES } from '../../src/core/ai/strategies.js';

/** Schwierigkeit der Bots (0..100). */
export const BOT_DIFFICULTY = 80;
/** Angenommene Bauzeit pro Bauphase für die Dauer-Schätzung (Sekunden). */
export const BUILD_SECONDS = 40;
/** Notbremse: so viele Antes spielt kein Match. */
const MAX_ANTE = 40;

/** @param {{ok: boolean, reason?: string, match?: any}} r */
function ok(r) {
  if (!r.ok) throw new Error(`Match-Aktion abgelehnt: ${r.reason}`);
  return r.match;
}

/**
 * Ein Angriff mit der Angriffs-KI.
 * @param {object} p
 * @param {any} p.village Gegnerdorf
 * @param {any} p.army
 * @param {Record<string, number>} p.research
 * @param {'kobold'|'pvp'} p.mode
 * @param {number} p.seed
 * @param {Rng} p.rng
 * @param {number} p.seconds
 * @param {any} [p.loot]
 */
export function fight({ village, army, research, mode, seed, rng, seconds, loot }) {
  const battle = createBattle({
    defenderVillage: village, attackerArmy: army, attackerResearch: research, seed, mode,
    koboldLoot: loot, durationSeconds: seconds,
  });
  const plan = planAttack(village, army, {
    rng, difficulty: BOT_DIFFICULTY, kobold: mode === 'kobold',
    canDeploy: (cx, cy) => canDeployAt(battle, cx, cy),
  });
  for (const c of plan) queueDeploy(battle, { playerId: 1, type: c.type, cellX: c.cellX, cellY: c.cellY, tick: c.tick });
  return runFast(battle);
}

/**
 * Bauphase einer Seite: Bau-KI, dann Layout-KI, Rest automatisch platzieren.
 * @param {any} m
 * @param {number} sideId
 * @param {string} strategy
 * @param {Rng} rng
 */
function buildPhase(m, sideId, strategy, rng) {
  const side = m.sides[sideId];
  const player = side.players[0];
  for (const a of planBuild(side.village, side.army, strategy, rng)) {
    m = ok(applyAction(m, player, { ...a, sideId }));
  }
  const variant = /** @type {any} */ (STRATEGIES)[strategy].layout;
  const positions = planLayout(m.sides[sideId].village, variant, rng);
  const arranged = applyAction(m, player, { type: 'arrange', positions, sideId });
  if (arranged.ok) m = arranged.match;
  // Was die Layout-KI nicht unterbringt, kommt auf den ersten freien Platz
  for (const b of m.sides[sideId].village.buildings) {
    if (b.x !== null) continue;
    const r = autoPlace(m.sides[sideId].village, b.id);
    if (!r.ok) continue;
    const placed = r.village.buildings.find((x) => x.id === b.id);
    m = ok(applyAction(m, player, { type: 'move', id: b.id, x: placed.x, y: placed.y, sideId }));
  }
  if (allPlaced(m.sides[sideId].village)) m = ok(setReady(m, player, true));
  return m;
}

/** @param {Record<string, number>} troops */
function slotShares(troops) {
  /** @type {Record<string, number>} */
  const slots = {};
  let total = 0;
  for (const [t, n] of Object.entries(troops)) {
    const s = CONFIG.troops[t].slots * n;
    if (s > 0) slots[t] = s;
    total += s;
  }
  return { slots, total };
}

/**
 * Spielt ein Match zwischen zwei Strategien.
 * @param {{seed: number, strategies: [string, string], lives: number}} opts
 */
export function runMatch({ seed, strategies, lives }) {
  const rng = [new Rng(seed).fork('A'), new Rng(seed).fork('B')];
  let m = ok(createMatch({ seed, lives, players: [1, 2], tutorial: 'kurz' }));
  const out = {
    strategies, seed, winner: /** @type {number | 'draw' | null} */ (null), antes: 0,
    durationTicks: 0,
    /** @type {number[]} Kobold-Lager-Prozent in Ante 1 (Startarmee) */
    koboldA1: [],
    /** @type {Array<{ante: number, sideId: number, percent: number, stars: number, win: boolean,
     *  draw: boolean, troops: Record<string, number>, townHall: number, enemyTownHall: number}>} */
    pvp: [],
    /** @type {Array<number | null>} Ante der ersten PvP-Niederlage je Seite */
    firstLoss: [null, null],
  };
  let raidTicks = 0;
  while (m.phase !== 'finished' && m.ante <= MAX_ANTE) {
    const phase = m.phase;
    if (phase === 'raidLager' || phase === 'raidFestung') {
      const art = phase === 'raidLager' ? 'lager' : 'festung';
      const village = buildKoboldVillage(art, m.koboldLayouts[art], m.ante);
      let longest = 0;
      for (const side of m.sides) {
        const r = fight({
          village, army: side.army, research: side.village.research, mode: 'kobold',
          seed: (seed * 131 + m.ante * 17 + side.sideId * 7 + (art === 'lager' ? 0 : 3)) >>> 0,
          rng: rng[side.sideId], loot: koboldLoot(art, m.ante),
          seconds: raidSeconds(art, m.ante, m.tutorialMode),
        });
        if (m.ante === 1 && art === 'lager') out.koboldA1.push(r.percent);
        longest = Math.max(longest, r.ticksUsed);
        m = ok(submitRaidResult(m, side.sideId, r));
      }
      raidTicks += longest;
      m = ok(advance(m, m.tick));
    } else if (phase === 'buildA' || phase === 'buildB') {
      for (const side of m.sides) m = buildPhase(m, side.sideId, strategies[side.sideId], rng[side.sideId]);
      m = ok(advance(m, m.tick));
      if (m.phase === phase) m = ok(advance(m, m.phaseEndsAtTick));
    } else if (phase === 'lock') {
      m = ok(advance(m, m.phaseEndsAtTick));
    } else if (phase === 'pvp') {
      const snaps = [0, 1].map((id) => /** @type {any} */ (snapshotForPvp(m, id)));
      const ante = m.ante;
      const results = [0, 1].map((id) => fight({
        village: snaps[1 - id].village, army: snaps[id].army, research: snaps[id].village.research,
        mode: 'pvp', seed: (seed * 131 + ante * 17 + id * 7 + 11) >>> 0, rng: rng[id],
        seconds: CONFIG.timers.pvp,
      }));
      for (const id of [0, 1]) m = ok(submitPvpResult(m, id, results[id]));
      raidTicks += Math.max(results[0].ticksUsed, results[1].ticksUsed);
      for (const side of m.sides) {
        const h = side.history[side.history.length - 1];
        out.pvp.push({
          ante, sideId: side.sideId, percent: h.percent, stars: h.stars, win: h.outcome === 'win',
          draw: h.outcome === 'draw', troops: { ...snaps[side.sideId].army.troops },
          ticksUsed: h.ticksUsed, townHall: snaps[side.sideId].village.townHallLevel, enemyTownHall: snaps[1 - side.sideId].village.townHallLevel,
        });
        if (h.outcome === 'loss' && out.firstLoss[side.sideId] === null) out.firstLoss[side.sideId] = ante;
      }
      if (m.phase === 'result') m = ok(advance(m, m.phaseEndsAtTick));
    } else {
      throw new Error(`Unerwartete Phase ${phase}`);
    }
  }
  out.winner = m.winner;
  out.antes = m.ante;
  const tps = CONFIG.battle.ticksPerSecond;
  // Dauer: Kämpfe (je Phase der längere) + 2 Bauphasen à 40 s + Sperre + Ergebnis (ohne das letzte)
  const perAnte = (2 * BUILD_SECONDS + CONFIG.timers.lock + CONFIG.timers.result) * tps;
  out.durationTicks = raidTicks + out.antes * perAnte - CONFIG.timers.result * tps;
  return out;
}

export { slotShares };
