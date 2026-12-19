/**
 * KI-Seite im Einzelspieler (Prompt 17): Bauen mit builder.js + layout.js,
 * Angriffe mit attacker.js. Die KI hält sich an dieselben Regeln wie der
 * Spieler: jede Bau-Aktion geht durch match.applyAction.
 *
 * Schwierigkeit (CONFIG.singlePlayer.difficulties):
 *   Leicht  Angriff 30 %, Strategie jede Bauphase neu ausgelost (planlos)
 *   Mittel  Angriff 60 %, eine ausgeloste Strategie für das ganze Match
 *   Schwer  Angriff 90 %, Konter-Strategie gegen das letzte Spieler-Dorf
 *
 * Alle Zufälle kommen aus Rng mit festem Seed (Match-Seed + Ante + Phase),
 * damit ein gespeichertes Match beim Fortsetzen gleich weiterläuft.
 */
import { CONFIG } from '../config.js';
import { Rng } from '../core/rng.js';
import { canDeployAt, createBattle, queueDeploy } from '../core/battle.js';
import { applyAction, setReady } from '../core/match.js';
import { allPlaced, autoPlace } from '../core/village.js';
import { planBuild } from '../core/ai/builder.js';
import { planLayout } from '../core/ai/layout.js';
import { planAttack } from '../core/ai/attacker.js';
import { STRATEGIES, STRATEGY_NAMES } from '../core/ai/strategies.js';

const SP = CONFIG.singlePlayer;

/**
 * Zufallsquelle für eine Entscheidung (immer gleich für gleiche Lage).
 * @param {number} seed @param {string} label
 */
export function aiRng(seed, label) {
  return new Rng(seed).fork(`ki-${label}`);
}

/**
 * Konter-Strategie gegen ein Dorf: schwache Luftabwehr → Luft, viele
 * Mauern → Golem/Heiler, wenig Verteidigung → Masse, sonst Schild/Magier.
 * @param {{buildings: Array<{type: string, x: number | null}>} | null} village
 * @returns {string}
 */
export function counterStrategy(village) {
  if (!village) return 'ausgeglichen';
  let air = 0;
  let ground = 0;
  let defenses = 0;
  let walls = 0;
  for (const b of village.buildings) {
    const d = CONFIG.buildings[b.type];
    if (b.x === null || !d) continue;
    if (d.category === 'wall') walls += 1;
    if (d.category !== 'defense') continue;
    defenses += 1;
    if (d.hitsAir) air += d.dps;
    if (d.hitsGround) ground += d.dps;
  }
  if (air * 4 < air + ground) return 'luft';
  if (walls >= 30) return 'golem_heiler';
  if (defenses <= 3) return 'masse';
  return 'schild_magier';
}

/**
 * Strategie für die nächste Bauphase.
 * @param {keyof typeof SP.difficulties} difficulty
 * @param {{seed: number, ante: number, phase: string, fixed: string, lastPlayerVillage: any}} o
 */
export function chooseStrategy(difficulty, o) {
  const mode = SP.difficulties[difficulty].strategy;
  if (mode === 'konter') return counterStrategy(o.lastPlayerVillage);
  if (mode === 'fest') return o.fixed;
  const rng = aiRng(o.seed, `strategie-${o.ante}-${o.phase}`);
  return STRATEGY_NAMES[rng.int(0, STRATEGY_NAMES.length - 1)];
}

/** Ausgeloste feste Strategie für «Mittel». @param {number} seed */
export function fixedStrategy(seed) {
  const rng = aiRng(seed, 'fest');
  return STRATEGY_NAMES[rng.int(0, STRATEGY_NAMES.length - 1)];
}

/**
 * Nach so vielen Ticks ab Phasenbeginn drückt die KI «Bereit».
 * @param {number} seed @param {number} ante @param {string} phase
 */
export function readyDelayTicks(seed, ante, phase) {
  const { min, max } = SP.aiReadySeconds;
  return aiRng(seed, `bereit-${ante}-${phase}`).int(min, max) * CONFIG.battle.ticksPerSecond;
}

/** @param {{ok: boolean, reason?: string, match?: any}} r */
function must(r) {
  if (!r.ok) throw new Error(`KI-Aktion abgelehnt: ${r.reason}`);
  return r.match;
}

/**
 * Eine Bauphase der KI-Seite: Tutorial (falls nötig), Bau-KI, Layout-KI,
 * Rest automatisch platzieren. «Bereit» setzt der Controller später.
 * apply führt eine Aktion aus (lokal: match.applyAction; im Netz: über den
 * Client an den Host) und gibt das neue Match zurück.
 * @param {any} match
 * @param {number} sideId
 * @param {string} strategy
 * @param {(m: any, action: any) => {ok: boolean, reason?: string, match?: any}} [apply]
 * @param {{armyOnly?: boolean}} [o] armyOnly: nur Truppen ausbilden/entlassen (Bot als Partner eines Menschen, 2vs2)
 * @returns {any} neues Match
 */
export function aiBuild(match, sideId, strategy, apply, o = {}) {
  let m = match;
  const player = m.sides[sideId].players[0];
  const run = apply ?? ((/** @type {any} */ mm, /** @type {any} */ a) => applyAction(mm, player, a));
  const rng = aiRng(m.seed, `bau-${m.ante}-${m.phase}`);
  const t = m.sides[sideId].tutorial;
  if (o.armyOnly) {
    for (const a of planBuild(m.sides[sideId].village, m.sides[sideId].army, strategy, rng)) {
      if (a.type !== 'train' && a.type !== 'dismiss') continue;
      const r = run(m, { ...a, sideId });
      if (r.ok) m = r.match;
    }
    return m;
  }
  if (m.ante === 1 && m.phase === 'buildA') {
    if (!t.kanone) m = must(run(m, { type: 'tutorialPlaceCannon', sideId }));
    if (!m.sides[sideId].tutorial.upgrade) m = must(run(m, { type: 'tutorialUpgradeCannon', sideId }));
    while (!m.sides[sideId].tutorial.troops) m = must(run(m, { type: 'tutorialTrain', sideId }));
  }
  for (const a of planBuild(m.sides[sideId].village, m.sides[sideId].army, strategy, rng)) {
    const r = run(m, { ...a, sideId });
    if (r.ok) m = r.match;
  }
  const variant = /** @type {any} */ (STRATEGIES)[strategy].layout;
  const arranged = run(m, { type: 'arrange', positions: planLayout(m.sides[sideId].village, variant, rng), sideId });
  if (arranged.ok) m = arranged.match;
  for (const b of m.sides[sideId].village.buildings) {
    if (b.x !== null) continue;
    const r = autoPlace(m.sides[sideId].village, b.id);
    if (!r.ok) continue;
    const placed = /** @type {any} */ (r.village.buildings.find((x) => x.id === b.id));
    const moved = run(m, { type: 'move', id: b.id, x: placed.x, y: placed.y, sideId });
    if (moved.ok) m = moved.match;
  }
  return m;
}

/**
 * KI drückt «Bereit», falls erlaubt.
 * @param {any} match @param {number} sideId
 */
export function aiReady(match, sideId) {
  const side = match.sides[sideId];
  if (!allPlaced(side.village)) return match;
  const r = setReady(match, side.players[0], true);
  return r.ok ? r.match : match;
}

/**
 * Kampf der KI vorbereiten (Absetz-Plan eingereiht, noch nicht gerechnet).
 * @param {import('../core/battle.js').BattleParams} params
 * @param {any} army
 * @param {number} attack Schwierigkeit 0..100
 * @param {Rng} rng
 */
export function aiBattle(params, army, attack, rng) {
  const battle = createBattle(params);
  const plan = planAttack(params.defenderVillage, army, {
    rng, difficulty: attack, kobold: params.mode === 'kobold',
    canDeploy: (cx, cy) => canDeployAt(battle, cx, cy),
  });
  for (const c of plan) queueDeploy(battle, { playerId: 1, type: c.type, cellX: c.cellX, cellY: c.cellY, tick: c.tick });
  return battle;
}
