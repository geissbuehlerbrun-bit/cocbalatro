/**
 * Tests für die Menüs (Prompt 24): Nachschlagen-Tabellen stimmen mit CONFIG,
 * Replays (Packen/Entpacken mit gleicher Prüfsumme, Speicher hält die
 * letzten 20 Matches, Teilen-Code hin und zurück, fremde Codes werden
 * geprüft), Aufzeichnung über die Match-Ansicht, Revanche im Netz,
 * Einstellungen (Qualität, Linkshänder), Texte (Schweizer «ss»),
 * Pixel-Wischen.
 * Aufruf: npm test
 */
import { readdirSync, readFileSync } from 'node:fs';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';

/** Speicher-Attrappe (localStorage); optional mit Grenze in Zeichen. */
class MemoryStorage {
  /** @param {number} [limit] */
  constructor(limit = Infinity) { this.map = new Map(); this.limit = limit; }
  /** @param {string} k */
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  /** @param {string} k @param {string} v */
  setItem(k, v) {
    if (v.length > this.limit) throw new Error('QuotaExceededError');
    this.map.set(k, String(v));
  }
  /** @param {string} k */
  removeItem(k) { this.map.delete(k); }
}
const LOCAL = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: LOCAL, configurable: true });

const { CONFIG } = await import('../src/config.js');
const { createBattle, replayBattle, runFast } = await import('../src/core/battle.js');
const { buildKoboldVillage, koboldLoot } = await import('../src/core/kobold.js');
const { queueSimpleAttack } = await import('../src/core/kobold-bot.js');
const { lookupTables, counterRows } = await import('../src/ui/menus/lookup-data.js');
const store = await import('../src/ui/replay-store.js');
const { encodeReplay, decodeReplay, shareLink } = await import('../src/ui/replay-code.js');
const { sceneView } = await import('../src/ui/match-session.js');
const { SETTINGS, cycleQuality, handX, loadSettings, qualityLevel, toggleSetting } = await import('../src/ui/settings.js');
const { PixelWipe } = await import('../src/ui/transition.js');
const { MemoryHub } = await import('../src/net/memory-db.js');
const { PATHS } = await import('../src/net/db.js');
const { createRematch, createRoom, joinRoom } = await import('../src/net/room.js');

console.log('src/ui/menus – Tests');

/** @type {Array<[string, () => Promise<void>]>} */
const later = [];

/** Ein kleiner echter Kampf (Kobold-Festung, einfacher Angriff). */
function sampleBattle(seed = 5) {
  const params = {
    defenderVillage: buildKoboldVillage('festung', 'festung-1', 2),
    attackerArmy: { troops: { krieger: 20, bogenschuetze: 10, magier: 2 } },
    seed, mode: /** @type {const} */ ('kobold'), koboldLoot: koboldLoot('festung', 2), durationSeconds: 60,
  };
  const b = createBattle(params);
  queueSimpleAttack(b, 1);
  const result = runFast(b);
  return { params, inputs: b.inputs, result };
}

test('Nachschlagen: Truppenwerte kommen aus CONFIG', () => {
  const troops = lookupTables().find((t) => t.key === 'troops');
  assert(troops, 'Tabelle Truppen');
  const trainable = Object.entries(CONFIG.troops).filter(([, t]) => t.trainable);
  assertEqual(troops.rows.length, trainable.length, 'eine Zeile je ausbildbare Truppe');
  for (const row of troops.rows) {
    const t = CONFIG.troops[row.id];
    assert(row.cells[0].startsWith(t.name), `Name ${row.id}`);
    assertEqual(row.cells[2], String(t.hp), `HP ${row.id}`);
  }
});

test('Nachschlagen: alle Tabellen gefüllt, Konter-Zeilen je Truppe', () => {
  for (const t of lookupTables()) {
    assert(t.rows.length > 0, `${t.title} hat Zeilen`);
    for (const r of t.rows) assertEqual(r.cells.length, t.cols.length, `${t.title}/${r.id} Spaltenzahl`);
  }
  const counters = counterRows();
  assert(counters.length >= 6 && counters.every((c) => c.name && c.counter), 'Konter-Tabelle');
});

test('Replay: Packen und Entpacken ergibt dieselbe Prüfsumme', () => {
  const s = sampleBattle();
  const rb = store.makeReplayBattle({ kind: 'festung', ante: 2, title: 'Test', ...s });
  const again = replayBattle(store.unpackParams(rb.p), store.unpackInputs(rb.i));
  assertEqual(again.checksum, s.result.checksum, 'Prüfsumme');
  assert(store.validReplayBattle(rb), 'gültig');
  assert(JSON.stringify(rb).length < 6000, `klein (${JSON.stringify(rb).length} Zeichen)`);
});

test('Replay: fremde Einträge werden geprüft', () => {
  const rb = store.makeReplayBattle({ kind: 'festung', ante: 2, title: 'Test', ...sampleBattle() });
  const bad = (/** @type {(r: any) => void} */ f) => { const c = JSON.parse(JSON.stringify(rb)); f(c); return store.validReplayBattle(c); };
  assert(!bad((c) => { c.p.b[0][1] = 'atombombe'; }), 'unbekanntes Gebäude');
  assert(!bad((c) => { c.p.a = { drache: 999 }; }), 'unbekannte Truppe');
  assert(!bad((c) => { c.i.push([0, 1, 1, 1, 1, 'krieger', 99, 99]); }), 'Feld ausserhalb');
  assert(!bad((c) => { c.p.m = 'cheat'; }), 'Modus');
  assert(!store.validReplayBattle(null), 'null');
});

test('Replay-Speicher: höchstens die letzten 20 Matches, neueste zuerst', () => {
  const mem = new MemoryStorage();
  const s = sampleBattle();
  let clock = 1000;
  for (let n = 0; n < 25; n++) {
    const rec = new store.ReplayRecorder(mem, { mode: 'single', opponent: `KI ${n}` }, () => clock++);
    rec.add({ kind: 'lager', ante: 1, title: 'x', ...s });
    rec.finish(n % 2 ? 'win' : 'loss');
  }
  const list = store.loadReplays(mem);
  assertEqual(list.length, CONFIG.menus.replayMatches, 'Anzahl');
  assertEqual(list[0].opponent, 'KI 24', 'neuestes zuerst');
  assertEqual(list[0].outcome, 'loss', 'Ergebnis gespeichert');
  assertEqual(list[1].outcome, 'win', 'Ergebnis gespeichert (2)');
  store.removeReplay(mem, list[0].id);
  assertEqual(store.loadReplays(mem).length, CONFIG.menus.replayMatches - 1, 'löschen');
});

test('Replay-Speicher: ist er voll, fallen die ältesten weg', () => {
  const s = sampleBattle();
  const one = JSON.stringify(store.makeReplayBattle({ kind: 'lager', ante: 1, title: 'x', ...s })).length;
  const mem = new MemoryStorage(one * 5);
  for (let n = 0; n < 8; n++) {
    const rec = new store.ReplayRecorder(mem, { mode: 'single', opponent: `KI ${n}` }, () => n);
    rec.add({ kind: 'lager', ante: 1, title: 'x', ...s });
  }
  const list = store.loadReplays(mem);
  assert(list.length >= 3 && list.length < 8, `gekürzt auf ${list.length}`);
  assertEqual(list[0].opponent, 'KI 7', 'das neueste bleibt');
});

test('Match-Ansicht zeichnet Kämpfe auf (eigener Kampf + Gegner-PvP), Zuschauer nicht', () => {
  LOCAL.map.clear();
  /** @type {any[]} */
  const shown = [];
  const scenes = { overlay: null, go: (/** @type {string} */ name, /** @type {any} */ p) => shown.push([name, p]) };
  const view = sceneView(/** @type {any} */ (scenes), { myLives: () => 3, end: () => {}, toMenu: () => {}, replays: { mode: 'single', opponent: 'KI' } });
  const s = sampleBattle(9);
  const opp = sampleBattle(11);
  let done = 0;
  view.battle({ params: s.params, kind: 'lager', title: 'Lager', ante: 1, onDone: () => { done++; } });
  shown.at(-1)[1].onEnd({ params: s.params, inputs: s.inputs, result: s.result });
  shown.at(-1)[1].onDone({ result: s.result, inputs: s.inputs });
  assertEqual(done, 1, 'onDone weitergereicht');
  view.battle({ params: s.params, title: 'Gegner', ante: 1, pvp: { lives: [3, 3], opponent: opp }, onDone: () => {} });
  shown.at(-1)[1].onDone({ result: s.result, inputs: s.inputs });
  view.battle({ params: s.params, title: 'Zuschauer', ante: 1, spectator: true, onDone: () => {} });
  shown.at(-1)[1].onDone?.({ result: s.result, inputs: s.inputs });
  view.end({ outcome: 'win' });
  const list = store.loadReplays(LOCAL);
  assertEqual(list.length, 1, 'ein Match');
  assertEqual(list[0].battles.map((b) => b.kind).join(','), 'lager,pvp,pvpOpp', 'Kampfarten');
  assertEqual(list[0].outcome, 'win', 'Ergebnis');
  const oppAgain = replayBattle(store.unpackParams(list[0].battles[2].p), store.unpackInputs(list[0].battles[2].i));
  assertEqual(oppAgain.checksum, opp.result.checksum, 'Gegner-Angriff abspielbar');
});

later.push(['Teilen: Code hin und zurück, kaputte Codes → null', async () => {
  const s = sampleBattle();
  const rb = store.makeReplayBattle({ kind: 'festung', ante: 2, title: 'Festung', ...s });
  const code = await encodeReplay(rb, { opponent: 'Anna' });
  assert(code.length < CONFIG.menus.shareMaxChars, `Code kurz genug (${code.length})`);
  assert(/^[zj][A-Za-z0-9_-]+$/.test(code), 'URL-sicher');
  const d = await decodeReplay(code);
  assert(d && d.opponent === 'Anna' && store.validReplayBattle(d.battle), 'entpackt');
  const again = replayBattle(store.unpackParams(d.battle.p), store.unpackInputs(d.battle.i));
  assertEqual(again.checksum, s.result.checksum, 'gleiche Prüfsumme');
  assertEqual(await decodeReplay('zabc'), null, 'kaputt');
  assertEqual(await decodeReplay('x123'), null, 'unbekannt');
  assertEqual(await decodeReplay(`j${'A'.repeat(CONFIG.menus.shareMaxChars + 5)}`), null, 'zu lang');
  assertEqual(shareLink('zAB', { origin: 'https://x.ch', pathname: '/spiel/' }), 'https://x.ch/spiel/?replay=zAB', 'Link');
}]);

later.push(['Revanche: Host öffnet neuen Raum mit gleichen Optionen, alter Raum zeigt dorthin', async () => {
  const hub = new MemoryHub();
  const a = hub.client('A');
  const b = hub.client('B');
  const r = await createRoom(a, { mode: '1v1', lives: 4, tutorial: 'kurz', name: 'Anna' });
  assert(r.ok, 'Raum');
  const code = /** @type {any} */ (r).code;
  assert((await joinRoom(b, code, 'Ben')).ok, 'Ben tritt bei');
  assert(!(await createRematch(b, code, 'Ben')).ok, 'nur der Host');
  const m = await createRematch(a, code, 'Anna');
  assert(m.ok, 'Revanche-Raum');
  const next = /** @type {any} */ (m).code;
  assert(next !== code, 'neuer Code');
  const meta = await a.get(PATHS.meta(next));
  assertEqual(`${meta.mode}/${meta.lives}/${meta.tutorial}`, '1v1/4/kurz', 'gleiche Optionen');
  assertEqual((await a.get(PATHS.meta(code))).rematch, next, 'meta.rematch');
  assertEqual(/** @type {any} */ (await createRematch(a, code, 'Anna')).code, next, 'zweimal drücken → derselbe Raum');
  assert((await joinRoom(b, next, 'Ben')).ok, 'Ben folgt');
}]);

test('Regeln: meta.rematch ist erlaubt (nur ein Raum-Code)', () => {
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));
  const v = rules.rules.rooms.$code.meta.rematch?.['.validate'] ?? '';
  assert(v.includes('matches') && v.includes(String(CONFIG.net.roomCodeLength)), 'Regel vorhanden');
});

test('Einstellungen: Qualität schaltet Partikel, Leuchten und FPS', () => {
  const before = SETTINGS.quality;
  const seen = new Set();
  for (let i = 0; i < 3; i++) {
    cycleQuality();
    seen.add(SETTINGS.quality);
    assertEqual(SETTINGS.particles, qualityLevel().particles, 'Partikel folgen der Stufe');
  }
  assertEqual(seen.size, 3, 'drei Stufen');
  SETTINGS.quality = 'sparsam';
  assert(!SETTINGS.glow && qualityLevel().fps === 30 && SETTINGS.particles < 1, 'Sparsam: kein Leuchten, 30 FPS');
  SETTINGS.quality = before;
  assert(!Object.keys(SETTINGS).includes('particles'), 'abgeleitete Werte werden nicht gespeichert');
});

test('Einstellungen: Linkshänder spiegelt, laden verwirft Unsinn', () => {
  const was = SETTINGS.leftHanded;
  if (SETTINGS.leftHanded) toggleSetting('leftHanded');
  assertEqual(handX(40, 400), 40, 'rechtshändig');
  toggleSetting('leftHanded');
  assertEqual(handX(40, 400), 360, 'gespiegelt');
  if (SETTINGS.leftHanded !== was) toggleSetting('leftHanded');
  const mem = new MemoryStorage();
  mem.setItem('koboldraid.settings', JSON.stringify({ quality: 'ultra', shake: 'ja', leftHanded: true }));
  const s = loadSettings(/** @type {any} */ (mem));
  assertEqual(`${s.quality}/${s.shake}/${s.leftHanded}`, 'hoch/true/true', 'nur gültige Werte');
});

test('Texte: Schweizer Rechtschreibung (kein ß) in texts.js und den Menüs', () => {
  const dir = new URL('../src/ui/menus/', import.meta.url);
  const files = [new URL('../src/ui/texts.js', import.meta.url), ...readdirSync(dir).map((f) => new URL(f, dir))];
  for (const f of files) assert(!readFileSync(f, 'utf8').includes('ß'), `ß in ${f.pathname}`);
});

test('Pixel-Wischen dauert CONFIG.menus.wipeMs', () => {
  const w = new PixelWipe();
  w.begin(null, 1000);
  assert(w.active(1000 + CONFIG.menus.wipeMs - 1), 'läuft');
  assert(!w.active(1000 + CONFIG.menus.wipeMs), 'fertig');
  assertEqual(CONFIG.menus.wipeMs, 300, '0.3 s');
});

for (const [name, fn] of later) {
  // eslint-disable-next-line no-await-in-loop
  await fn().then(() => test(name, () => {}), (err) => test(name, () => { throw err; }));
}
summary();
