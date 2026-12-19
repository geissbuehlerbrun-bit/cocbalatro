/**
 * Tests für das Netz-Match 1vs1 (Prompt 20) mit dem Speicher-Nachbau der
 * Datenbank und einer schnellen Uhr: Host + zwei Bot-Clients spielen ein
 * ganzes Match über die echten Netz-Daten. Geprüft werden Phasen und Uhr
 * (Server-Zeit, Vorlauf), Aktionen in Reihenfolge mit Bestätigung und
 * Ablehnung, Geheimhaltung der Gegenseite, Snapshots in der Sperre,
 * Nachrechnen der Kämpfe (Prüfsumme) und Fortsetzen nach Host-Neustart.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { MemoryHub } from '../src/net/memory-db.js';
import { PATHS } from '../src/net/db.js';
import { createRoom, joinRoom } from '../src/net/room.js';
import { NetMatchHost } from '../src/net/net-match.js';
import { NetMatchClient } from '../src/net/net-client.js';
import { battleLeadMs, decodeState, tickAt } from '../src/net/match-sync.js';
import { NetBot } from '../src/ui/net-bot.js';

console.log('Netz-Match 1vs1 – Tests');

const flushAsync = () => new Promise((r) => setImmediate(r));

/** Raum mit Host «A» (Blau) und «B» (Rot), Host-Match gestartet. @param {object} [o] */
async function setup(o = {}) {
  const clock = { t: 1_700_000_000_000 };
  const hub = new MemoryHub({ now: () => clock.t });
  const dbA = hub.client('uid-a');
  const dbB = hub.client('uid-b');
  const opts = { mode: '1v1', lives: 2, tutorial: 'kurz', ...o };
  const made = await createRoom(dbA, { ...opts, name: 'A' });
  if (!made.ok) throw new Error(made.reason);
  await joinRoom(dbB, made.code, 'B');
  /** @type {string[]} */
  const logs = [];
  const host = new NetMatchHost(dbA, made.code, { log: (m) => logs.push(m) });
  await host.start(opts, await dbA.get(PATHS.players(made.code)), 4242);
  const cA = new NetMatchClient(dbA, made.code, { side: 0, slot: 0 }).listen();
  const cB = new NetMatchClient(dbB, made.code, { side: 1, slot: 0 }).listen();
  return { clock, hub, dbA, dbB, code: made.code, host, cA, cB, logs };
}

/** Uhr laufen lassen. @param {any} s @param {number} ticks @param {Array<{tick: () => void}>} actors */
async function run(s, ticks, actors) {
  for (let i = 0; i < ticks; i++) {
    s.clock.t += 100;
    s.host.tick();
    s.cA.pulse(); // die Geräte sind da (Herzschlag, Prompt 22)
    s.cB.pulse();
    for (const a of actors) a.tick();
    await flushAsync();
    if (s.host.match.phase === 'finished') return;
  }
}

const tests = [];
/** @param {string} name @param {() => Promise<void>} fn */
const atest = (name, fn) => tests.push([name, fn]);

atest('Start: Seed, öffentlicher Teil, eigene Seiten, Vorlauf der Uhr', async () => {
  const s = await setup();
  const meta = await s.dbA.get(PATHS.meta(s.code));
  assertEqual(meta.state, 'playing', 'meta.state');
  assertEqual(meta.seed, 4242, 'Seed in meta');
  await flushAsync();
  assert(s.cA.ready && s.cB.ready, 'beide Clients haben Daten');
  const pub = await s.dbA.get(PATHS.matchPublic(s.code));
  assertEqual(pub.phase, 'raidLager', 'erste Phase');
  const raid = CONFIG.timers.koboldCamp * 1000;
  assertEqual(pub.phaseEndsAt - s.clock.t, raid + battleLeadMs(), 'Raid-Ende = Vorlauf + 45 s');
  assertEqual(tickAt(pub.startAt, s.clock.t), 0, 'Uhr steht während des Vorlaufs');
  assert(!decodeState(pub).sides, 'öffentlich ohne Dörfer');
  const viewB = s.cB.match;
  assertEqual(viewB.sides[0].village.buildings.length, 0, 'B sieht das Dorf von A nicht');
  assert(viewB.sides[1].village.buildings.length > 0, 'B sieht sein eigenes Dorf');
  assert(s.cB.msLeft() > raid, 'Client-Uhr: phaseEndsAt − Server-Zeit');
});

atest('Aktionen: optimistisch, bestätigt, abgelehnt mit Grund', async () => {
  const s = await setup();
  /** @type {string[]} */
  const rejects = [];
  s.cA.onReject = (r) => rejects.push(r);
  // Raids überspringen: leere Ergebnisse durch Ablauf der Zeit
  await run(s, 600, []);
  assertEqual(s.host.match.phase, 'buildA', 'Bauphase A');
  const goldBefore = s.cA.mySide.village.gold;
  const r = s.cA.apply({ type: 'placeNew', building: 'mauer', x: 2, y: 2 });
  assert(r.ok, `lokal ok: ${r.reason}`);
  assertEqual(s.cA.pending.length, 1, 'wartet auf Bestätigung');
  assert(s.cA.mySide.village.gold < goldBefore, 'sofort angezeigt');
  await run(s, 2, []);
  assertEqual(s.cA.pending.length, 0, 'bestätigt (acks)');
  assertEqual(s.host.match.sides[0].village.gold, s.cA.mySide.village.gold, 'Host und Client gleich');
  // Eine Aktion, die nur der Host ablehnt (Client prüft nicht): direkt senden
  s.cA.send({ type: 'upgrade', id: 99999, gold: 1, energy: 0 });
  assert(s.cA.pending.length === 1, 'gesendet');
  await run(s, 2, []);
  assertEqual(s.cA.pending.length, 0, 'zurückgesetzt');
  assertEqual(rejects.length, 1, 'Ablehnung gemeldet');
  assert(rejects[0].length > 0, `Grund: ${rejects[0]}`);
  assertEqual(s.host.match.sides[0].village.gold, s.cA.mySide.village.gold, 'Stand des Hosts');
});

atest('Ganzes Match Host + 2 Bots: Phasen, Snapshots, Nachrechnen, Ende', async () => {
  const s = await setup({ lives: 1 });
  const bots = [new NetBot(s.cA), new NetBot(s.cB)];
  const phases = new Set();
  let secretOk = true;
  const watch = { tick: () => {
    phases.add(s.host.match.phase);
    const m = s.cB.match;
    if (m && ['buildA', 'buildB', 'lock'].includes(m.phase) && m.sides[0].village.buildings.length > 0) secretOk = false;
  } };
  await run(s, 20000, [...bots, watch]);
  const m = s.host.match;
  assertEqual(m.phase, 'finished', `Match zu Ende (Phase ${m.phase}, Ante ${m.ante})`);
  for (const p of ['raidLager', 'buildA', 'raidFestung', 'buildB', 'lock', 'pvp']) assert(phases.has(p), `Phase ${p}`);
  assert(secretOk, 'Gegner-Dorf in Bauphasen nie sichtbar');
  const snap = await s.dbA.get(PATHS.snapshot(s.code, 1, 1));
  assert(decodeState(snap)?.village, 'Snapshot geschrieben');
  const verdicts = await s.dbA.get(`rooms/${s.code}/battles`);
  const keys = Object.keys(verdicts);
  assert(keys.length >= 6, `alle Kämpfe gemeldet (${keys.join(', ')})`);
  for (const k of keys) assert(verdicts[k].verdict?.ok === true, `${k}: Prüfsumme stimmt`);
  assertEqual(m.sides[0].history.length, m.ante, 'PvP gewertet');
  assert(s.logs.filter((l) => l.includes('fehlt')).length === 0, `keine fehlenden Ergebnisse: ${s.logs.join(' | ')}`);
  for (const b of bots) assert(!b.log.some((l) => l.startsWith('abgelehnt')), `keine Ablehnungen: ${b.log.join(' | ')}`);
});

atest('Falsche Prüfsumme: es gilt das Ergebnis des Hosts', async () => {
  const s = await setup();
  const key = '1_lager_1';
  await s.dbB.set(PATHS.result(s.code, key, 'uid-b'), { stars: 3, percent: 100, ticks: 10, checksum: 1, loot: { gold: 0, energy: 0 }, inputCount: 0 });
  await run(s, 5, []);
  const v = await s.dbA.get(PATHS.verdict(s.code, key));
  assertEqual(v.ok, false, 'als falsch erkannt');
  assertEqual(s.host.match.pendingResults['1'].stars, 0, 'Host-Ergebnis (ohne Truppen 0 Sterne)');
  assert(s.logs.some((l) => l.includes('Prüfsumme')), 'geloggt');
});

atest('Host lädt neu: resume() liest alles aus der Datenbank', async () => {
  const s = await setup();
  await run(s, 600, []);
  s.cA.apply({ type: 'placeNew', building: 'mauer', x: 2, y: 2 });
  await run(s, 2, []);
  s.host.stop();
  const again = new NetMatchHost(s.dbA, s.code, { log: () => {} });
  await again.resume();
  assertEqual(again.match.phase, 'buildA', 'gleiche Phase');
  assertEqual(JSON.stringify(again.match.sides), JSON.stringify(s.host.match.sides), 'gleiche Seiten');
  s.host = again;
  s.cA.apply({ type: 'placeNew', building: 'mauer', x: 3, y: 2 });
  await run(s, 2, []);
  assertEqual(s.cA.pending.length, 0, 'neue Aktion bestätigt, alte nicht doppelt');
  const walls = again.match.sides[0].village.buildings.filter((b) => b.type === 'mauer').length;
  assertEqual(walls, s.cA.mySide.village.buildings.filter((b) => b.type === 'mauer').length, 'Mauern gleich');
});

for (const [name, fn] of tests) {
  // eslint-disable-next-line no-await-in-loop
  await fn().then(() => test(name, () => {}), (err) => test(name, () => { throw err; }));
}
summary();
