// Prüft database.rules.json im echten Firebase-Emulator (nicht Teil von npm test).
// Anleitung: docs/FIREBASE.md, Abschnitt «Regeln lokal prüfen».
// Teil 1: Lobby und Raum. Teil 2: Netz-Match 1vs1 mit echtem Host, Client und Bot.
// Teil 3: 2vs2 (Sperren, Cursor, Chat, Pings, Ergebnisse pro Spieler, Herzschläge).
// Teil 4: Robustheit (Host-Herzschlag, hostState, Host-Wechsel, dropped, Aufräumen, Version).
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
const { createRoom, joinRoom, switchSide, startRoom, leaveRoom, keepPresence } = await import('../src/net/room.js');
const { PATHS } = await import('../src/net/db.js');
const { CONFIG } = await import('../src/config.js');
const { takeOver } = await import('../src/net/host-watch.js');
const { removeIfDone } = await import('../src/net/room.js');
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
    const r = await net('neu').transaction(PATHS.room(code), () => ({ meta: { hostId: 'neu', mode: '1v1', lives: 3, tutorial: 'kurz', createdAt: Date.now(), state: 'lobby', seed: 1, version: CONFIG.net.gameVersion }, players: { neu: { name: 'Neu', side: 0, slot: 0, connected: true, lastSeen: Date.now(), color: 'blau' } } }));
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
await check('Ergebnis für Hanas Kampf NICHT', assertFails(G.raw.ref(PATHS.result(c2, '1_lager_0', 'gabi')).set({ stars: 3, percent: 100, ticks: 1, checksum: 1 })));
await check('Ergebnis unter fremder uid NICHT', assertFails(G.raw.ref(PATHS.result(c2, '1_lager_1', 'hana')).set({ stars: 3, percent: 100, ticks: 1, checksum: 1 })));
await check('Herzschlag (clock) in eigenen Kampf', assertSucceeds(G.raw.ref(PATHS.inputs(c2, '9_lager_1')).push({ uid: 'gabi', kind: 'clock', playerId: 3, tick: 4 })));
await check('Befehl ohne execTick NICHT', assertFails(G.raw.ref(PATHS.inputs(c2, '9_lager_1')).push({ uid: 'gabi', kind: 'deploy', playerId: 3, tick: 4 })));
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

console.log('Teil 3: 2vs2 im Team');
const P = [net('t1'), net('t2'), net('t3'), net('t4')];
let c3;
await ok('2vs2-Raum', async () => { const r = await createRoom(P[0], { mode: '2v2', lives: 2, tutorial: 'kurz', name: 'T1' }); c3 = r.code; return r; });
for (let i = 1; i < 4; i++) await ok(`T${i + 1} tritt bei`, () => joinRoom(P[i], c3, `T${i + 1}`));
const pl = await P[0].get(PATHS.players(c3));
const sideOf = (n) => pl[n.uid].side;
const mate = P.find((n) => n !== P[0] && sideOf(n) === sideOf(P[0]));
const foe = P.find((n) => sideOf(n) !== sideOf(P[0]));
const s0 = sideOf(P[0]), s1 = 1 - s0;
console.log(`    (Team ${s0}: t1 + ${mate.uid}, Gegner z. B. ${foe.uid})`);
const lockP = (id) => PATHS.lock(c3, s0, id);
await check('Sperre setzen', assertSucceeds(P[0].raw.ref(lockP(5)).set({ uid: 't1', at: Date.now() })));
await check('Partner überschreibt frische Sperre NICHT', assertFails(mate.raw.ref(lockP(5)).set({ uid: mate.uid, at: Date.now() })));
await check('Partner löscht fremde Sperre NICHT', assertFails(mate.raw.ref(lockP(5)).remove()));
await check('Sperre unter fremder uid NICHT', assertFails(mate.raw.ref(lockP(6)).set({ uid: 't1', at: Date.now() })));
await check('Partner liest Sperren', assertSucceeds(mate.raw.ref(PATHS.locks(c3, s0)).get()));
await check('Gegner liest Sperren NICHT', assertFails(foe.raw.ref(PATHS.locks(c3, s0)).get()));
await check('Gegner sperrt im fremden Team NICHT', assertFails(foe.raw.ref(lockP(7)).set({ uid: foe.uid, at: Date.now() })));
await check('Eigene Sperre loslassen', assertSucceeds(P[0].raw.ref(lockP(5)).remove()));
await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(lockP(8)).set({ uid: 't1', at: Date.now() - 11000 }); });
await check('Abgelaufene Sperre (über 10 s) darf der Partner übernehmen', assertSucceeds(mate.raw.ref(lockP(8)).set({ uid: mate.uid, at: Date.now() })));
await check('Transaktion: Sperre nur einmal', (async () => {
  const fn = (cur) => (cur ? undefined : { uid: 't1', at: Date.now() });
  const a = await P[0].transaction(lockP(9), fn);
  const b = await mate.transaction(lockP(9), (cur) => (cur ? undefined : { uid: mate.uid, at: Date.now() }));
  if (!a.committed || b.committed) throw new Error(`a=${a.committed} b=${b.committed}`);
})());
await check('Eigener Cursor', assertSucceeds(P[0].raw.ref(PATHS.cursors(c3, s0) + '/t1').set({ x: 3.5, y: 4, at: Date.now() })));
await check('Cursor des Partners schreiben NICHT', assertFails(P[0].raw.ref(PATHS.cursors(c3, s0) + '/' + mate.uid).set({ x: 1, y: 1, at: 1 })));
await check('Gegner liest Cursor NICHT', assertFails(foe.raw.ref(PATHS.cursors(c3, s0)).get()));
await check('Schnell-Chat', assertSucceeds(P[0].raw.ref(PATHS.chat(c3, s0)).push({ uid: 't1', msg: 2, at: Date.now() })));
await check('Chat mit eigenem Text NICHT', assertFails(P[0].raw.ref(PATHS.chat(c3, s0)).push({ uid: 't1', msg: 'hallo', at: Date.now() })));
await check('Chat-Nummer ausserhalb NICHT', assertFails(P[0].raw.ref(PATHS.chat(c3, s0)).push({ uid: 't1', msg: 99, at: Date.now() })));
await check('Gegner liest Chat NICHT', assertFails(foe.raw.ref(PATHS.chat(c3, s0)).get()));
const myKey = `1_lager_${s0}`, foeKey = `1_lager_${s1}`;
await check('Ping im eigenen Kampf', assertSucceeds(mate.raw.ref(PATHS.pings(c3, myKey)).push({ uid: mate.uid, cellX: 3, cellY: 4, kind: 0, at: Date.now() })));
await check('Partner liest Pings', assertSucceeds(P[0].raw.ref(PATHS.pings(c3, myKey)).get()));
await check('Gegner liest Pings NICHT', assertFails(foe.raw.ref(PATHS.pings(c3, myKey)).get()));
await check('Ping in fremden Kampf NICHT', assertFails(P[0].raw.ref(PATHS.pings(c3, foeKey)).push({ uid: 't1', cellX: 1, cellY: 1, kind: 1, at: Date.now() })));
await check('Beide Partner melden ihr Ergebnis', (async () => {
  const r = { stars: 1, percent: 50, ticks: 300, checksum: 7 };
  await assertSucceeds(P[0].raw.ref(PATHS.result(c3, myKey, 't1')).set(r));
  await assertSucceeds(mate.raw.ref(PATHS.result(c3, myKey, mate.uid)).set(r));
})());
await check('Ergebnis zweimal NICHT', assertFails(P[0].raw.ref(PATHS.result(c3, myKey, 't1')).set({ stars: 3, percent: 100, ticks: 1, checksum: 1 })));
await check('«zu spät» melden', assertSucceeds(P[0].raw.ref(PATHS.late(c3, myKey) + '/k1').set({ uid: 't1', from: mate.uid, tick: 40 })));
await check('«zu spät» im fremden Kampf NICHT', assertFails(P[0].raw.ref(PATHS.late(c3, foeKey) + '/k1').set({ uid: 't1', from: foe.uid, tick: 40 })));
console.log('Teil 4: Robustheit (Prompt 22)');
await check('Host schreibt Herzschlag', assertSucceeds(H.raw.ref(PATHS.meta(c2) + '/hostHeartbeat').set(TS)));
await check('Gabi schreibt Herzschlag NICHT', assertFails(G.raw.ref(PATHS.meta(c2) + '/hostHeartbeat').set(TS)));
await check('hostState: Host liest', assertSucceeds(H.raw.ref(PATHS.hostState(c2)).get()));
await check('hostState: Gabi liest NICHT', assertFails(G.raw.ref(PATHS.hostState(c2)).get()));
await check('hostState: Gabi schreibt NICHT', assertFails(G.raw.ref(PATHS.hostState(c2)).set({ state: '{}' })));
const pl2 = await G.get(PATHS.players(c2));
await check('Übernahme bei frischem Herzschlag NICHT', (async () => { if (await takeOver(G, c2, 'hana', pl2)) throw new Error('übernommen'); })());
await check('Übernahme direkt geschrieben NICHT', assertFails(G.raw.ref(PATHS.meta(c2) + '/hostId').set('gabi')));
await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(PATHS.meta(c2) + '/hostHeartbeat').set(Date.now() - 6000); });
await check('Übernahme mit anderem seed NICHT', assertFails(G.raw.ref(PATHS.meta(c2)).update({ hostId: 'gabi', seed: 42 })));
await check('Herzschlag über 5 s alt: Gabi übernimmt (Transaktion)', (async () => { if (!(await takeOver(G, c2, 'hana', pl2))) throw new Error('nicht übernommen'); })());
await check('Fremder übernimmt NICHT', assertFails(X.raw.ref(PATHS.meta(c2) + '/hostId').set('mallory')));
await check('neuer Host liest hostState', assertSucceeds(G.raw.ref(PATHS.hostState(c2)).get()));
await check('alter Host liest hostState NICHT mehr', assertFails(H.raw.ref(PATHS.hostState(c2)).get()));
const dk = '9_lager_0';
await check('Host trägt Hana als getrennt ein', assertSucceeds(G.raw.ref(PATHS.dropped(c2, dk) + '/hana').set({ key: '-abc', tick: 40 })));
await check('getrennt nur einmal', assertFails(G.raw.ref(PATHS.dropped(c2, dk) + '/hana').set({ key: '-xyz', tick: 90 })));
await check('Hana trägt sich bei Rückkehr selbst ein', assertSucceeds(H.raw.ref(PATHS.dropped(c2, '9_pvp_0') + '/hana').set({ key: '', tick: 0 })));
await check('Hana trägt Gabi NICHT ein', assertFails(H.raw.ref(PATHS.dropped(c2, '9_lager_1') + '/gabi').set({ key: '', tick: 0 })));
await check('getrennt ohne tick NICHT', assertFails(G.raw.ref(PATHS.dropped(c2, '9_pvp_1') + '/hana').set({ key: '' })));
await check('Raum löschen während Match NICHT', assertFails(G.raw.ref(PATHS.room(c2)).remove()));
await check('Host beendet (finishedAt)', assertSucceeds(G.raw.ref(PATHS.meta(c2)).update({ state: 'finished', finishedAt: TS })));
await check('Nicht-Host löscht beendeten Raum NICHT', assertFails(H.raw.ref(PATHS.room(c2)).remove()));
await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(PATHS.meta(c2) + '/finishedAt').set(Date.now() - 11 * 60000); });
await check('Host räumt nach 10 min auf (removeIfDone)', (async () => {
  if (!(await removeIfDone(G, c2))) throw new Error('nicht gelöscht');
  await env.withSecurityRulesDisabled(async (ctx) => { if ((await ctx.database().ref(PATHS.room(c2)).get()).exists()) throw new Error('noch da'); });
})());
await env.withSecurityRulesDisabled(async (ctx) => {
  await ctx.database().ref(PATHS.meta(code)).update({ state: 'finished', finishedAt: Date.now() - 11 * 60000 });
});
await check('beendeter Raum nach 10 min: Code frei für neuen Host', (async () => {
  const r = await net('neu2').transaction(PATHS.room(code), () => ({ meta: { hostId: 'neu2', mode: '1v1', lives: 3, tutorial: 'kurz', createdAt: Date.now(), state: 'lobby', seed: 1, version: CONFIG.net.gameVersion }, players: { neu2: { name: 'Neu', side: 0, slot: 0, connected: true, lastSeen: Date.now(), color: 'blau' } } }));
  if (!r.committed) throw new Error('nicht übernommen');
})());
await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(PATHS.meta(c3) + '/version').set('0.1.0'); });
await check('alte Version: «Bitte Spiel aktualisieren»', (async () => {
  const r = await joinRoom(net('alt'), c3, 'Alt');
  if (r.ok || !r.update) throw new Error(JSON.stringify(r));
})());
console.log(fail ? `${fail} FEHLER` : 'alle Regeln-Tests bestanden');
await env.cleanup();
process.exit(fail ? 1 : 0);
