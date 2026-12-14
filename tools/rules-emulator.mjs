// Prüft database.rules.json im echten Firebase-Emulator (nicht Teil von npm test).
// Anleitung: docs/FIREBASE.md, Abschnitt «Regeln lokal prüfen».
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
const R = '../src/net/room.js';
const { createRoom, joinRoom, switchSide, startRoom, leaveRoom, keepPresence, canStart } = await import(R);
const { PATHS } = await import('../src/net/db.js');
const env = await initializeTestEnvironment({ projectId: 'demo-kobold', database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9123 } });
const TS = { '.sv': 'timestamp' };
function net(uid) {
  const d = env.authenticatedContext(uid).database();
  return { uid, offline: false, ref: (p) => d.ref(p),
    set: (p, v) => d.ref(p).set(v), update: (p, v) => d.ref(p).update(v), remove: (p) => d.ref(p).remove(),
    get: async (p) => (await d.ref(p).get()).val(),
    onValue: (p, cb) => { const f = (s) => cb(s.val()); d.ref(p).on('value', f); return () => d.ref(p).off('value', f); },
    onChildAdded: (p, cb) => { const f = (s) => cb(s.key, s.val()); d.ref(p).on('child_added', f); return () => d.ref(p).off('child_added', f); },
    push: async (p, v) => { const r = d.ref(p).push(); await r.set(v); return r.key; },
    onDisconnect: (p) => { const o = d.ref(p).onDisconnect(); return { set: (v) => o.set(v), update: (v) => o.update(v), remove: () => o.remove(), cancel: () => o.cancel() }; },
    serverTimestamp: () => TS,
    transaction: async (p, fn) => { const r = await d.ref(p).transaction(fn); return { committed: r.committed, value: r.snapshot.val() }; },
    serverNow: () => Date.now(), onConnected: (cb) => { cb(true); return () => {}; }, goOffline() {}, goOnline() {}, raw: d };
}
let fail = 0;
const check = async (name, p) => { try { await p; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, e.message); } };
const ok = async (name, fn) => check(name, (async () => { const r = await fn(); if (r && r.ok === false) throw new Error(r.reason); })());

const A = net('alice'), B = net('bob'), C = net('cleo'), D = net('dario'), X = net('mallory');
let code;
await ok('Raum erstellen (Transaktion)', async () => { const r = await createRoom(A, { mode: '2v2', lives: 3, tutorial: 'normal', name: 'Anna' }); code = r.code; return r; });
await check('Fremder liest meta', assertSucceeds(X.raw.ref(PATHS.meta(code)).get()));
await check('Fremder liest players NICHT', assertFails(X.raw.ref(PATHS.players(code)).get()));
await check('Fremder liest match NICHT', assertFails(X.raw.ref(PATHS.match(code)).get()));
await ok('Bob tritt bei', () => joinRoom(B, code, 'Bob'));
await ok('Cleo tritt bei', () => joinRoom(C, code, 'Cleo'));
await ok('Dario tritt bei', () => joinRoom(D, code, 'Dario'));
await check('Mitglied liest alles', assertSucceeds(B.raw.ref(PATHS.room(code)).get()));
await check('Bob schreibt NICHT in Annas Eintrag', assertFails(B.raw.ref(PATHS.player(code, 'alice') + '/name').set('Hacker')));
await check('Bob schreibt meta NICHT', assertFails(B.raw.ref(PATHS.meta(code) + '/lives').set(5)));
await check('Bob schreibt match NICHT', assertFails(B.raw.ref(PATHS.match(code)).set({ phase: 'x' })));
await check('Bob überschreibt den Raum NICHT', assertFails(B.raw.ref(PATHS.room(code)).set({ meta: { hostId: 'bob' }, players: { bob: { name: 'b', connected: true, lastSeen: 1 } } })));
await check('Aktion mit eigener uid', assertSucceeds(B.raw.ref(PATHS.actions(code)).push({ uid: 'bob', action: { type: 'x' }, clientTs: 1 })));
await check('Aktion mit fremder uid NICHT', assertFails(B.raw.ref(PATHS.actions(code)).push({ uid: 'alice', action: { type: 'x' }, clientTs: 1 })));
await check('Fremder schreibt Aktion NICHT', assertFails(X.raw.ref(PATHS.actions(code)).push({ uid: 'mallory', action: { type: 'x' }, clientTs: 1 })));
await check('Input mit eigener uid', assertSucceeds(B.raw.ref(PATHS.inputs(code, '1-raidLager-0')).push({ uid: 'bob', type: 'krieger', cellX: 1, cellY: 2, tick: 5 })));
await check('Input mit fremder uid NICHT', assertFails(B.raw.ref(PATHS.inputs(code, '1-raidLager-0')).push({ uid: 'cleo', type: 'krieger', cellX: 1, cellY: 2, tick: 5 })));
await check('eigenes ready', assertSucceeds(B.raw.ref(PATHS.ready(code, 'bob')).set(true)));
await check('fremdes ready NICHT', assertFails(B.raw.ref(PATHS.ready(code, 'cleo')).set(true)));
await check('Ping', assertSucceeds(C.raw.ref(PATHS.pings(code)).push({ uid: 'cleo', cellX: 3, cellY: 4, kind: 'angriff', at: TS })));
const bSide = (await B.get(PATHS.player(code, 'bob'))).side;
await check('Snapshot eigenes Team', assertSucceeds(B.raw.ref(PATHS.snapshot(code, 1, bSide)).set({ v: 1 })));
await check('Snapshot fremdes Team NICHT', assertFails(B.raw.ref(PATHS.snapshot(code, 1, 1 - bSide)).set({ v: 1 })));
await check('Resultat fremdes Team NICHT', assertFails(B.raw.ref(PATHS.result(code, 'k', 1 - bSide)).set({ stars: 3, percent: 100, ticks: 1, checksum: 1 })));
await ok('Anwesenheit (onDisconnect registrieren)', async () => { keepPresence(B, code); await new Promise((r) => setTimeout(r, 200)); });
await check('Fünfter kommt nicht rein (voll)', (async () => { const r = await joinRoom(X, code, 'Mal'); if (r.ok) throw new Error('drin'); })());
await ok('Bob geht', () => leaveRoom(B, code));
await ok('Mallory jetzt drin', () => joinRoom(X, code, 'Mal'));
await check('Team wechseln', (async () => { const r = await switchSide(X, code, 0); console.log('    (switch:', r.ok ? 'ok' : r.reason, ')'); })());
await check('nur Host startet', (async () => { const r = await startRoom(C, code); if (r.ok) throw new Error('Cleo durfte'); })());
await ok('Host startet', () => startRoom(A, code));
await check('Spät-Beitritt NICHT (läuft)', assertFails(net('zoe').raw.ref(PATHS.player(code, 'zoe')).set({ name: 'Zoe', connected: true, lastSeen: 1 })));
await ok('Host verlässt: Nachfolger', () => leaveRoom(A, code));
console.log('  hostId jetzt', (await C.get(PATHS.meta(code))).hostId);
await check('alter Raum über 6 h: frei für neuen Host', (async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(PATHS.meta(code) + '/createdAt').set(Date.now() - 7 * 3600 * 1000); });
  const r = await net('neu').transaction(PATHS.room(code), (cur) => ({ meta: { hostId: 'neu', mode: '1v1', lives: 3, tutorial: 'kurz', createdAt: Date.now(), state: 'lobby', seed: 1, version: 1 }, players: { neu: { name: 'Neu', side: 0, slot: 0, connected: true, lastSeen: Date.now(), color: 'blau' } } }));
  if (!r.committed) throw new Error('nicht übernommen');
})());
await check('Mitglied eines abgelaufenen Raums liest nicht mehr', (async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await ctx.database().ref(PATHS.meta(code) + '/createdAt').set(Date.now() - 7 * 3600 * 1000); });
  await assertFails(net('neu').raw.ref(PATHS.match(code)).set({ a: 1 }));
})());
console.log(fail ? `${fail} FEHLER` : 'alle Regeln-Tests bestanden');
await env.cleanup();
process.exit(fail ? 1 : 0);
