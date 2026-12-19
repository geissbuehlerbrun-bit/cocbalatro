/**
 * Gemeinsame Bausteine von Host und Client im Netz-Match (Prompt 20):
 * Match-Zustand ↔ Firebase-Daten, Kampf-Schlüssel und -Parameter, Uhr.
 *
 * Datenmodell (rooms/{code}/…):
 *   match/public    {phase, ante, phaseEndsAt, startAt, state}  – alle Mitglieder
 *   match/sides/{s} {state, acks}                                – nur Seite s (bis PvP)
 * «state» ist der Zustand als JSON-Text: Firebase löscht leere Objekte und
 * Listen, JSON-Text kommt dagegen genau so zurück, wie er geschrieben wurde.
 * public.state = Match ohne Dörfer/Armeen und ohne Snapshots; dafür
 * «sidesPublic» mit Leben, Sternen und Verlauf beider Seiten.
 *
 * Uhr: Match-Tick t entspricht der Server-Zeit startAt + t × 100 ms. Zu
 * Beginn jeder Kampfphase verschiebt der Host startAt um den Vorlauf
 * (Zwischenkarte + Countdown) – die Match-Uhr steht so lange still, wie im
 * Einzelspieler während des Kampfs.
 */
import { CONFIG } from '../config.js';
import { buildKoboldVillage, koboldLoot } from '../core/kobold.js';
import { raidSeconds } from '../core/match-phases.js';
import { validInput } from './validate.js';

const MS_PER_TICK = 1000 / CONFIG.battle.ticksPerSecond;

/** Spieler-ID im Match für Seite und Platz (1, 2 = Blau; 3, 4 = Rot). @param {number} side @param {number} slot */
export function playerIdFor(side, slot) {
  return side * 2 + slot + 1;
}

/** Art des Kampfs in einer Phase. @param {string} phase @returns {'lager' | 'festung' | 'pvp' | null} */
export function battleKind(phase) {
  if (phase === 'raidLager') return 'lager';
  if (phase === 'raidFestung') return 'festung';
  if (phase === 'pvp') return 'pvp';
  return null;
}

/** Schlüssel eines Kampfs: «3_lager_0». @param {number} ante @param {string} kind @param {number} side */
export function battleKey(ante, kind, side) {
  return `${ante}_${kind}_${side}`;
}

/**
 * Seed eines Kampfs (gleich wie im Einzelspieler-Controller).
 * @param {number} seed @param {number} ante @param {number} side @param {string} kind
 */
export function battleSeed(seed, ante, side, kind) {
  const extra = kind === 'lager' ? 0 : kind === 'festung' ? 3 : 11;
  return (seed * 131 + ante * 17 + side * 7 + extra) >>> 0;
}

/**
 * Parameter eines Kobold-Raids einer Seite.
 * @param {{seed: number, ante: number, tutorialMode: string, koboldLayouts: {lager: string, festung: string}}} m
 * @param {{army: any, village: {research: any}}} side Armee und Forschung zu Beginn des Raids
 * @param {number} sideId
 * @param {'lager' | 'festung'} kind
 * @returns {import('../core/battle.js').BattleParams}
 */
export function raidParams(m, side, sideId, kind) {
  return {
    defenderVillage: buildKoboldVillage(kind, m.koboldLayouts[kind], m.ante),
    attackerArmy: side.army, attackerResearch: side.village.research,
    seed: battleSeed(m.seed, m.ante, sideId, kind), mode: 'kobold',
    koboldLoot: koboldLoot(kind, m.ante), durationSeconds: raidSeconds(kind, m.ante, m.tutorialMode),
  };
}

/**
 * Parameter des PvP-Angriffs von sideId auf das Snapshot-Dorf der Gegenseite.
 * @param {{seed: number, ante: number}} m
 * @param {{village: any, army: any}} attacker Snapshot der angreifenden Seite
 * @param {{village: any}} defender Snapshot der Gegenseite
 * @param {number} sideId
 * @returns {import('../core/battle.js').BattleParams}
 */
export function pvpParams(m, attacker, defender, sideId) {
  return {
    defenderVillage: defender.village, attackerArmy: attacker.army, attackerResearch: attacker.village.research,
    seed: battleSeed(m.seed, m.ante, sideId, 'pvp'), mode: 'pvp', durationSeconds: CONFIG.timers.pvp,
  };
}

/**
 * Öffentlicher Teil eines Matches.
 * @param {any} match @param {number} startAt
 */
export function encodePublic(match, startAt) {
  const { sides, snapshots: _snapshots, ...rest } = match;
  const sidesPublic = sides.map((/** @type {any} */ s) => ({
    sideId: s.sideId, players: s.players, lives: s.lives, pvpStarsTotal: s.pvpStarsTotal,
    pvpPercentTotal: s.pvpPercentTotal, history: s.history, ready: s.ready,
  }));
  return {
    phase: match.phase, ante: match.ante, startAt,
    phaseEndsAt: match.phaseEndsAtTick === null ? 0 : endsAtMs(startAt, match.phaseEndsAtTick),
    state: JSON.stringify({ ...rest, sidesPublic }),
  };
}

/** @param {any} side @param {Record<string, string>} acks */
export function encodeSide(side, acks) {
  return { state: JSON.stringify(side), acks: { ...acks } };
}

/** JSON-Text sicher lesen. @param {any} record */
export function decodeState(record) {
  if (!record || typeof record.state !== 'string') return null;
  try {
    return JSON.parse(record.state);
  } catch {
    return null;
  }
}

/**
 * Ganzes Match aus öffentlichem Teil und allen Seiten (Host, auch nach Neuladen).
 * @param {any} pub entschlüsselter public.state
 * @param {any[]} sides entschlüsselte Seiten
 * @param {Record<string, any> | null} snapshots
 */
export function joinMatch(pub, sides, snapshots) {
  const { sidesPublic: _sp, ...rest } = pub;
  return { ...rest, sides: sides.map((s) => JSON.parse(JSON.stringify(s))), snapshots };
}

/**
 * Match aus Sicht eines Clients: eigene Seite vollständig, die Gegenseite
 * nur mit ihren öffentlichen Zahlen (leeres Dorf, keine Armee).
 * @param {any} pub entschlüsselter public.state
 * @param {any} own eigene Seite
 * @param {number} mySide
 */
export function viewMatch(pub, own, mySide) {
  const { sidesPublic, ...rest } = pub;
  const sides = sidesPublic.map((/** @type {any} */ sp) => (sp.sideId === mySide && own ? JSON.parse(JSON.stringify(own)) : {
    ...sp, village: { version: 1, townHallLevel: 1, buildings: [], gold: 0, energy: 0, research: {}, nextBuildingId: 1 }, army: { troops: {} },
    tutorial: { kanone: true, upgrade: true, troops: true, trained: 0, kanoneId: null },
    ready: { ...(sp.ready ?? {}) }, history: [...(sp.history ?? [])],
  }));
  return { ...rest, sides, snapshots: null };
}

/** Match-Tick zur Server-Zeit. @param {number} startAt @param {number} now */
export function tickAt(startAt, now) {
  return Math.max(0, Math.floor((now - startAt) / MS_PER_TICK));
}

/** Server-Zeit eines Match-Ticks. @param {number} startAt @param {number} tick */
export function endsAtMs(startAt, tick) {
  return startAt + tick * MS_PER_TICK;
}

/** Vorlauf einer Kampfphase in ms. */
export function battleLeadMs() {
  return CONFIG.net.battleLeadSeconds * 1000;
}

/**
 * Eingabe für Firebase (ohne undefined, das Firebase ablehnt).
 * @param {import('../core/battle.js').BattleInput} i @param {string} uid
 */
export function encodeInput(i, uid) {
  /** @type {Record<string, any>} */
  const out = { uid, kind: i.kind, playerId: i.playerId, seq: i.seq, tick: i.tick, execTick: i.execTick };
  if (i.kind === 'deploy') Object.assign(out, { type: i.type, cellX: i.cellX, cellY: i.cellY });
  return out;
}

/**
 * Eingaben aus Firebase (Objekt mit push-Schlüsseln) in Reihenfolge, ohne
 * Herzschläge (kind 'clock'), ohne Eingaben, die beim Partner zu spät
 * ankamen (skip: deren push-Schlüssel), und (Prompt 22) ohne
 *   - ungültige Einträge (validate.js),
 *   - Befehle getrennter Spieler nach ihrem letzten Schlüssel (dropped),
 *   - Befehle mit fremder Spieler-ID (playerOf: uid → playerId).
 * @param {Record<string, any> | null} raw
 * @param {Set<string> | Record<string, any> | null} [skip]
 * @param {{dropped?: Record<string, {key: string}> | null, playerOf?: Record<string, number> | null}} [o]
 * @returns {import('../core/battle.js').BattleInput[]}
 */
export function decodeInputs(raw, skip = null, o = {}) {
  const late = skip instanceof Set ? skip : new Set(Object.keys(skip ?? {}));
  const all = /** @type {Record<string, any>} */ (raw ?? {});
  return Object.keys(all).sort().filter((k) => !late.has(k) && counts(k, all[k], o)).map((k) => decodeInput(all[k]))
    .filter((i) => i !== null);
}

/**
 * Zählt dieser Eintrag (getrennt? fremde Spieler-ID)?
 * @param {string} k @param {any} v
 * @param {{dropped?: Record<string, {key: string}> | null, playerOf?: Record<string, number> | null}} o
 */
export function counts(k, v, o) {
  const drop = o.dropped?.[v?.uid];
  if (drop && k > String(drop.key ?? '')) return false;
  if (o.playerOf && o.playerOf[v?.uid] !== v?.playerId) return false;
  return true;
}

/**
 * Eine Eingabe aus Firebase (null bei Herzschlag oder Unsinn).
 * @param {any} v
 * @returns {import('../core/battle.js').BattleInput | null}
 */
export function decodeInput(v) {
  if (!validInput(v)) return null;
  /** @type {any} */
  const i = { kind: v.kind, playerId: v.playerId, seq: v.seq, tick: v.tick, execTick: v.execTick };
  if (v.kind === 'deploy') Object.assign(i, { type: v.type, cellX: v.cellX, cellY: v.cellY });
  return i;
}

/**
 * Letzter Eintrag (Schlüssel und Tick) eines Spielers in einer Eingabe-Liste
 * (für battles/{key}/dropped).
 * @param {Record<string, any> | null} raw @param {string} uid
 * @returns {{key: string, tick: number}}
 */
export function lastEntryOf(raw, uid) {
  let key = '';
  let tick = 0;
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (v?.uid !== uid || k <= key) continue;
    key = k;
    tick = Number.isInteger(v.tick) ? v.tick : tick;
  }
  return { key, tick };
}

/** Herzschlag für dieselbe Liste wie die Eingaben. @param {number} tick @param {number} playerId @param {string} uid */
export function encodeClock(tick, playerId, uid) {
  return { uid, kind: 'clock', playerId, tick };
}

/**
 * Ergebnis für Firebase (pro Spieler).
 * @param {any} result @param {number} inputCount eigene Eingaben
 * @param {number[]} [hashes] Zustands-Prüfsummen alle hashEveryTicks Ticks
 */
export function encodeResult(result, inputCount, hashes = []) {
  return {
    stars: result.stars, percent: result.percent, ticks: result.ticksUsed, checksum: result.checksum,
    loot: { gold: result.loot?.gold ?? 0, energy: result.loot?.energy ?? 0 }, inputCount, hashes: JSON.stringify(hashes),
  };
}

/**
 * Erster Tick, an dem zwei Prüfsummen-Listen abweichen (null = gleich).
 * Liste i gehört zu Tick (i + 1) × hashEveryTicks.
 * @param {number[]} a @param {number[]} b
 * @returns {{from: number, to: number} | null} Desync zwischen diesen Ticks
 */
export function firstDesync(a, b) {
  const every = CONFIG.net.hashEveryTicks;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return { from: i * every, to: (i + 1) * every };
  return null;
}

/** Prüfsummen aus einem gemeldeten Ergebnis. @param {any} reported @returns {number[]} */
export function decodeHashes(reported) {
  try {
    const h = JSON.parse(reported?.hashes ?? '[]');
    return Array.isArray(h) ? h.filter((x) => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}
