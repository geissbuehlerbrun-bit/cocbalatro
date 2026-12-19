/**
 * Räume und Lobby (Prompt 19, SPEC 11, 12). Arbeitet nur mit NetDb
 * (Firebase oder Speicher-Nachbau).
 *
 *   rooms/{code}/meta     { hostId, mode, lives, tutorial, createdAt, state, seed, version }
 *   rooms/{code}/players  { [uid]: { name, side, slot, connected, lastSeen, color } }
 *
 * Ein Code hat 4 Buchstaben ohne I und O; ob er frei ist, prüft eine
 * Transaktion (zwei Hosts können nie denselben Code bekommen). Räume sind
 * 6 Stunden gültig (CONFIG.net.roomTtlHours, auch in database.rules.json).
 * Beitreten: zuerst den eigenen Eintrag ohne Team schreiben (damit ist man
 * Mitglied und darf lesen), dann einen freien Platz nehmen.
 */
import { CONFIG } from '../config.js';
import { PATHS } from './db.js';

const NET = CONFIG.net;
export const ROOM_TTL_MS = NET.roomTtlHours * 3600 * 1000;

/**
 * @typedef {object} RoomOptions
 * @property {'1v1' | '2v2'} mode
 * @property {number} lives
 * @property {'normal' | 'kurz'} tutorial
 */

/**
 * @typedef {object} PlayerEntry
 * @property {string} name
 * @property {number | null} side   0 = Blau, 1 = Rot, null = noch kein Team
 * @property {number | null} slot
 * @property {boolean} connected
 * @property {number} lastSeen
 * @property {string | null} color
 */

/**
 * Zufälliger Raum-Code.
 * @param {() => number} rand Zufall 0..1 (Bedienung, nicht Spiellogik)
 */
export function randomCode(rand = Math.random) {
  let code = '';
  for (let i = 0; i < NET.roomCodeLength; i++) code += NET.codeLetters[Math.floor(rand() * NET.codeLetters.length)];
  return code;
}

/** Eingabe zu einem gültigen Code machen (gross, nur erlaubte Buchstaben). @param {string} text */
export function normalizeCode(text) {
  return [...text.toUpperCase()].filter((c) => NET.codeLetters.includes(c)).join('').slice(0, NET.roomCodeLength);
}

/** @param {any} meta @param {number} now */
export function isExpired(meta, now) {
  return !meta || typeof meta.createdAt !== 'number' || meta.createdAt < now - ROOM_TTL_MS;
}

/** Match vorbei und Aufräumfrist (cleanupMinutes) um? @param {any} meta @param {number} now */
export function isDone(meta, now) {
  return meta?.state === 'finished' && typeof meta.finishedAt === 'number' && meta.finishedAt < now - NET.cleanupMinutes * 60000;
}

/** Plätze pro Team. @param {string} mode */
export function seatsPerSide(mode) {
  return NET.seatsPerSide[/** @type {'1v1'} */ (mode)] ?? 1;
}

/**
 * Freier Platz, bevorzugt im gewünschten Team.
 * @param {Record<string, PlayerEntry> | null} players
 * @param {string} mode
 * @param {string} uid wer sucht (sein eigener Platz zählt als frei)
 * @param {number | null} [prefer]
 * @returns {{side: number, slot: number} | null}
 */
export function freeSeat(players, mode, uid, prefer = null) {
  const seats = seatsPerSide(mode);
  const taken = new Set(Object.entries(players ?? {})
    .filter(([id, p]) => id !== uid && p.side !== null && p.side !== undefined)
    .map(([, p]) => `${p.side}:${p.slot}`));
  const order = prefer === null ? [0, 1] : [prefer, 1 - prefer];
  // ohne Wunsch: ins kleinere Team
  if (prefer === null) {
    const count = (/** @type {number} */ s) => [...taken].filter((t) => t.startsWith(`${s}:`)).length;
    if (count(1) < count(0)) order.reverse();
  }
  for (const side of order) {
    for (let slot = 0; slot < seats; slot++) if (!taken.has(`${side}:${slot}`)) return { side, slot };
  }
  return null;
}

/**
 * Darf der Host starten? Alle Plätze besetzt und alle verbunden.
 * @param {{meta: any, players: Record<string, PlayerEntry> | null}} room
 */
export function canStart(room) {
  if (!room.meta || room.meta.state !== 'lobby') return false;
  const list = Object.values(room.players ?? {}).filter((p) => p.side === 0 || p.side === 1);
  return list.length === seatsPerSide(room.meta.mode) * 2 && list.every((p) => p.connected);
}

/** @param {string} name */
function cleanName(name) {
  const n = String(name ?? '').trim().slice(0, NET.nameMax);
  return n.length > 0 ? n : 'Spieler';
}

/**
 * Eigener Spieler-Eintrag.
 * @param {import('./db.js').NetDb} db @param {string} name @param {{side: number, slot: number} | null} seat
 */
function entry(db, name, seat) {
  return {
    name: cleanName(name), side: seat ? seat.side : null, slot: seat ? seat.slot : null,
    connected: true, lastSeen: db.serverTimestamp(), color: seat ? NET.sideColors[seat.side] : null,
  };
}

/**
 * Anwesenheit: «verbunden» setzen und beim Abbruch automatisch auf false
 * (onDisconnect, läuft auf dem Server). Nach jedem Wiederverbinden neu.
 * @param {import('./db.js').NetDb} db @param {string} code
 * @returns {() => void} beenden
 */
export function keepPresence(db, code) {
  const path = PATHS.player(code, db.uid);
  return db.onConnected((on) => {
    if (!on) return;
    db.onDisconnect(path).update({ connected: false, lastSeen: db.serverTimestamp() });
    db.update(path, { connected: true, lastSeen: db.serverTimestamp() }).catch(() => {});
  });
}

/**
 * Raum erstellen; der Ersteller ist Host und sitzt bei Blau.
 * @param {import('./db.js').NetDb} db
 * @param {RoomOptions & {name: string}} o
 * @param {() => number} [rand]
 * @returns {Promise<{ok: true, code: string} | {ok: false, reason: string}>}
 */
export async function createRoom(db, o, rand = Math.random) {
  const L = CONFIG.match.lives;
  if (!CONFIG.match.modes.includes(o.mode)) return { ok: false, reason: 'Unbekannter Modus.' };
  if (!(o.lives >= L.min && o.lives <= L.max)) return { ok: false, reason: 'Leben 1–5.' };
  if (!CONFIG.match.tutorialOptions.includes(o.tutorial)) return { ok: false, reason: 'Unbekannte Tutorial-Option.' };
  for (let i = 0; i < NET.createTries; i++) {
    const code = randomCode(rand);
    const now = db.serverNow();
    const room = {
      meta: {
        hostId: db.uid, mode: o.mode, lives: o.lives, tutorial: o.tutorial, createdAt: now,
        state: 'lobby', seed: Math.floor(rand() * 2147483647), version: NET.gameVersion,
      },
      players: { [db.uid]: { ...entry(db, o.name, { side: 0, slot: 0 }), lastSeen: now } },
    };
    // frei = gibt es nicht oder ist abgelaufen (einen besetzten Raum darf
    // Firebase gar nicht lesen lassen: dann schlägt die Transaktion fehl);
    // ein beendeter Raum ist nach cleanupMinutes ebenfalls frei
    const r = await db.transaction(PATHS.room(code), (cur) => (cur && !isExpired(cur.meta, now) && !isDone(cur.meta, now) ? undefined : room))
      .catch(() => ({ committed: false }));
    if (r.committed) return { ok: true, code };
  }
  return { ok: false, reason: 'Kein freier Code gefunden. Nochmals versuchen.' };
}

/**
 * Raum beitreten (oder nach einem Abbruch wieder hinein).
 * @param {import('./db.js').NetDb} db @param {string} code @param {string} name
 * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
 */
export async function joinRoom(db, code, name) {
  const c = normalizeCode(code);
  if (c.length !== NET.roomCodeLength) return { ok: false, reason: `Der Code hat ${NET.roomCodeLength} Buchstaben.` };
  const meta = await db.get(PATHS.meta(c));
  if (!meta) return { ok: false, reason: 'Diesen Raum gibt es nicht.' };
  if (isExpired(meta, db.serverNow())) return { ok: false, reason: 'Dieser Raum ist abgelaufen.' };
  if (meta.version !== NET.gameVersion) return { ok: false, reason: 'Bitte Spiel aktualisieren.', update: true };
  const mine = PATHS.player(c, db.uid);
  // 1. Mitglied werden (ohne Team) – wer schon drin war, behält seinen Platz
  const before = await db.get(mine).catch(() => null);
  if (!before && meta.state !== 'lobby') return { ok: false, reason: 'Das Match läuft schon.' };
  if (before) {
    await db.update(mine, { name: cleanName(name), connected: true, lastSeen: db.serverTimestamp() });
    return { ok: true };
  }
  await db.set(mine, entry(db, name, null));
  // 2. freien Platz nehmen
  const players = await db.get(PATHS.players(c));
  const seat = freeSeat(players, meta.mode, db.uid);
  if (!seat) {
    await db.remove(mine);
    return { ok: false, reason: 'Der Raum ist voll.' };
  }
  await db.update(mine, { side: seat.side, slot: seat.slot, color: NET.sideColors[seat.side] });
  return { ok: true };
}

/**
 * Team wechseln (freier Platz im anderen Team).
 * @param {import('./db.js').NetDb} db @param {string} code @param {number} side
 * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
 */
export async function switchSide(db, code, side) {
  const [meta, players] = await Promise.all([db.get(PATHS.meta(code)), db.get(PATHS.players(code))]);
  if (!meta || meta.state !== 'lobby') return { ok: false, reason: 'Teams nur in der Lobby.' };
  if (players?.[db.uid]?.side === side) return { ok: true };
  const seat = freeSeat(players, meta.mode, db.uid, side);
  if (!seat || seat.side !== side) return { ok: false, reason: 'Dieses Team ist voll.' };
  await db.update(PATHS.player(code, db.uid), { side: seat.side, slot: seat.slot, color: NET.sideColors[seat.side] });
  return { ok: true };
}

/**
 * Raum verlassen. Der Host gibt an den nächsten Spieler ab (SPEC 12);
 * ist niemand mehr da, wird der Raum beendet.
 * @param {import('./db.js').NetDb} db @param {string} code
 */
export async function leaveRoom(db, code) {
  const room = await readRoom(db, code).catch(() => null);
  await db.onDisconnect(PATHS.player(code, db.uid)).cancel();
  if (room?.meta?.hostId === db.uid) {
    const next = Object.keys(room.players ?? {}).filter((id) => id !== db.uid).sort()[0];
    await db.update(PATHS.meta(code), next ? { hostId: next } : { state: 'finished' });
  }
  await db.remove(PATHS.player(code, db.uid));
}

/**
 * Revanche (Prompt 24): Ein beendeter Raum kann nicht wiederverwendet werden
 * (Kampf-Eingaben und Ergebnisse sind in Firebase nur einmal schreibbar).
 * Der Host öffnet darum einen neuen Raum mit denselben Einstellungen und
 * schreibt dessen Code als meta.rematch in den alten; die anderen folgen.
 * @param {import('./db.js').NetDb} db @param {string} oldCode @param {string} name
 * @param {() => number} [rand]
 * @returns {Promise<{ok: true, code: string} | {ok: false, reason: string}>}
 */
export async function createRematch(db, oldCode, name, rand = Math.random) {
  const meta = await db.get(PATHS.meta(oldCode));
  if (!meta) return { ok: false, reason: 'Diesen Raum gibt es nicht mehr.' };
  if (meta.hostId !== db.uid) return { ok: false, reason: 'Nur der Host öffnet die Revanche.' };
  if (meta.rematch) return { ok: true, code: meta.rematch };
  const made = await createRoom(db, { mode: meta.mode, lives: meta.lives, tutorial: meta.tutorial, name }, rand);
  if (!made.ok) return made;
  await db.update(PATHS.meta(oldCode), { rematch: made.code });
  return made;
}

/**
 * Raum lesen: meta und Spieler einzeln (den ganzen Raum darf niemand lesen,
 * siehe database.rules.json).
 * @param {import('./db.js').NetDb} db @param {string} code
 * @returns {Promise<{code: string, meta: any, players: Record<string, PlayerEntry>}>}
 */
export async function readRoom(db, code) {
  const [meta, players] = await Promise.all([db.get(PATHS.meta(code)), db.get(PATHS.players(code))]);
  return { code, meta, players: players ?? {} };
}

/**
 * Host startet. launch schreibt das Match und setzt meta.state = 'playing'
 * (im Spiel: NetMatchHost.start); ohne launch nur meta.state (Tests).
 * @param {import('./db.js').NetDb} db @param {string} code
 * @param {(meta: any, players: Record<string, PlayerEntry>) => Promise<void>} [launch]
 * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
 */
export async function startRoom(db, code, launch) {
  const room = await readRoom(db, code);
  if (!room.meta || room.meta.hostId !== db.uid) return { ok: false, reason: 'Nur der Host kann starten.' };
  if (!canStart(room)) return { ok: false, reason: 'Noch nicht alle Plätze besetzt und verbunden.' };
  if (launch) await launch(room.meta, room.players);
  else await db.update(PATHS.meta(code), { state: 'playing' });
  return { ok: true };
}

/**
 * Raum beobachten (meta + Spieler, zwei Listener).
 * @param {import('./db.js').NetDb} db @param {string} code
 * @param {(room: {code: string, meta: any, players: Record<string, PlayerEntry>}) => void} cb
 */
export function watchRoom(db, code, cb) {
  /** @type {{meta: any, players: any}} */
  const cur = { meta: undefined, players: undefined };
  const emit = () => { if (cur.meta !== undefined && cur.players !== undefined) cb({ code, meta: cur.meta, players: cur.players ?? {} }); };
  const stops = [
    db.onValue(PATHS.meta(code), (v) => { cur.meta = v; emit(); }),
    db.onValue(PATHS.players(code), (v) => { cur.players = v; emit(); }),
  ];
  return () => { for (const s of stops) s(); };
}

/** @type {Map<string, ReturnType<typeof setTimeout>>} geplante Löschungen */
const cleanups = new Map();

/**
 * Raum cleanupMinutes nach dem Match-Ende löschen (Prompt 22). Läuft weiter,
 * auch wenn die Szene wechselt, solange die Seite offen ist.
 * @param {import('./db.js').NetDb} db @param {string} code @param {number} finishedAt Server-Zeit
 */
export function cleanupLater(db, code, finishedAt) {
  if (cleanups.has(code)) return;
  const ms = Math.max(0, finishedAt + NET.cleanupMinutes * 60000 - db.serverNow());
  const timer = setTimeout(() => {
    cleanups.delete(code);
    removeIfDone(db, code).catch(() => {});
  }, ms);
  /** @type {any} */ (timer).unref?.(); // Node-Tests nicht aufhalten
  cleanups.set(code, timer);
}

/**
 * Raum löschen, falls dieser Spieler Host ist und der Raum abgelaufen oder
 * seit cleanupMinutes beendet ist.
 * @param {import('./db.js').NetDb} db @param {string} code
 * @returns {Promise<boolean>} gelöscht?
 */
export async function removeIfDone(db, code) {
  const meta = await db.get(PATHS.meta(code)).catch(() => null);
  if (!meta || meta.hostId !== db.uid) return false;
  const now = db.serverNow();
  if (!isDone(meta, now + 1000) && !isExpired(meta, now)) return false;
  await db.remove(PATHS.room(code));
  return true;
}

/**
 * Alte eigene Räume aufräumen (beim Erstellen eines neuen Raums).
 * @param {import('./db.js').NetDb} db @param {string[]} codes früher erstellte Räume
 * @returns {Promise<string[]>} Codes, die noch nicht weg sind
 */
export async function cleanupRooms(db, codes) {
  /** @type {string[]} */
  const keep = [];
  for (const code of codes) {
    const meta = await db.get(PATHS.meta(code)).catch(() => null);
    if (!meta || meta.hostId !== db.uid) continue; // weg oder inzwischen Host eines anderen
    if (!(await removeIfDone(db, code).catch(() => false))) keep.push(code);
  }
  return keep;
}

/** Gespeicherter Spielername. @param {Storage | null} store */
export function loadName(store) {
  try {
    return store?.getItem('koboldRaid.name') ?? '';
  } catch {
    return '';
  }
}

/** @param {Storage | null} store @param {string} name */
export function saveName(store, name) {
  try {
    store?.setItem('koboldRaid.name', cleanName(name));
  } catch {
    // ignorieren
  }
}
