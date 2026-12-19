/**
 * Replays im Gerät (Prompt 24): Pro Match alle Kämpfe als Erstellungs-
 * Parameter + Eingaben (kein Bild, kein Zustand – der Kampf wird beim
 * Abspielen deterministisch neu gerechnet). Die letzten
 * CONFIG.menus.replayMatches Matches bleiben, ältere fallen weg.
 * Gespeichert wird nach jedem Kampf (auch ein abgebrochenes Match bleibt).
 *
 * Kompakt: Gebäude als [id, type, level, x, y, hp?, powerPct?],
 * Eingaben als [kind, playerId, seq, tick, execTick, type?, x?, y?].
 */
import { CONFIG } from '../config.js';
import { splitKoboldLoot } from '../core/economy.js';

export const REPLAY_KEY = 'koboldRaid.replays.v1';
const VERSION = 1;

/**
 * @typedef {object} ReplayBattle
 * @property {'lager' | 'festung' | 'pvp' | 'pvpOpp' | 'kampf'} kind
 * @property {number} ante
 * @property {string} title
 * @property {any} p   kompakte Parameter (packParams)
 * @property {any[]} i kompakte Eingaben (packInputs)
 * @property {number} stars
 * @property {number} percent
 * @property {number} [check] Prüfsumme des Originals
 */

/**
 * @typedef {object} ReplayMatch
 * @property {string} id
 * @property {number} at Zeitpunkt (ms seit 1970)
 * @property {'single' | 'net'} mode
 * @property {string} opponent
 * @property {'win' | 'loss' | 'draw' | 'open'} outcome
 * @property {ReplayBattle[]} battles
 */

// --- Packen ---

/** @param {any} b Gebäude */
function packBuilding(b) {
  const a = [b.id, b.type, b.level ?? 1, b.x, b.y];
  if (b.hp !== undefined || b.powerPct !== undefined) a.push(b.hp ?? 0, b.powerPct ?? 100);
  return a;
}

/** @param {any[]} a */
function unpackBuilding(a) {
  /** @type {any} */
  const b = { id: a[0], type: a[1], level: a[2], x: a[3], y: a[4] };
  if (a.length > 5) {
    if (a[5]) b.hp = a[5];
    if (a[6] !== 100) b.powerPct = a[6];
  }
  return b;
}

/**
 * Kampf-Parameter → kompakt.
 * @param {import('../core/battle.js').BattleParams} params
 */
export function packParams(params) {
  /** @type {any} */
  const p = {
    b: params.defenderVillage.buildings.filter((b) => /** @type {any} */ (b).x !== null && /** @type {any} */ (b).y !== null).map(packBuilding),
    a: params.attackerArmy.troops,
    s: params.seed,
    m: params.mode,
  };
  if (params.attackerResearch && Object.keys(params.attackerResearch).length) p.r = params.attackerResearch;
  if (params.durationSeconds) p.d = params.durationSeconds;
  if (params.koboldLoot) p.l = { gold: params.koboldLoot.gold, energy: params.koboldLoot.energy };
  return p;
}

/**
 * Kompakt → Kampf-Parameter.
 * @param {any} p
 * @returns {import('../core/battle.js').BattleParams}
 */
export function unpackParams(p) {
  /** @type {any} */
  const params = {
    defenderVillage: { buildings: p.b.map(unpackBuilding) },
    attackerArmy: { troops: { ...p.a } },
    seed: p.s,
    mode: p.m,
  };
  if (p.r) params.attackerResearch = { ...p.r };
  if (p.d) params.durationSeconds = p.d;
  if (p.l) params.koboldLoot = { gold: p.l.gold, energy: p.l.energy, ...splitKoboldLoot(p.l) };
  return params;
}

/** @param {import('../core/battle.js').BattleInput[]} inputs */
export function packInputs(inputs) {
  return inputs.filter((i) => i.kind === 'deploy' || i.kind === 'surrender').map((i) => (i.kind === 'deploy'
    ? [0, i.playerId, i.seq, i.tick, i.execTick, i.type, i.cellX, i.cellY]
    : [1, i.playerId, i.seq, i.tick, i.execTick]));
}

/** @param {any[]} list @returns {import('../core/battle.js').BattleInput[]} */
export function unpackInputs(list) {
  return list.map((a) => (a[0] === 0
    ? { kind: 'deploy', playerId: a[1], seq: a[2], tick: a[3], execTick: a[4], type: a[5], cellX: a[6], cellY: a[7] }
    : { kind: 'surrender', playerId: a[1], seq: a[2], tick: a[3], execTick: a[4] }));
}

/**
 * Aufgezeichneten Kampf in einen Replay-Eintrag verwandeln.
 * @param {{kind: ReplayBattle['kind'], ante: number, title: string, params: any, inputs: any[], result?: any}} r
 * @returns {ReplayBattle}
 */
export function makeReplayBattle(r) {
  return {
    kind: r.kind, ante: r.ante, title: r.title, p: packParams(r.params), i: packInputs(r.inputs ?? []),
    stars: r.result?.stars ?? 0, percent: r.result?.percent ?? 0, check: r.result?.checksum,
  };
}

// --- Speicher ---

/** @param {Storage | null} store @returns {ReplayMatch[]} neueste zuerst */
export function loadReplays(store) {
  try {
    const v = JSON.parse(store?.getItem(REPLAY_KEY) ?? 'null');
    if (!v || v.version !== VERSION || !Array.isArray(v.matches)) return [];
    return v.matches.filter((m) => m && Array.isArray(m.battles));
  } catch {
    return [];
  }
}

/**
 * Liste speichern; passt sie nicht in den Speicher, fallen die ältesten weg.
 * @param {Storage | null} store @param {ReplayMatch[]} matches
 * @returns {boolean}
 */
export function saveReplays(store, matches) {
  let list = matches.slice(0, CONFIG.menus.replayMatches);
  while (list.length > 0) {
    try {
      store?.setItem(REPLAY_KEY, JSON.stringify({ version: VERSION, matches: list }));
      return true;
    } catch {
      list = list.slice(0, -1); // Speicher voll: ältestes Match opfern
    }
  }
  return false;
}

/** @param {Storage | null} store @param {string} id */
export function removeReplay(store, id) {
  saveReplays(store, loadReplays(store).filter((m) => m.id !== id));
}

/**
 * Nimmt die Kämpfe eines laufenden Matches auf und speichert nach jedem.
 */
export class ReplayRecorder {
  /**
   * @param {Storage | null} store
   * @param {{mode: 'single' | 'net', opponent: string}} meta
   * @param {() => number} [clock] ms seit 1970 (nur für die Anzeige)
   */
  constructor(store, meta, clock = () => Date.now()) {
    this.store = store;
    const at = clock();
    /** @type {ReplayMatch} */
    this.match = { id: `${at.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, at, mode: meta.mode,
      opponent: meta.opponent, outcome: 'open', battles: [] };
  }

  /** @param {Parameters<typeof makeReplayBattle>[0]} r */
  add(r) {
    if (!r.params || !r.inputs) return;
    this.match.battles.push(makeReplayBattle(r));
    this.save();
  }

  /** @param {'win' | 'loss' | 'draw'} outcome */
  finish(outcome) {
    this.match.outcome = outcome;
    this.save();
  }

  save() {
    if (this.match.battles.length === 0) return;
    const rest = loadReplays(this.store).filter((m) => m.id !== this.match.id);
    saveReplays(this.store, [this.match, ...rest]);
  }
}

/** @param {unknown} v @param {number} max */
function intIn(v, max) {
  return Number.isInteger(v) && /** @type {number} */ (v) >= 0 && /** @type {number} */ (v) <= max;
}

/**
 * Prüft einen Replay-Eintrag aus fremder Quelle (Teilen-Link): nur bekannte
 * Gebäude und Truppen, Zahlen in vernünftigen Grenzen. Erst danach abspielen.
 * @param {any} r
 * @returns {boolean}
 */
export function validReplayBattle(r) {
  try {
    const p = r?.p;
    if (!p || !Array.isArray(p.b) || p.b.length > 400 || !Array.isArray(r.i) || r.i.length > 4000) return false;
    if (p.m !== 'kobold' && p.m !== 'pvp') return false;
    if (!intIn(p.s, 2 ** 32) || (p.d !== undefined && !intIn(p.d, 600))) return false;
    const ids = new Set();
    for (const b of p.b) {
      if (!Array.isArray(b) || !intIn(b[0], 1e6) || ids.has(b[0]) || !CONFIG.buildings[b[1]] || !intIn(b[2], 10)) return false;
      if (!intIn(b[3], 40) || !intIn(b[4], 40)) return false;
      if (b.length > 5 && (!intIn(b[5], 1e6) || !intIn(b[6], 1000))) return false;
      ids.add(b[0]);
    }
    if (!p.a || typeof p.a !== 'object') return false;
    for (const [type, n] of Object.entries(p.a)) if (!CONFIG.troops[type]?.trainable || !intIn(n, 500)) return false;
    for (const [type, lvl] of Object.entries(p.r ?? {})) if (!CONFIG.troops[type] || !intIn(lvl, 10)) return false;
    if (p.l && (!intIn(p.l.gold, 1e7) || !intIn(p.l.energy, 1e7))) return false;
    for (const i of r.i) {
      if (!Array.isArray(i) || (i[0] !== 0 && i[0] !== 1) || !intIn(i[1], 100) || !intIn(i[2], 1e5) || !intIn(i[3], 1e5) || !intIn(i[4], 1e5)) return false;
      if (i[0] === 0 && (!CONFIG.troops[i[5]] || !intIn(i[6], 40) || !intIn(i[7], 40))) return false;
    }
    return true;
  } catch {
    return false;
  }
}
