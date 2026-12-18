/**
 * Tests für den Multiplayer-Unterbau (Prompt 19) mit dem Speicher-Nachbau
 * der Datenbank: Codes, Transaktion, Beitreten, Teams, Anwesenheit
 * (onDisconnect), Host-Wechsel, Ablauf nach 6 Stunden, Server-Zeit,
 * Regeln-Datei und Fake-Spieler.
 * Aufruf: npm test
 */
import { readFileSync } from 'node:fs';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { MemoryHub } from '../src/net/memory-db.js';
import { PATHS } from '../src/net/db.js';
import {
  ROOM_TTL_MS, canStart, createRoom, freeSeat, joinRoom, keepPresence, leaveRoom, normalizeCode,
  randomCode, startRoom, switchSide,
} from '../src/net/room.js';
import { secondsLeft, endsAtIn } from '../src/net/server-time.js';
import { FakePlayers } from '../src/net/fake-players.js';
import { BotRunner } from '../src/ui/bot-runner.js';
import { fakeCount } from '../src/net/net.js';
import { TileKeypad } from '../src/ui/lobby-keypad.js';
import { seatTable } from '../src/ui/lobby-room.js';

console.log('src/net Multiplayer-Unterbau – Tests');

const tests = [];
/** Async-Tests nacheinander. @param {string} name @param {() => Promise<void>} fn */
function atest(name, fn) {
  tests.push([name, fn]);
}

/** Zufall mit Startwert (nur für Tests). @param {number} seed */
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

test('Codes: 4 Buchstaben ohne I und O, Eingabe wird bereinigt', () => {
  const rand = seeded(1);
  for (let i = 0; i < 200; i++) {
    const c = randomCode(rand);
    assert(/^[A-Z]{4}$/.test(c) && !/[IO]/.test(c), `Code ${c}`);
  }
  assertEqual(normalizeCode('ab-c1o d'), 'ABCD', 'bereinigt');
  assertEqual(CONFIG.net.codeLetters.length, 24, '24 Buchstaben');
});

test('Freie Plätze: kleineres Team, Wunschteam, voll', () => {
  const p = (side, slot) => ({ name: 'x', side, slot, connected: true, lastSeen: 0, color: null });
  assertEqual(JSON.stringify(freeSeat({ a: p(0, 0) }, '1v1', 'b')), '{"side":1,"slot":0}', '1vs1 zweiter Spieler → Rot');
  assertEqual(freeSeat({ a: p(0, 0), b: p(1, 0) }, '1v1', 'c'), null, '1vs1 voll');
  assertEqual(JSON.stringify(freeSeat({ a: p(0, 0), b: p(1, 0) }, '2v2', 'c', 0)), '{"side":0,"slot":1}', 'Wunschteam');
  assertEqual(JSON.stringify(freeSeat({ a: p(0, 0) }, '1v1', 'a', 1)), '{"side":1,"slot":0}', 'eigener Platz zählt als frei');
});

atest('Raum erstellen: Transaktion vergibt jeden Code nur einmal', async () => {
  const hub = new MemoryHub();
  const a = hub.client('A');
  const b = hub.client('B');
  // B soll denselben ersten Code ziehen wie A: gleicher Zufall
  const r1 = await createRoom(a, { mode: '1v1', lives: 3, tutorial: 'normal', name: 'Anna' }, seeded(7));
  const r2 = await createRoom(b, { mode: '1v1', lives: 3, tutorial: 'normal', name: 'Ben' }, seeded(7));
  assert(r1.ok && r2.ok, 'beide erstellt');
  assert(r1.code !== r2.code, `verschiedene Codes ${r1.code}/${r2.code}`);
  const meta = hub.read(PATHS.meta(r1.code));
  assertEqual(meta.hostId, 'A', 'Host');
  assertEqual(meta.state, 'lobby', 'Lobby');
  assertEqual(meta.version, CONFIG.net.gameVersion, 'Version');
  assertEqual(hub.read(PATHS.player(r1.code, 'A')).side, 0, 'Host bei Blau');
  assert(!(await createRoom(a, { mode: '3v3', lives: 3, tutorial: 'normal', name: 'x' })).ok, 'Modus geprüft');
});

atest('Beitreten, Team wechseln, Starten erst wenn alle verbunden', async () => {
  const hub = new MemoryHub();
  const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map((u) => hub.client(u));
  const { code } = /** @type {any} */ (await createRoom(a, { mode: '2v2', lives: 2, tutorial: 'kurz', name: 'Anna' }, seeded(3)));
  assert(!(await joinRoom(b, 'ZZZZ', 'Ben')).ok, 'falscher Code');
  for (const [db, n] of [[b, 'Ben'], [c, 'Cleo'], [d, 'Dario']]) assert((await joinRoom(db, code.toLowerCase(), n)).ok, `${n} drin`);
  const players = hub.read(PATHS.players(code));
  const sides = Object.values(players).map((p) => p.side).sort().join('');
  assertEqual(sides, '0011', 'zwei pro Team');
  const full = await joinRoom(e, code, 'Eva');
  assert(!full.ok && full.reason.includes('voll'), 'fünfter: voll');
  assertEqual(hub.read(PATHS.player(code, 'E')), null, 'Eintrag wieder weg');
  const room = () => ({ meta: hub.read(PATHS.meta(code)), players: hub.read(PATHS.players(code)) });
  assert(canStart(room()), 'alle da');
  // Team wechseln geht nur, wenn dort Platz ist
  const bSide = hub.read(PATHS.player(code, 'B')).side;
  assert(!(await switchSide(b, code, 1 - bSide)).ok, 'anderes Team voll');
  await leaveRoom(d, code);
  assert(!canStart(room()), 'einer fehlt');
  assert((await switchSide(b, code, hub.read(PATHS.players(code)).A.side === bSide ? 1 - bSide : bSide)).ok, 'wechseln');
  assert((await joinRoom(d, code, 'Dario')).ok, 'wieder drin');
  assert(!(await startRoom(b, code)).ok, 'nur Host startet');
  assert((await startRoom(a, code)).ok, 'Host startet');
  assertEqual(hub.read(PATHS.meta(code)).state, 'playing', 'läuft');
  assert(!(await joinRoom(e, code, 'Eva')).ok, 'läuft schon');
});

atest('Anwesenheit: onDisconnect macht den Punkt grau, Wiederverbinden grün', async () => {
  const hub = new MemoryHub();
  const a = hub.client('A');
  const b = hub.client('B');
  const { code } = /** @type {any} */ (await createRoom(a, { mode: '1v1', lives: 3, tutorial: 'normal', name: 'A' }));
  await joinRoom(b, code, 'B');
  const stop = keepPresence(b, code);
  b.goOffline();
  assertEqual(hub.read(PATHS.player(code, 'B')).connected, false, 'grau');
  assert(!canStart({ meta: hub.read(PATHS.meta(code)), players: hub.read(PATHS.players(code)) }), 'Start gesperrt');
  b.goOnline();
  assertEqual(hub.read(PATHS.player(code, 'B')).connected, true, 'grün');
  stop();
});

atest('Host verlässt die Lobby: der nächste wird Host; Ablauf nach 6 h', async () => {
  let now = 1_000_000;
  const hub = new MemoryHub({ now: () => now });
  const a = hub.client('A');
  const b = hub.client('B');
  const { code } = /** @type {any} */ (await createRoom(a, { mode: '1v1', lives: 3, tutorial: 'normal', name: 'A' }, seeded(5)));
  await joinRoom(b, code, 'B');
  await leaveRoom(a, code);
  assertEqual(hub.read(PATHS.meta(code)).hostId, 'B', 'Host-Wechsel');
  now += ROOM_TTL_MS + 1;
  const c = hub.client('C');
  const late = await joinRoom(c, code, 'C');
  assert(!late.ok && late.reason.includes('abgelaufen'), 'abgelaufen');
  const again = await createRoom(c, { mode: '1v1', lives: 3, tutorial: 'normal', name: 'C' }, seeded(5));
  assert(again.ok && again.code === code, 'abgelaufener Code wird wieder frei');
  assertEqual(hub.read(PATHS.meta(code)).hostId, 'C', 'neuer Raum');
  assertEqual(hub.read(PATHS.player(code, 'B')), null, 'alte Spieler weg');
});

atest('Server-Zeit: alle rechnen mit derselben Uhr', async () => {
  const hub = new MemoryHub({ now: () => 50_000 });
  const a = hub.client('A');
  const end = endsAtIn(a, 30);
  assertEqual(secondsLeft(a, end), 30, 'Restzeit');
  assertEqual(secondsLeft(a, end - 29_500), 1, 'aufrunden');
  assertEqual(secondsLeft(a, null), 0, 'ohne Zeit');
  const keys = [];
  for (let i = 0; i < 5; i++) keys.push(await a.push('x', i));
  assertEqual([...keys].sort().join(), keys.join(), 'push-Schlüssel zeitlich sortiert');
  const seen = [];
  a.onChildAdded('x', (k, v) => seen.push(v));
  assertEqual(seen.join(), '0,1,2,3,4', 'onChildAdded in Reihenfolge');
});

atest('Fake-Spieler füllen den Raum und lassen sich trennen', async () => {
  const hub = new MemoryHub();
  const a = hub.client('A');
  const { code } = /** @type {any} */ (await createRoom(a, { mode: '2v2', lives: 3, tutorial: 'normal', name: 'A' }));
  const fakes = new FakePlayers(3, async (i) => new BotRunner(hub.client(`fake-${i}`)), 0);
  await fakes.follow(code);
  const room = () => ({ meta: hub.read(PATHS.meta(code)), players: hub.read(PATHS.players(code)) });
  assert(canStart(room()), 'voll und verbunden');
  fakes.toggle('fake-1');
  assert(!canStart(room()), 'Bot getrennt');
  fakes.toggle('fake-1');
  assert(canStart(room()), 'Bot wieder da');
  await fakes.leave();
  assertEqual(Object.keys(room().players).join(), 'A', 'Bots weg');
  assertEqual(fakeCount('?fake=2'), 2, '?fake=2');
  assertEqual(fakeCount('?fake=9'), CONFIG.net.fakeMax, 'begrenzt');
  assertEqual(fakeCount(''), 0, 'ohne');
});

test('database.rules.json: gültiges JSON mit den wichtigen Regeln', () => {
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;
  const room = rules.rooms.$code;
  const ttl = String(CONFIG.net.roomTtlHours * 3600 * 1000);
  assert(!room['.read'].includes('players/') && room['.read'].includes(ttl), 'ganzer Raum nur frei/abgelaufen lesbar, 6 h');
  assert(room.players['.read'].includes('players/') && room.match.public['.read'].includes('players/'), 'Teile nur für Mitglieder');
  assert(room.match.sides.$side['.read'].includes("=== 'pvp'"), 'Gegenseite erst ab PvP');
  assert(!('.read' in room.match), 'kein Leserecht auf ganz match (würde vererbt)');
  assert(room.meta['.write'].includes('hostId'), 'meta nur Host');
  assert(room.match['.write'].includes('hostId'), 'match nur Host');
  assert(room.players.$uid['.write'].includes('$uid === auth.uid'), 'nur eigener Eintrag');
  assert(room.actions.$id['.write'].includes("child('uid').val() === auth.uid") || room.actions.$id['.validate'].includes('auth.uid'), 'actions eigene uid');
  assert(JSON.stringify(room.battles).includes('auth.uid'), 'inputs eigene uid');
});

test('Kachel-Tastatur: Name mit Gross-/Kleinschreibung, Code meldet sich bei 4 Zeichen', () => {
  let done = '';
  const name = new TileKeypad({ letters: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'], maxLen: 12, words: true, onDone: (v) => { done = v; } });
  for (const k of ['A', 'N', 'N', 'A', 'SPACE', 'SPACE', 'M', 'Ü']) name.press(k);
  assertEqual(name.value, 'Anna Mü', 'erster Buchstabe gross, doppelte Leertaste ignoriert');
  name.press('DEL');
  name.press('OK');
  assertEqual(done, 'Anna M', 'OK liefert den Namen');
  for (let i = 0; i < 20; i++) name.press('X');
  assertEqual(name.value.length, 12, 'höchstens 12 Zeichen');
  let code = '';
  const pad = new TileKeypad({ letters: [...CONFIG.net.codeLetters], maxLen: 4, onDone: (v) => { code = v; } });
  pad.press('I'); // nicht erlaubt
  for (const k of 'ABC') pad.key(k.toLowerCase());
  assertEqual(code, '', 'noch nicht fertig');
  pad.key('d');
  assertEqual(code, 'ABCD', 'vier Buchstaben → beitreten');
  pad.layout(0, 0, 400, 200, 44);
  assert(pad.tiles.every((t) => t.x >= 0 && t.x + t.w <= 400.01 && t.y >= 0 && t.y + t.h <= 200.01), 'Kacheln im Rechteck');
  // Schweizer QWERTZ-Anordnung
  assertEqual(name.rows[0].join(''), 'QWERTZUIOPÜ', 'erste Reihe QWERTZ');
  assertEqual(name.rows[2].join(','), 'Y,X,C,V,B,N,M,DEL', 'dritte Reihe mit Löschtaste');
  assertEqual(name.rows[3].join(','), 'SPACE,OK', 'Leertaste und OK unten');
  assert(!pad.keys.includes('I') && !pad.keys.includes('O'), 'Code ohne I und O');
  name.layout(0, 0, 600, 220, 44);
  assert(name.tiles.every((t) => t.x >= 0 && t.x + t.w <= 600.01 && t.y >= 0 && t.y + t.h <= 220.01), 'Name: Kacheln im Rechteck');
});

test('Lobby: Sitzplan nach Team und Platz', () => {
  const t = seatTable({ a: { side: 0, slot: 0 }, b: { side: 1, slot: 1 }, c: { side: null, slot: null } }, '2v2');
  assertEqual(t[0][0]?.uid, 'a', 'Blau 1');
  assertEqual(t[1][1]?.uid, 'b', 'Rot 2');
  assertEqual(t[1][0], null, 'Rot 1 frei');
});

for (const [name, fn] of tests) {
  // eslint-disable-next-line no-await-in-loop
  await fn().then(() => test(name, () => {}), (err) => test(name, () => { throw err; }));
}
summary();
