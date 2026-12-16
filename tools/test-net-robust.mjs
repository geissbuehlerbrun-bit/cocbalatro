/**
 * Tests für Prompt 22 (SPEC 12): Verbindungsabbruch, Host-Wechsel,
 * Prüfungen gegen Schummeln, Versions-Check, Aufräumen und Fehler-Log.
 * Läuft mit dem Speicher-Nachbau der Datenbank und einer schnellen Uhr.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { MemoryHub } from '../src/net/memory-db.js';
import { PATHS } from '../src/net/db.js';
import { createRoom, isDone, joinRoom, removeIfDone } from '../src/net/room.js';
import { NetMatchHost } from '../src/net/net-match.js';
import { NetMatchClient } from '../src/net/net-client.js';
import { HostWatch, hostStale, successor } from '../src/net/host-watch.js';
import { AwayWatch, awayText, isAbandoned, isAway } from '../src/net/presence.js';
import { invalidAction, invalidSnapshot, validInput } from '../src/net/validate.js';
import { decodeInputs } from '../src/net/match-sync.js';
import { NETLOG, NetLog } from '../src/net/net-log.js';
import { advance, createMatch, markAbsent, setReady, sideGone } from '../src/core/match.js';

console.log('Netz-Robustheit – Tests');

const NET = CONFIG.net;
const DELAY = NET.lockstepDelayTicks;
const flushAsync = () => new Promise((r) => setImmediate(r));
const tests = [];
/** @param {string} name @param {() => Promise<void> | void} fn */
const atest = (name, fn) => tests.push([name, fn]);

/** 1vs1-Raum, Host A, Match gestartet. */
async function setup() {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const dbA = hub.client('uid-a');
  const dbB = hub.client('uid-b');
  const made = await createRoom(dbA, { mode: '1v1', lives: 2, tutorial: 'kurz', name: 'A' });
  if (!made.ok) throw new Error(made.reason);
  await joinRoom(dbB, made.code, 'B');
  /** @type {string[]} */
  const logs = [];
  const host = new NetMatchHost(dbA, made.code, { log: (m) => logs.push(m) });
  await host.start({ mode: '1v1', lives: 2, tutorial: 'kurz' }, await dbA.get(PATHS.players(made.code)), 4242);
  const cA = new NetMatchClient(dbA, made.code, { side: 0, slot: 0 }).listen();
  const cB = new NetMatchClient(dbB, made.code, { side: 1, slot: 0 }).listen();
  return { clock, hub, dbA, dbB, code: made.code, host, cA, cB, logs, aOn: true, bOn: true };
}

/** Uhr laufen lassen; nur verbundene Geräte schlagen. @param {any} s @param {number} ticks */
async function run(s, ticks, extra = () => {}) {
  for (let i = 0; i < ticks; i++) {
    s.clock.t += 100;
    if (s.aOn) { s.host.tick(); s.cA.pulse(); }
    if (s.bOn) s.cB.pulse();
    extra();
    await flushAsync();
  }
}

atest('Anwesenheit: Herzschlag fehlt > 3 s → getrennt, Banner mit Countdown', () => {
  const now = 100_000;
  const p = { name: 'Bo', side: 1, connected: true, lastSeen: now - 2000 };
  assert(!isAway(p, now), '2 s still: noch da');
  assert(isAway({ ...p, lastSeen: now - 3500 }, now), '3,5 s still: getrennt');
  assert(isAway({ ...p, connected: false, lastSeen: now }, now), 'onDisconnect: sofort getrennt');
  assert(isAbandoned({ ...p, lastSeen: now - 61_000 }, now), 'nach 60 s aufgegeben');
  /** @type {string[]} */
  const said = [];
  const w = new AwayWatch('me', (msg) => said.push(msg));
  const lines = w.update({ me: { side: 0, lastSeen: 0 }, b: { ...p, lastSeen: now - 10_000 } }, now);
  assertEqual(lines[0], awayText('Bo', 50), 'Banner-Text');
  assert(lines[0].includes('warte bis 60 s (noch 50 s)'), lines[0]);
  w.update({ b: { ...p, lastSeen: now } }, now);
  assertEqual(said.join(' | '), 'Bo hat die Verbindung verloren | Bo ist wieder da', 'Meldungen');
});

atest('1vs1: B 60 s weg → B verliert das Match (Phasen-Timer laufen weiter)', async () => {
  const s = await setup();
  await run(s, 10);
  s.dbB.goOffline();
  s.bOn = false;
  const before = s.host.match.phaseEndsAtTick;
  await run(s, 40);
  assertEqual(s.host.match.phase, 'raidLager', 'nach 4 s noch dieselbe Phase');
  assertEqual(s.host.match.phaseEndsAtTick, before, 'Timer nicht angehalten');
  await run(s, NET.reconnectSeconds * 10 + 20);
  assertEqual(s.host.match.phase, 'finished', 'Match vorbei');
  assertEqual(s.host.match.winner, 0, 'A gewinnt');
  assertEqual(s.host.match.sides[1].lives, 0, 'B hat keine Leben mehr');
  assert(s.logs.some((l) => l.includes('ist seit 60 s weg')), 'im Log');
  const meta = await s.dbA.get(PATHS.meta(s.code));
  assertEqual(meta.state, 'finished', 'meta.state');
  assert(typeof meta.finishedAt === 'number', 'finishedAt gesetzt');
  s.host.stop();
});

atest('1vs1: B kommt nach 20 s zurück → kein Aufgeben', async () => {
  const s = await setup();
  s.dbB.goOffline();
  s.bOn = false;
  await run(s, 200);
  s.dbB.goOnline();
  s.bOn = true;
  await run(s, 500);
  assert(s.host.match.phase !== 'finished', `Match läuft (${s.host.match.phase})`);
  assertEqual(s.host.match.sides[1].lives, 2, 'B hat seine Leben');
  s.host.stop();
});

/** Raid per Zeitablauf beenden, bis die Bauphase läuft. @param {any} m */
function toBuild(m) {
  let t = m.phaseEndsAtTick;
  while (m.phase !== 'buildA') m = advance(m, t++).match;
  return m;
}

atest('2vs2: ein Spieler weg → sein Bereit zählt nicht, Partner spielt allein', () => {
  let m = createMatch({ seed: 5, mode: '2v2', lives: 2, players: [[1, 2], [3, 4]], tutorial: 'kurz' }).match;
  m = toBuild(m);
  assertEqual(m.phase, 'buildA', 'Bauphase');
  const r = markAbsent(m, 2);
  assert(r.ok, 'abwesend');
  m = r.match;
  assert(!sideGone(m, 0), 'Seite 0 ist nicht ganz weg');
  for (const p of [1, 3, 4]) m = setReady(m, p, true).match;
  m = advance(m, m.tick).match;
  assertEqual(m.phase, 'raidFestung', 'ohne das Bereit von Spieler 2 weiter');
  assert(sideGone(markAbsent(m, 1).match, 0), 'beide weg → Seite weg');
});

atest('Bauphase abgelaufen: Inventar wird mit autoPlace gesetzt', () => {
  let m = createMatch({ seed: 8, mode: '1v1', lives: 2, players: [1, 2], tutorial: 'kurz' }).match;
  m = toBuild(m);
  assertEqual(m.phase, 'buildA', 'Bauphase');
  const b = m.sides[1].village.buildings.find((x) => x.type !== 'rathaus' && x.x !== null);
  b.x = null;
  b.y = null;
  const r = advance(m, m.phaseEndsAtTick);
  const moved = r.match.sides[1].village.buildings.find((x) => x.id === b.id);
  assert(moved.x !== null && moved.y !== null, 'gesetzt');
  assert(r.events.some((e) => e.type === 'autoPlaced' && e.sideId === 1 && e.ids.includes(b.id)), 'Ereignis autoPlaced');
  const again = advance(m, m.phaseEndsAtTick);
  assertEqual(JSON.stringify(again.match.sides), JSON.stringify(r.match.sides), 'deterministisch');
});

atest('Host weg (Herzschlag > 5 s): B übernimmt, macht mit hostState weiter, nichts doppelt', async () => {
  const s = await setup();
  await run(s, 600);
  assertEqual(s.host.match.phase, 'buildA', 'Bauphase');
  s.cB.apply({ type: 'placeNew', building: 'mauer', x: 2, y: 2 });
  await run(s, 3);
  assertEqual(s.cB.pending.length, 0, 'Aktion beim alten Host bestätigt');
  const walls = s.host.match.sides[1].village.buildings.filter((b) => b.type === 'mauer').length;
  // A fällt aus (App zu): kein Herzschlag, kein Host-Tick mehr
  s.host.stop();
  s.aOn = false;
  s.dbA.goOffline();
  let taken = '';
  const hw = new HostWatch(s.dbB, s.code, () => s.cB.players, (old) => { taken = old; });
  await run(s, 30, () => hw.tick(false));
  assertEqual(taken, '', 'nach 3 s noch keine Übernahme');
  await run(s, 40, () => hw.tick(false));
  assertEqual(taken, 'uid-a', 'B übernimmt');
  const meta = await s.dbB.get(PATHS.meta(s.code));
  assertEqual(meta.hostId, 'uid-b', 'meta.hostId');
  const h2 = new NetMatchHost(s.dbB, s.code, { log: () => {} });
  await h2.resume();
  assertEqual(h2.match.phase, 'buildA', 'gleiche Phase');
  assertEqual(h2.match.sides[1].village.buildings.filter((b) => b.type === 'mauer').length, walls, 'Mauer nicht doppelt');
  s.cB.apply({ type: 'placeNew', building: 'mauer', x: 4, y: 2 });
  for (let i = 0; i < 5; i++) { s.clock.t += 100; h2.tick(); s.cB.pulse(); await flushAsync(); }
  assertEqual(s.cB.pending.length, 0, 'neue Aktion vom neuen Host bestätigt');
  assertEqual(h2.match.sides[1].village.buildings.filter((b) => b.type === 'mauer').length, walls + 1, 'genau eine Mauer mehr');
  h2.stop();
});

atest('Host-Wahl: kleinste verbundene uid, nicht der alte Host', () => {
  const now = 50_000;
  const meta = { state: 'playing', hostId: 'a', hostHeartbeat: now - 6000 };
  const players = {
    a: { side: 0, connected: true, lastSeen: now }, c: { side: 1, connected: true, lastSeen: now },
    b: { side: 0, connected: false, lastSeen: now }, d: { side: 1, connected: true, lastSeen: now },
  };
  assert(hostStale(meta, players, now), 'Herzschlag zu alt');
  assert(!hostStale({ ...meta, hostHeartbeat: now - 1000 }, players, now), 'frisch');
  assertEqual(successor(meta, players, now), 'c', 'b ist getrennt → c');
});

atest('Prüfungen: Aktionen, Eingaben, Snapshots', () => {
  assertEqual(invalidAction({ type: 'placeNew', building: 'mauer', x: 1, y: 2 }), null, 'gültig');
  assert(invalidAction({ type: 'giveGold', amount: 1e9 }), 'unbekannte Aktion');
  assert(invalidAction({ type: 'placeNew', building: 'atombombe', x: 1, y: 2 }), 'unbekanntes Gebäude');
  assert(invalidAction({ type: 'train', troop: 'kobold', count: -5 }), 'negative Anzahl');
  assert(invalidAction(null), 'leer');
  const troop = Object.keys(CONFIG.troops)[0];
  const ok = { kind: 'deploy', playerId: 1, seq: 0, tick: 10, execTick: 10 + DELAY, type: troop, cellX: 3, cellY: 4 };
  assert(validInput(ok), 'gültige Eingabe');
  assert(!validInput({ ...ok, execTick: 10 }), 'ohne Verzögerung');
  assert(!validInput({ ...ok, type: 'drache' }), 'unbekannte Truppe');
  assert(!validInput({ ...ok, cellX: 2.5 }), 'kein ganzes Feld');
  assert(!validInput({ ...ok, kind: 'cheat' }), 'unbekannte Art');
  assert(invalidSnapshot({ village: { buildings: 'x' }, army: { troops: {} } }), 'kaputtes Dorf');
  const raw = {
    k1: { ...ok, uid: 'a' },
    k2: { ...ok, uid: 'a', playerId: 2, seq: 1 }, // fremde Spieler-Nummer
    k3: { ...ok, uid: 'a', seq: 2, cellX: -1 },
    k4: { ...ok, uid: 'a', seq: 3, tick: 20, execTick: 20 + DELAY },
  };
  const all = decodeInputs(raw, null, { playerOf: { a: 1 } });
  assertEqual(all.map((c) => c.seq).join(','), '0,3', 'nur gültige mit eigener Nummer');
  const cut = decodeInputs(raw, null, { playerOf: { a: 1 }, dropped: { a: { key: 'k2' } } });
  assertEqual(cut.map((c) => c.seq).join(','), '0', 'nach dem dropped-Schlüssel nichts mehr');
});

atest('Host lehnt ungültige und phasenfremde Aktionen ab', async () => {
  const s = await setup();
  /** @type {string[]} */
  const rejects = [];
  s.cB.onReject = (r) => rejects.push(r);
  await s.dbB.push(PATHS.actions(s.code), { uid: 'uid-b', action: JSON.stringify({ type: 'giveGold' }), clientTs: 0 });
  s.cB.send({ type: 'placeNew', building: 'mauer', x: 1, y: 1 }); // im Raid: keine Bauphase
  await run(s, 5);
  assertEqual(rejects.length, 2, 'beide abgelehnt, Grund kommt an');
  assert(rejects.some((r) => r.includes('Unbekannte Aktion')), rejects.join(' | '));
  assert(NETLOG.entries.some((e) => e.kind === 'abgelehnt' && e.msg.includes('Unbekannte Aktion')), 'im Fehler-Log');
  s.host.stop();
});

atest('Versions-Check: anderes Spiel → «Bitte Spiel aktualisieren»', async () => {
  const hub = new MemoryHub({ now: () => 1_700_000_000_000 });
  const a = hub.client('a');
  const made = await createRoom(a, { mode: '1v1', lives: 2, tutorial: 'kurz', name: 'A' });
  assertEqual((await a.get(PATHS.meta(made.code))).version, NET.gameVersion, 'meta.version');
  await a.update(PATHS.meta(made.code), { version: '0.1.0' });
  const r = await joinRoom(hub.client('b'), made.code, 'B');
  assert(!r.ok && r.update === true, 'abgelehnt');
  assertEqual(r.reason, 'Bitte Spiel aktualisieren.', 'Meldung');
});

atest('Aufräumen: Raum 10 min nach Match-Ende weg, Code danach frei', async () => {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const a = hub.client('a');
  const made = await createRoom(a, { mode: '1v1', lives: 2, tutorial: 'kurz', name: 'A' });
  await a.update(PATHS.meta(made.code), { state: 'finished', finishedAt: clock.t });
  clock.t += 9 * 60000;
  assert(!(await removeIfDone(a, made.code)), 'nach 9 min noch da');
  assert(!(await removeIfDone(hub.client('b'), made.code)), 'nur der Host räumt auf');
  clock.t += 61000;
  assert(isDone(await a.get(PATHS.meta(made.code)), clock.t), 'fertig');
  assert(await removeIfDone(a, made.code), 'gelöscht');
  assertEqual(await a.get(PATHS.room(made.code)), null, 'Raum weg');
});

atest('Fehler-Log: sammelt, fasst gleiche zusammen, begrenzt, Text zum Kopieren', () => {
  const log = new NetLog(null);
  log.add('desync', 'Desync in 1_lager_0');
  log.add('desync', 'Desync in 1_lager_0');
  log.add('abgelehnt', 'Unbekannte Aktion');
  assertEqual(log.entries.length, 2, 'Doppeltes nur einmal');
  assertEqual(log.counts().desync, 1, 'Zähler');
  assert(log.text().includes('[abgelehnt] Unbekannte Aktion'), 'Text');
  for (let i = 0; i < NET.logMax + 20; i++) log.add('verbindung', `n${i}`);
  assertEqual(log.entries.length, NET.logMax, 'begrenzt');
  log.clear();
  assertEqual(log.entries.length, 0, 'geleert');
});

for (const [name, fn] of tests) {
  // eslint-disable-next-line no-await-in-loop
  await Promise.resolve().then(fn).then(() => test(name, () => {}), (err) => test(name, () => { throw err; }));
}
summary();
