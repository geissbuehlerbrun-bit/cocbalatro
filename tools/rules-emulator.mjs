// Prüft database.rules.json im echten Firebase-Emulator (nicht Teil von npm test).
// Anleitung: docs/FIREBASE.md, Abschnitt «Regeln lokal prüfen».
// Teil 1: Lobby und Raum. Teil 2: Netz-Match 1vs1 mit echtem Host, Client und Bot.
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
const { createRoom, joinRoom, switchSide, startRoom, leaveRoom, keepPresence } = await import('../src/net/room.js');
const { PATHS } = await import('../src/net/db.js');
const { NetMatchHost } = await import('../src/net/net-match.js');
const { NetMatchClient } = await import('../src/net/net-client.js');
const { NetBot } = await import('../src/ui/net-bot.js');
const env = await initializeTestEnvironment({ projectId: 'demo-kobold', database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9123 } });
const TS = { '.sv': 'timestamp' };
const nets = new Map();
function net(uid) {
  if (nets.has(uid)) return nets.get(uid);
  const d = env.authenticatedContext(uid).database();
  nets.set(uid, makeNet(uid, d));
  return nets.get(uid);
}
function makeNet(uid, d) {
  return { uid, offline: false, ref: (p) => d.ref(p),
    set: (p, v) => d.ref(p).set(v), update: (p, v) => d.ref(p).update(v), remove: (p) => d.ref(p).remove(),
    get: async (p) => (await d.ref(p).get()).val(),
    onValue: (p, cb) => { const f = (s) => cb(s.val()); d.ref(p).on('value', f); return () => d.ref(p).off('value', f); },
    onChildAdded: (p, cb) => { const f = (s) => cb(s.key, s.val()); d.ref(p).on('child_added', f); return () => d.ref(p).off('child_added', f); },
    push: async (p, v) => { const r = d.ref(p).push(); await r.set(v); return r.key; }, newKey: (p) => d.ref(p).push().key,
    onDisconnect: (p) => { const o = d.ref(p).onDisconnect(); return { set: (v) => o.set(v), update: (v) => o.update(v), remove: () => o.remove(), cancel: () => o.cancel() }; },
    serverTimestamp: () => TS,
    transaction: async (p, fn) => { const r = await d.ref(p).transaction(fn); return { committed: r.committed, value: r.snapshot.val() }; },
    serverNow: () => Date.now(), onConnected: (cb) => { cb(true); return () => {}; }, goOffline() {}, goOnline() {}, raw: d };
}
let fail = 0;
const check = async (name, p) => { try { await p; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, e.message); } };
const ok = async (name, fn) => check(name, (async () => { const r = await fn(); if (r && r.ok === false) throw new Error(r.reason); })());

const A = net('alice'), B = net('bob'), C = net('cleo'), D = net('dario'), X = net('mallory');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('Teil 1: Lobby');
let code;
await ok('Raum erstellen (Transaktion)', async () => { const r = await createRoom(A, { mode: '2v2', lives: 3, tutorial: 'normal', name: 'Anna' }); code = r.code; return r; });
await check('Fremder liest meta', assertSucceeds(X.raw.ref(PATHS.meta(code)).get()));
await check('Fremder liest players NICHT', assertFails(X.raw.ref(PATHS.players(code)).get()));
await check('Fremder liest match NICHT', assertFails(X.raw.ref(PATHS.matchPublic(code)).get()));
await check('Besetzter Code: Transaktion scheitert (anderer Code wird gesucht)', (async () => {
  const r = await X.transaction(PATHS.room(code), () => ({ meta: { hostId: 'mallory' } })).catch(() => ({ committed: false }));
  if (r.committed) throw new Error('übernommen');
})());
await ok('Bob tritt bei', () => joinRoom(B, code, 'Bob'));
await ok('Cleo tritt bei', () => joinRoom(C, code, 'Cleo'));
await ok('Dario tritt bei', () => joinRoom(D, code, 'Dario'));
await check('Mitglied liest players', assertSucceeds(B.raw.ref(PATHS.players(code)).get()));
await check('Mitglied liest NICHT den ganzen Raum', assertFails(B.raw.ref(PATHS.room(code)).get()));
await check('Bob schreibt NICHT in Annas Eintrag', assertFails(B.raw.ref(PATHS.player(code, 'alice') + '/name').set('Hacker')));
await check('Bob schreibt meta NICHT', assertFails(B.raw.ref(PATHS.meta(code) + '/lives').set(5)));
await check('Bob schreibt match NICHT', assertFails(B.raw.ref(PATHS.matchPublic(code)).set({ phase: 'x' })));
await check('Bob überschreibt den Raum NICHT', assertFails(B.raw.ref(PATHS.room(code)).set({ meta: { hostId: 'bob' }, players: { bob: { name: 'b', connected: true, lastSeen: 1 } } })));
await check('eigenes ready', assertSucceeds(B.raw.ref(PATHS.ready(code, 'bob')).set(true)));
await check('fremdes ready NICHT', assertFails(B.raw.ref(PATHS.ready(code, 'cleo')).set(true)));
await check('Ping', assertSucceeds(C.raw.ref(PATHS.pings(code)).push({ uid: 'cleo', cellX: 3, cellY: 4, kind: 'angriff', at: TS })));
await ok('Anwesenheit (onDisconnect registrieren)', async () => { keepPresence(B, code); await sleep(200); });
await check('Fünfter kommt nicht rein (voll)', (async () => { const r = await joinRoom(X, code, 'Mal'); if (r.ok) throw new Error('drin'); })());
await ok('Bob geht', () => leaveRoom(B, code));
await ok('Mallory jetzt drin', () => joinRoom(X, code, 'Mal'));
await check('Team wechseln (voll → Meldung)', (async () => { const r = await switchSide(X, code, 0); console.log('    (switch:', r.ok ? 'ok' : r.reason, ')'); })());
await check('nur Host startet', (async () => { const r = await startRoom(C, code); if (r.ok) throw new Error('Cleo durfte'); })());
await ok('Host startet', () => startRoom(A, code));
await check('Spät-Beitritt NICHT (läuft)', assertFails(net('zoe').raw.ref(PATHS.player(code, 'zoe')).set({ name: 'Zoe', connected: true, lastSeen: 1 })));
await ok('Host verlässt: Nachfolger', () => leaveRoom(A, code));
console.log('  hostId jetzt', (await C.get(PATHS.meta(code))).hostId);
await env.withSecurityRulesDisabled(async (ctx) => {
  const admin = ctx.database();
  const expire = () => admin.ref(PATHS.meta(code) + '/createdAt').set(Date.now() - 7 * 3600 * 1000);
  await check('alter Raum über 6 h: frei für neuen Host', (async () => {
    await expire();
    const r = await net('neu').transaction(PATHS.room(code), () => ({ meta: { hostId: 'neu', mode: '1v1', lives: 3, tutorial: 'kurz', createdAt: Date.now(), state: 'lobby', seed: 1, version: 1 }, players: { neu: { name: 'Neu', side: 0, slot: 0, connected: true, lastSeen: Date.now(), color: 'blau' } } }));
    if (!r.committed) throw new Error('nicht übernommen');
  })());
  await check('Mitglied eines abgelaufenen Raums schreibt nicht mehr', (async () => {
    await expire();
    await assertFails(net('neu').raw.ref(PATHS.matchPublic(code)).set({ a: 1 }));
  })());
});

console.log('Teil 2: Netz-Match 1vs1');
const H = net('hana'), G = net('gabi');
let c2;
await ok('1vs1-Raum', async () => { const r = await createRoom(H, { mode: '1v1', lives: 2, tutorial: 'kurz', name: 'Hana' }); c2 = r.code; return r; });
await ok('Gabi tritt bei', () => joinRoom(G, c2, 'Gabi'));
keepPresence(H, c2); keepPresence(G, c2);
await sleep(300);
const host = new NetMatchHost(H, c2, { log: (m) => console.log('    [Host]', m) });
await ok('Host startet Match (meta + match)', () => startRoom(H, c2, (meta, players) => host.start(meta, players)));
const cH = new NetMatchClient(H, c2, { side: 0, slot: 0 }).listen();
const cG = new NetMatchClient(G, c2, { side: 1, slot: 0 }).listen();
const rejects = [];
cG.onReject = (r) => rejects.push(r);
await sleep(800);
await check('Clients haben ihre Daten', (async () => { if (!cH.ready || !cG.ready) throw new Error('fehlt'); })());
await check('Gabi liest eigene Seite', assertSucceeds(G.raw.ref(PATHS.side(c2, 1)).get()));
await check('Gabi liest Hanas Seite NICHT (Raid)', assertFails(G.raw.ref(PATHS.side(c2, 0)).get()));
await check('Gabi liest Aktionen NICHT', assertFails(G.raw.ref(PATHS.actions(c2)).get()));
await check('Host liest Aktionen', assertSucceeds(H.raw.ref(PATHS.actions(c2)).get()));
await check('Gabi schreibt actionsResult NICHT', assertFails(G.raw.ref(PATHS.actionsResult(c2) + '/x').set({ ok: true })));
await check('Aktion als Text mit eigener uid', assertSucceeds(G.raw.ref(PATHS.actions(c2)).push({ uid: 'gabi', action: '{"type":"x"}', clientTs: TS })));
await check('Aktion mit fremder uid NICHT', assertFails(G.raw.ref(PATHS.actions(c2)).push({ uid: 'hana', action: '{}', clientTs: TS })));
await check('Input in eigenen Kampf', assertSucceeds(G.raw.ref(PATHS.inputs(c2, '9_lager_1')).push({ uid: 'gabi', kind: 'surrender', playerId: 3, seq: 9, tick: 1, execTick: 1 })));
await check('Input in fremden Kampf NICHT', assertFails(G.raw.ref(PATHS.inputs(c2, '1_lager_0')).push({ uid: 'gabi', kind: 'surrender', playerId: 3, seq: 0, tick: 1, execTick: 1 })));
await check('Ergebnis für Hanas Kampf NICHT', assertFails(G.raw.ref(PATHS.result(c2, '1_lager_0')).set({ stars: 3, percent: 100, ticks: 1, checksum: 1 })));
await check('Urteil (verdict) schreibt nur der Host', assertFails(G.raw.ref(PATHS.verdict(c2, '1_lager_1')).set({ ok: true })));
await check('Gabi baut im Raid: Host lehnt ab, Grund kommt an', (async () => {
  cG.send({ type: 'placeNew', building: 'mauer', x: 1, y: 1 });
  for (let i = 0; i < 20 && rejects.length === 0; i++) { host.tick(); await sleep(100); }
  if (!rejects.length) throw new Error('keine Ablehnung');
  console.log('    (Grund:', rejects[0], ')');
})());
await check('Bot meldet Raid, Host rechnet nach (Prüfsumme)', (async () => {
  const bot = new NetBot(cG);
  for (let i = 0; i < 60; i++) { host.tick(); bot.tick(); await sleep(100); if (host.match.pendingResults['1']) break; }
  const v = await H.get(PATHS.verdict(c2, '1_lager_1'));
  console.log('    (Bot:', bot.log.join(' | '), '· Urteil:', JSON.stringify(v), ')');
  if (!host.match.pendingResults['1']) throw new Error('nicht übernommen');
  if (!v?.ok) throw new Error('Prüfsumme stimmt nicht');
})());
host.stop();
await env.withSecurityRulesDisabled(async (ctx) => {
  const admin = ctx.database();
  await admin.ref(PATHS.matchPublic(c2) + '/phase').set('lock');
  await admin.ref(PATHS.snapshot(c2, 1, 0)).set({ state: '{}' });
  await check('Sperre: Gabi liest Hanas Snapshot', assertSucceeds(G.raw.ref(PATHS.snapshot(c2, 1, 0)).get()));
  await check('Sperre: Hanas Seite noch geheim', assertFails(G.raw.ref(PATHS.side(c2, 0)).get()));
  await admin.ref(PATHS.matchPublic(c2) + '/phase').set('pvp');
  await check('PvP: Gabi liest Hanas Seite', assertSucceeds(G.raw.ref(PATHS.side(c2, 0)).get()));
  await admin.ref(PATHS.matchPublic(c2)).update({ phase: 'buildA', ante: 2 });
  await check('Nächste Ante: wieder geheim', assertFails(G.raw.ref(PATHS.side(c2, 0)).get()));
  await check('Snapshot der alten Ante bleibt lesbar', assertSucceeds(G.raw.ref(PATHS.snapshot(c2, 1, 0)).get()));
});
cH.stop(); cG.stop();
console.log(fail ? `${fail} FEHLER` : 'alle Regeln-Tests bestanden');
await env.cleanup();
process.exit(fail ? 1 : 0);
