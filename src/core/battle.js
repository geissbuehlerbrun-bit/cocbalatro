/**
 * Kompletter Kampf (SPEC 9, 10, 12): verbindet Raster, Wegfindung, Truppen,
 * Verteidigungen und Fallen. Deterministisch: gleiche Parameter und gleiche
 * Eingaben ergeben auf jedem Gerät dasselbe Ergebnis (replayBattle).
 *
 * Eingaben (Lockstep): Ein Befehl mit Tick t wird bei t + lockstepDelayTicks
 * ausgeführt; die Truppe erscheint dann sofort (die Wartezeit ist die
 * Portal-Animation). Alle angenommenen Eingaben stehen in battle.inputs.
 */
import { CONFIG } from '../config.js';
import { FP } from './fixed.js';
import { cellIndex, inField } from './grid.js';
import { createBattleState, emit } from './battle-state.js';
import { landTroopProjectiles, spawnTroop, updateAllTroops } from './troops.js';
import { landDefenseProjectiles, updateAllDefenses } from './defenses.js';
import { stepTraps } from './traps.js';
import { buildResult, computePercent } from './battle-result.js';

/**
 * @typedef {object} BattleParams
 * @property {import('./village-base.js').Village | {buildings: object[]}} defenderVillage
 * @property {{troops: Record<string, number>}} attackerArmy
 * @property {Record<string, number>} [attackerResearch]
 * @property {number} seed
 * @property {number} [durationSeconds]
 * @property {'kobold' | 'pvp'} mode
 * @property {{gold: number, energy: number}} [koboldLoot]
 */

/**
 * @typedef {object} BattleInput
 * @property {'deploy' | 'surrender'} kind
 * @property {number} playerId
 * @property {number} seq        laufende Nummer pro Spieler
 * @property {number} tick       Tick, in dem der Befehl gegeben wurde
 * @property {number} execTick   Tick, in dem er ausgeführt wird
 * @property {string} [type]
 * @property {number} [cellX]
 * @property {number} [cellY]
 */

/** Truppen-IDs beginnen hier, damit sie nie mit Gebäude-IDs verwechselt werden. */
export const FIRST_TROOP_ID = 10000;

/**
 * Erstellt einen Kampf.
 * @param {BattleParams} params
 */
export function createBattle(params) {
  const mode = params.mode;
  const seconds = params.durationSeconds ?? CONFIG.timers.pvp;
  // Kobold-Dörfer bringen eigene Typen (kobold_*) und beim Rathaus die
  // Basis-HP der Art (b.hp) mit; siehe src/core/kobold.js.
  const state = createBattleState(params.defenderVillage.buildings, { seed: params.seed, firstTroopId: FIRST_TROOP_ID });
  /** @type {Record<string, number>} */
  const reserve = {};
  for (const type of Object.keys(params.attackerArmy.troops).sort()) {
    if (params.attackerArmy.troops[type] > 0) reserve[type] = params.attackerArmy.troops[type];
  }
  return Object.assign(state, {
    mode,
    durationTicks: Math.round(seconds * CONFIG.battle.ticksPerSecond),
    research: { ...(params.attackerResearch ?? {}) },
    koboldLoot: mode === 'kobold' ? { ...(params.koboldLoot ?? { gold: 0, energy: 0 }) } : null,
    reserve,
    /** @type {BattleInput[]} angenommene Eingaben = Replay */
    inputs: [],
    /** @type {BattleInput[]} noch nicht ausgeführt */
    pending: [],
    percent: 0,
    ended: false,
    endReason: '',
    /** @type {import('./battle-result.js').BattleResult | null} */
    result: null,
  });
}

/** @typedef {ReturnType<typeof createBattle>} FullBattle */

/**
 * Darf auf diesem Feld abgesetzt werden?
 * @param {FullBattle} battle
 * @param {number} cellX
 * @param {number} cellY
 * @returns {boolean}
 */
export function canDeployAt(battle, cellX, cellY) {
  return Number.isInteger(cellX) && Number.isInteger(cellY) && inField(cellX, cellY)
    && battle.grid.deployMask()[cellIndex(cellX, cellY)];
}

/**
 * Lehnt eine Eingabe ab (Event mit Grund).
 * @param {FullBattle} battle
 * @param {object} input
 * @param {string} reason
 * @returns {{ok: false, reason: string}}
 */
function reject(battle, input, reason) {
  emit(battle, { t: 'deployRejected', ...input, reason });
  return { ok: false, reason };
}

/**
 * Nimmt einen Absetz-Befehl an (ausgeführt bei tick + Lockstep-Verzögerung).
 * @param {FullBattle} battle
 * @param {{playerId: number, type: string, cellX: number, cellY: number, tick: number}} input
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function queueDeploy(battle, input) {
  if (battle.ended) return reject(battle, input, 'Der Kampf ist vorbei.');
  if (!CONFIG.troops[input.type]) return reject(battle, input, 'Unbekannte Truppe.');
  if (!(battle.reserve[input.type] > 0)) return reject(battle, input, 'Keine Truppen dieser Art mehr.');
  if (!canDeployAt(battle, input.cellX, input.cellY)) return reject(battle, input, 'Hier darf nicht abgesetzt werden.');
  const execTick = input.tick + CONFIG.net.lockstepDelayTicks;
  if (!Number.isInteger(input.tick) || execTick < battle.tick) return reject(battle, input, 'Eingabe kam zu spät.');
  addInput(battle, { kind: 'deploy', playerId: input.playerId, tick: input.tick, execTick,
    type: input.type, cellX: input.cellX, cellY: input.cellY });
  return { ok: true };
}

/**
 * Aufgeben: beendet den Kampf im aktuellen Tick bzw. (Lockstep, 2vs2) erst
 * nach der Verzögerung, damit der Partner es rechtzeitig erfährt.
 * @param {FullBattle} battle
 * @param {number} playerId
 * @param {number} [delay] Ticks bis zur Ausführung
 */
export function surrender(battle, playerId, delay = 0) {
  if (battle.ended) return;
  addInput(battle, { kind: 'surrender', playerId, tick: battle.tick, execTick: battle.tick + delay });
}

/**
 * Eingabe eines Partners übernehmen (Lockstep): ohne erneute Prüfung von
 * Vorrat und Feld – das entscheidet processInputs beim Ausführen für alle
 * Geräte gleich. Zu spät ist sie, wenn ihr Tick schon gerechnet wurde.
 * @param {FullBattle} battle
 * @param {BattleInput} input
 * @returns {{ok: true} | {ok: false, late: boolean, reason: string}}
 */
export function acceptInput(battle, input) {
  if (!Number.isInteger(input.execTick) || !Number.isInteger(input.seq)) return { ok: false, late: false, reason: 'Ungültige Eingabe.' };
  if (battle.ended || input.execTick < battle.tick) return { ok: false, late: true, reason: 'Eingabe kam zu spät.' };
  const full = { ...input };
  battle.inputs.push(full);
  battle.pending.push({ ...full });
  return { ok: true };
}

/**
 * Speichert eine Eingabe mit laufender Nummer pro Spieler.
 * @param {FullBattle} battle
 * @param {Omit<BattleInput, 'seq'>} input
 */
function addInput(battle, input) {
  const seq = battle.inputs.filter((i) => i.playerId === input.playerId).length;
  const full = { ...input, seq };
  battle.inputs.push(full);
  battle.pending.push(full);
}

/**
 * a) Eingaben dieses Ticks, sortiert nach Spieler-ID, dann Reihenfolge.
 * Reicht der Vorrat nicht, geht die Eingabe der kleineren Spieler-ID vor.
 * @param {FullBattle} battle
 */
function processInputs(battle) {
  if (!battle.pending.some((i) => i.execTick <= battle.tick)) return; // meist: nichts fällig, keine neue Liste
  const due = battle.pending.filter((i) => i.execTick <= battle.tick)
    .sort((a, b) => a.playerId - b.playerId || a.seq - b.seq);
  if (due.length === 0) return;
  battle.pending = battle.pending.filter((i) => i.execTick > battle.tick);
  for (const input of due) {
    if (input.kind === 'surrender') {
      battle.ended = true;
      battle.endReason = 'surrender';
      emit(battle, { t: 'surrender', playerId: input.playerId });
      continue;
    }
    const type = /** @type {string} */ (input.type);
    // Prompt 22: auch beim Ausführen prüfen (Replays von fremden Geräten)
    if (!canDeployAt(battle, /** @type {number} */ (input.cellX), /** @type {number} */ (input.cellY))) {
      emit(battle, { t: 'deployRejected', ...input, reason: 'Hier darf nicht abgesetzt werden.' });
      continue;
    }
    if (!Object.hasOwn(battle.reserve, type) || !(battle.reserve[type] > 0)) {
      emit(battle, { t: 'deployRejected', ...input, reason: 'Keine Truppen dieser Art mehr.' });
      continue;
    }
    battle.reserve[type] -= 1;
    const level = battle.research[type] ?? 1;
    const x = /** @type {number} */ (input.cellX) * FP + FP / 2;
    const y = /** @type {number} */ (input.cellY) * FP + FP / 2;
    spawnTroop(battle, type, level, x, y, { team: input.playerId, immediate: true });
  }
}

/**
 * Ein Tick in fester Reihenfolge (SPEC 9).
 * @param {FullBattle} battle
 */
export function step(battle) {
  if (battle.ended) return;
  processInputs(battle); // a
  if (!battle.ended) {
    stepTraps(battle); // b
    updateAllTroops(battle); // c
    updateAllDefenses(battle); // d
    landTroopProjectiles(battle); // e
    landDefenseProjectiles(battle);
    cleanup(battle); // f
  }
  battle.tick += 1;
  checkEnd(battle); // g
}

/**
 * f) Tote Truppen entfernen, zerstörte Gebäude aus dem Raster, Prozent.
 * @param {FullBattle} battle
 */
function cleanup(battle) {
  // entfernte Truppen ohne neue Liste herausnehmen (Reihenfolge bleibt)
  const troops = battle.troops;
  let keep = 0;
  for (let i = 0; i < troops.length; i++) {
    const t = troops[i];
    if (t.state === 'dead') t.state = 'removed';
    if (t.state !== 'removed') troops[keep++] = t;
  }
  troops.length = keep;
  for (const b of battle.buildings) if (!b.alive && !b.isTrap) battle.grid.removeBuilding(b.id);
  battle.percent = computePercent(battle);
}

/**
 * g) Kampfende: Zeit um, 100 %, keine Truppen mehr (Feld, Vorrat,
 * ausstehende Befehle), aufgegeben.
 * @param {FullBattle} battle
 */
function checkEnd(battle) {
  if (!battle.ended) {
    const reserveLeft = Object.keys(battle.reserve).some((k) => battle.reserve[k] > 0);
    const deployPending = battle.pending.some((i) => i.kind === 'deploy');
    if (battle.percent >= CONFIG.battle.stars.fullPercent) battle.endReason = 'complete';
    else if (battle.tick >= battle.durationTicks) battle.endReason = 'time';
    else if (battle.troops.length === 0 && !reserveLeft && !deployPending) battle.endReason = 'noTroops';
    if (battle.endReason) battle.ended = true;
  }
  if (battle.ended && !battle.result) {
    battle.result = buildResult(battle);
    emit(battle, { t: 'end', reason: battle.endReason, stars: battle.result.stars, percent: battle.result.percent });
  }
}

/**
 * Rechnet ohne Grafik bis zum Ende.
 * @param {FullBattle} battle
 * @returns {import('./battle-result.js').BattleResult}
 */
export function runFast(battle) {
  while (!battle.ended) step(battle);
  return /** @type {import('./battle-result.js').BattleResult} */ (battle.result);
}

/**
 * Spielt einen Kampf aus Parametern und Eingaben nach.
 * @param {BattleParams} params
 * @param {BattleInput[]} inputs
 * @returns {import('./battle-result.js').BattleResult}
 */
export function replayBattle(params, inputs) {
  const battle = createBattle(params);
  loadInputs(battle, inputs);
  return runFast(battle);
}

/**
 * Lädt aufgezeichnete Eingaben in einen frischen Kampf (ohne erneute
 * Prüfung beim Einreihen; ausgeführt wird wie live).
 * @param {FullBattle} battle
 * @param {BattleInput[]} inputs
 */
export function loadInputs(battle, inputs) {
  for (const i of inputs) {
    battle.inputs.push({ ...i });
    battle.pending.push({ ...i });
  }
}
