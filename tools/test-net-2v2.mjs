/**
 * Tests für 2vs2 im Netz (Prompt 21) mit dem Speicher-Nachbau der
 * Datenbank: Lockstep (Tor, gleiche Prüfsumme bei verschiedenem Tempo,
 * zu späte Befehle), Sperren/Cursor/Chat des Teams, Host wartet auf beide
 * Partner und schreibt einen Desync-Bericht, und ein ganzes Match mit vier
 * Bots (zwei Teams, alle Kämpfe im Lockstep).
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { MemoryHub } from '../src/net/memory-db.js';
import { PATHS } from '../src/net/db.js';
import { createRoom, joinRoom } from '../src/net/room.js';
import { NetMatchHost } from '../src/net/net-match.js';
import { NetMatchClient } from '../src/net/net-client.js';
import { Lockstep } from '../src/net/lockstep.js';
import { TeamLink } from '../src/net/team.js';
import { decodeInputs, decodeState, encodeClock, firstDesync, lastEntryOf, raidParams } from '../src/net/match-sync.js';
import { createMatch } from '../src/core/match.js';
import { canDeployAt, createBattle, step } from '../src/core/battle.js';
import { NetBot } from '../src/ui/net-bot.js';

console.log('2vs2 im Netz – Tests');

const flushAsync = () => new Promise((r) => setImmediate(r));
const tests = [];
/** @param {string} name @param {() => Promise<void>} fn */
const atest = (name, fn) => tests.push([name, fn]);

/** Kobold-Raid wie im Match (Seite 0, Ante 1). */
function raid() {
  const r = createMatch({ seed: 77, mode: '2v2', lives: 2, players: [[1, 2], [3, 4]], tutorial: 'kurz' });
  if (!r.ok) throw new Error(r.reason);
  return raidParams(r.match, r.match.sides[0], 0, 'lager');
}

/** Erstes Feld, auf dem abgesetzt werden darf. @param {any} battle @param {number} skip */
function deployCell(battle, skip) {
  let n = 0;
  for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) if (canDeployAt(battle, x, y) && n++ >= skip) return { x, y };
  throw new Error('kein Feld');
}

/** Zwei Partner im selben Kampf. */
function pair() {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const dbA = hub.client('a');
  const dbB = hub.client('b');
  const params = raid();
  const key = '1_lager_0';
  const A = new Lockstep({ db: dbA, code: 'TEST', key, battle: createBattle(params), playerId: 1,
    partners: [{ uid: 'b', playerId: 2 }], log: () => {} }).start();
  const B = new Lockstep({ db: dbB, code: 'TEST', key, battle: createBattle(params), playerId: 2,
    partners: [{ uid: 'a', playerId: 1 }], log: () => {} }).start();
  return { hub, clock, dbA, A, B, key, params };
}

atest('Lockstep: verschiedenes Tempo, gleiche Befehle, gleiche Prüfsumme', async () => {
  const { A, B } = pair();
  const type = Object.keys(A.battle.reserve)[0];
  let maxWait = 0;
  for (let i = 0; i < 20000 && !(A.battle.ended && B.battle.ended); i++) {
    if (A.battle.tick === 10 && !A.d1) { A.d1 = true; assert(A.deploy({ type, ...cell(A.battle, 0) }).ok, 'A setzt ab'); }
    if (B.battle.tick === 12 && !B.d1) { B.d1 = true; assert(B.deploy({ type, ...cell(B.battle, 40) }).ok, 'B setzt ab'); }
    if (B.battle.tick === 13 && !B.d2) { B.d2 = true; B.deploy({ type, ...cell(B.battle, 80) }); }
    A.tryStep(() => step(A.battle));
    maxWait = Math.max(maxWait, A.waited);
    if (i % 3 === 0) B.tryStep(() => step(B.battle)); // B ist dreimal langsamer
    // A darf B nie mehr als Verzögerung − 1 Ticks voraus sein
    assert(A.battle.tick - B.battle.tick <= CONFIG.net.lockstepDelayTicks, `A wartet auf B (${A.battle.tick} / ${B.battle.tick})`);
  }
  assert(A.battle.ended && B.battle.ended, 'beide fertig');
  assert(maxWait > 0, 'A musste warten');
  assertEqual(A.lateIn + B.lateIn, 0, 'nichts zu spät');
  assertEqual(A.battle.result.checksum, B.battle.result.checksum, 'gleiche Prüfsumme');
  assertEqual(JSON.stringify(A.hashes), JSON.stringify(B.hashes), 'gleiche Zwischen-Prüfsummen');
  assertEqual(A.battle.inputs.length, 3, 'alle Befehle bei A');
});

/** Feld als {cellX, cellY}. @param {any} b @param {number} skip */
function cell(b, skip) {
  const c = deployCell(b, skip);
  return { cellX: c.x, cellY: c.y };
}

atest('Lockstep: Host trennt Partner (dropped) → allein weiter; seine späteren Befehle zählen nicht', async () => {
  const { A, B, dbA, hub, key } = pair();
  const type = Object.keys(B.battle.reserve)[0];
  for (let i = 0; i < 6; i++) { A.tryStep(() => step(A.battle)); B.tryStep(() => step(B.battle)); }
  assert(B.deploy({ type, ...cell(B.battle, 0) }).ok, 'B setzt vor der Trennung ab');
  const raw = await dbA.get(PATHS.inputs('TEST', key));
  const last = lastEntryOf(raw, 'b');
  assert(last.key !== '', 'letzter Eintrag von B gefunden');
  // B verliert die Verbindung, setzt aber «offline» noch einmal ab (kommt später an)
  await hub.client('host').set(`${PATHS.dropped('TEST', key)}/b`, last);
  for (let i = 0; i < 40; i++) A.tryStep(() => step(A.battle));
  assertEqual(A.battle.tick, 46, 'A läuft allein weiter');
  assert(B.selfDropped, 'B weiss, dass er getrennt ist');
  assertEqual(B.deploy({ type, ...cell(B.battle, 5) }).ok, false, 'B darf nicht mehr absetzen');
  await hub.client('b2').set(`${PATHS.inputs('TEST', key)}/zzzz`, { uid: 'b', kind: 'deploy', playerId: 2, seq: 9, tick: 40, execTick: 45, type, cellX: 0, cellY: 0 });
  const after = await dbA.get(PATHS.inputs('TEST', key));
  const dropped = await dbA.get(PATHS.dropped('TEST', key));
  assertEqual(decodeInputs(after).filter((i) => i.playerId === 2).length, 2, 'ohne Regel: 2 Befehle von B');
  assertEqual(decodeInputs(after, null, { dropped }).filter((i) => i.playerId === 2).length, 1, 'mit Trennung: nur der erste zählt');
  assertEqual(A.battle.inputs.filter((i) => i.playerId === 2).length, 1, 'A hat nur den ersten');
});

atest('Lockstep: zu später Befehl wird gemeldet und vom Host weggelassen', async () => {
  const { A, B, hub, dbA, key } = pair();
  const dbB = hub.client('b');
  const base = PATHS.inputs('TEST', key);
  let late = '';
  B.onLate = (m) => { late = m; };
  // B meldet Herzschläge bis Tick 40, A rechnet bis 30
  for (let t = 0; t <= 40; t += 2) await dbB.set(`${base}/${dbB.newKey(base)}`, encodeClock(t, 2, 'b'));
  for (let i = 0; i < 30; i++) A.tryStep(() => step(A.battle));
  assertEqual(A.battle.tick, 30, 'A bei Tick 30');
  const type = Object.keys(B.battle.reserve)[0];
  assert(B.deploy({ type, ...cell(B.battle, 0) }).ok, 'B setzt bei Tick 0 ab');
  assertEqual(A.lateIn, 1, 'bei A zu spät');
  assertEqual(B.lateOut, 1, 'B erfährt es');
  assert(late.includes('zu spät'), 'Meldung für B');
  const raw = await dbA.get(base);
  const lateList = await dbA.get(PATHS.late('TEST', key));
  assertEqual(decodeInputs(raw).length, 1, 'Befehl steht in der Liste');
  assertEqual(decodeInputs(raw, lateList).length, 0, 'Host lässt ihn weg');
});

atest('Desync-Bericht: erster abweichender Tick', async () => {
  const every = CONFIG.net.hashEveryTicks;
  assertEqual(firstDesync([1, 2, 3], [1, 2, 3]), null, 'gleich');
  assertEqual(JSON.stringify(firstDesync([1, 2, 9, 9], [1, 2, 3, 4])), JSON.stringify({ from: 2 * every, to: 3 * every }), 'ab dritter Prüfsumme');
});

atest('Team: Sperren (Transaktion, Ablauf nach 10 s, Verbindungsabbruch), Cursor ≤ 5/s, Chat', async () => {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const dbA = hub.client('a');
  const dbB = hub.client('b');
  const A = new TeamLink(dbA, 'TEST', 0).listen();
  const B = new TeamLink(dbB, 'TEST', 0).listen();
  assert(await A.lock([5, 6]), 'A sperrt');
  assert(B.lockedByOther(5) && B.lockedByOther(6), 'B sieht die Sperre');
  assertEqual(await B.lock([7, 5]), false, 'B bekommt 5 nicht');
  assert(!A.lockedByOther(7), '7 wieder frei (alle oder keines)');
  A.release([5]);
  assert(await B.lock([5]), 'nach dem Loslassen frei');
  clock.t += CONFIG.net.lockSeconds * 1000 + 1;
  assert(!B.lockedByOther(6), 'nach 10 s abgelaufen');
  A.expire();
  assertEqual(A.mine.size, 0, 'A löst abgelaufene Sperren selbst');
  assert(await A.lock([9]), 'A sperrt 9');
  dbA.goOffline();
  assert(!B.lockedByOther(9) && !(await dbB.get(PATHS.lock('TEST', 0, 9))), 'Verbindungsabbruch löst die Sperre');
  dbA.goOnline();
  for (let i = 0; i < 10; i++) A.cursor(3 + i, 4);
  assertEqual(B.partnerCursors().length, 1, 'Cursor beim Partner');
  assertEqual(B.partnerCursors()[0].x, 3, 'nur das erste Update in diesem Moment');
  clock.t += 1000 / CONFIG.net.cursorPerSecond;
  A.cursor(8, 8);
  assertEqual(B.partnerCursors()[0].x, 8, 'nächstes Update nach 200 ms');
  A.say(2);
  assertEqual(B.bubble('a'), CONFIG.net.quickChat[2], 'Blase beim Partner');
  clock.t += CONFIG.net.chatBubbleSeconds * 1000 + 1;
  assertEqual(B.bubble('a'), null, 'Blase verschwindet');
});

/** Raum 2vs2 mit vier Spielern, Host gestartet. */
async function setup2v2() {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const dbs = ['h', 'p2', 'p3', 'p4'].map((u) => hub.client(u));
  const opts = { mode: '2v2', lives: 1, tutorial: 'kurz' };
  const made = await createRoom(dbs[0], { ...opts, name: 'Hana' });
  if (!made.ok) throw new Error(made.reason);
  for (const [i, db] of dbs.entries()) {
    if (i > 0) await joinRoom(db, made.code, `Bot ${i}`);
    await db.update(PATHS.player(made.code, db.uid), { bot: true });
  }
  /** @type {string[]} */
  const logs = [];
  const host = new NetMatchHost(dbs[0], made.code, { log: (m) => logs.push(m) });
  const players = await dbs[0].get(PATHS.players(made.code));
  await host.start(opts, players, 999);
  const clients = dbs.map((db) => {
    const c = new NetMatchClient(db, made.code, players[db.uid]).listen();
    return c;
  });
  return { clock, hub, dbs, code: made.code, host, clients, logs, players };
}

atest('Host wartet auf beide Partner (oder bis der Partner getrennt ist)', async () => {
  const s = await setup2v2();
  const side0 = s.clients.filter((c) => c.side === 0);
  const key = '1_lager_0';
  const fake = { stars: 0, percent: 0, ticks: 1, checksum: 1, loot: { gold: 0, energy: 0 }, inputCount: 0, hashes: '[]' };
  await s.dbs[s.clients.indexOf(side0[0])].set(PATHS.result(s.code, key, side0[0].uid), fake);
  for (let i = 0; i < 3; i++) { s.clock.t += 100; s.host.tick(); await flushAsync(); }
  assert(!(await s.dbs[0].get(PATHS.verdict(s.code, key))), 'noch kein Urteil: Partner fehlt');
  await s.dbs[0].update(PATHS.player(s.code, side0[1].uid), { connected: false });
  for (let i = 0; i < 3; i++) { s.clock.t += 100; s.host.tick(); await flushAsync(); }
  const v = await s.dbs[0].get(PATHS.verdict(s.code, key));
  assert(v, 'Urteil nach Trennung des Partners');
  assertEqual(v.ok, false, 'falsche Prüfsumme erkannt');
  assert(s.logs.some((l) => l.startsWith('Desync 1_lager_0')), `Desync-Bericht: ${s.logs.join(' | ')}`);
});

atest('Ganzes 2vs2-Match mit vier Bots: Lockstep in allen Kämpfen, keine Desyncs', async () => {
  const s = await setup2v2();
  const bots = s.clients.map((c) => new NetBot(c));
  const phases = new Set();
  let secretOk = true;
  for (let i = 0; i < 40000; i++) {
    s.clock.t += 100;
    s.host.tick();
    for (const b of bots) b.tick();
    phases.add(s.host.match.phase);
    const m = s.clients.find((c) => c.side === 1)?.match;
    if (m && ['buildA', 'buildB', 'lock'].includes(m.phase) && m.sides[0].village.buildings.length > 0) secretOk = false;
    if (i % 4 === 0) await flushAsync();
    if (s.host.match.phase === 'finished') break;
  }
  const m = s.host.match;
  assertEqual(m.phase, 'finished', `Match zu Ende (Phase ${m.phase}, Ante ${m.ante})`);
  for (const p of ['raidLager', 'buildA', 'raidFestung', 'buildB', 'lock', 'pvp']) assert(phases.has(p), `Phase ${p}`);
  assert(secretOk, 'Gegner-Dorf in Bauphasen nie sichtbar');
  const battles = await s.dbs[0].get(`rooms/${s.code}/battles`);
  const keys = Object.keys(battles);
  const deployed = new Set();
  assert(keys.length >= 6, `alle Kämpfe (${keys.join(', ')})`);
  for (const k of keys) {
    assertEqual(Object.keys(battles[k].results ?? {}).length, 2, `${k}: beide Partner melden`);
    const sums = Object.values(battles[k].results).map((r) => r.checksum);
    assertEqual(sums[0], sums[1], `${k}: Partner gleich`);
    assert(battles[k].verdict?.ok === true, `${k}: Host bestätigt`);
    for (const i of decodeInputs(battles[k].inputs)) deployed.add(i.playerId);
  }
  assertEqual([...deployed].sort().join(','), '1,2,3,4', 'alle vier setzen Truppen ab');
  assert(!s.logs.some((l) => l.includes('Desync') || l.includes('fehlt')), `keine Desyncs/Lücken: ${s.logs.join(' | ')}`);
  for (const b of bots) assert(!b.log.some((l) => l.includes('zu spät:')), `nichts zu spät: ${b.log.join(' | ')}`);
  const leaders = bots.filter((b) => b.log.some((l) => l.startsWith('baut'))).map((b) => b.client.side).sort();
  assertEqual(JSON.stringify(leaders), '[0,1]', 'pro Team baut genau ein Bot');
  assert(decodeState(await s.dbs[0].get(PATHS.snapshot(s.code, 1, 1)))?.village, 'Snapshot');
});

for (const [name, fn] of tests) {
  // eslint-disable-next-line no-await-in-loop
  await fn().then(() => test(name, () => {}), (err) => test(name, () => { throw err; }));
}
summary();
