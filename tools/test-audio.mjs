/**
 * Tests für den Ton (Prompt 23) mit einem nachgebauten AudioContext:
 * Entsperren nach Berührung, Kanäle und Lautstärken, Stimmen-Begrenzung
 * und Zusammenfassen, Stereo, jeder Sound ohne ungültige Werte, die drei
 * Musikstücke (Länge, Tonart, nahtlos), Sequencer mit Überblenden und
 * Tempo, Zuordnung der Kampf-Ereignisse, Haptik. Und: src/core kennt kein
 * Audio.
 * Aufruf: npm test
 */
import { readdirSync, readFileSync } from 'node:fs';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { ARMY_70, fullTownHall5Village } from './lib/fixtures.mjs';
import { CONFIG } from '../src/config.js';
import { AUDIO, AudioEngine, panFor } from '../src/audio/engine.js';
import { SFX, playSfx } from '../src/audio/sfx.js';
import { TRACKS, midi, parseLine, trackSeconds } from '../src/audio/tracks.js';
import { INSTRUMENTS, MusicPlayer, battleTrack, raidTempo } from '../src/audio/music.js';
import { BattleSound, soundFor, wallMaterial } from '../src/audio/battle-sound.js';
import { buzz, vibrate } from '../src/audio/haptics.js';
import { canDeployAt, createBattle, queueDeploy, step } from '../src/core/battle.js';

console.log('src/audio – Tests');

const A = CONFIG.audio;

/** AudioParam-Attrappe: prüft, was Web Audio ablehnen würde. */
class Param {
  constructor(v = 1) { this.value = v; this.calls = 0; }
  /** @param {number} v @param {number} t */
  check(v, t) {
    if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0) throw new Error(`ungültig: ${v} @ ${t}`);
    this.calls++;
  }
  setValueAtTime(v, t) { this.check(v, t); this.value = v; }
  linearRampToValueAtTime(v, t) { this.check(v, t); this.value = v; }
  exponentialRampToValueAtTime(v, t) { this.check(v, t); if (v <= 0) throw new Error(`exponentiell auf ${v}`); this.value = v; }
  setTargetAtTime(v, t, c) { this.check(v, t); if (!(c > 0)) throw new Error('Zeitkonstante'); this.value = v; }
  cancelScheduledValues(t) { this.check(0, t); }
}

/** Knoten-Attrappe. */
class Node {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.out = []; ctx.nodes[kind] = (ctx.nodes[kind] ?? 0) + 1; }
  connect(n) { this.out.push(n); return n; }
  disconnect() { this.out = []; }
}

class FakeContext {
  constructor() {
    this.currentTime = 0;
    this.state = 'suspended';
    this.sampleRate = 8000;
    /** @type {Record<string, number>} */
    this.nodes = {};
    this.destination = new Node(this, 'destination');
    this.started = 0;
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
  createStereoPanner() { const n = new Node(this, 'panner'); n.pan = new Param(0); return n; }
  createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Param(350); n.Q = new Param(1); n.type = 'lowpass'; return n; }
  createOscillator() { return this.source('osc', { frequency: new Param(440), detune: new Param(0), type: 'sine' }); }
  createBufferSource() { return this.source('buffer', { buffer: null, loop: false }); }
  createBuffer(_c, len) { const data = new Float32Array(len); return { getChannelData: () => data }; }
  /** @param {string} kind @param {object} extra */
  source(kind, extra) {
    const n = Object.assign(new Node(this, kind), extra);
    n.start = (t) => { if (!Number.isFinite(t) || t < 0) throw new Error('start'); this.started++; };
    n.stop = (t) => { if (!Number.isFinite(t)) throw new Error('stop'); };
    return n;
  }
}

/** Speicher-Attrappe. */
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

function engine() {
  const clock = { ms: 1000 };
  let ctx = null;
  const e = new AudioEngine({ create: () => (ctx = new FakeContext()), storage: memoryStorage(), now: () => clock.ms });
  return { e, clock, ctx: () => /** @type {FakeContext} */ (ctx) };
}

test('Ton erst nach der ersten Berührung (unlock), danach Kanäle', () => {
  const { e, ctx } = engine();
  assert(!e.ready, 'vorher gesperrt');
  assert(!playSfx('tap', {}, e), 'vorher still');
  e.unlock();
  assert(e.ready && ctx().state === 'running', 'Context läuft');
  assert(e.channel('music') && e.channel('sfx') && e.channel('ui'), 'drei Kanäle');
  assert(playSfx('tap', {}, e), 'jetzt hörbar');
});

test('Gleicher Sound innerhalb 50 ms nur einmal', () => {
  const { e, clock } = engine();
  e.unlock();
  assert(playSfx('bowString', {}, e), 'erster');
  assert(!playSfx('bowString', {}, e), 'zweiter im selben Moment');
  clock.ms += A.mergeMs - 1;
  assert(!playSfx('bowString', {}, e), 'nach 49 ms');
  clock.ms += 2;
  assert(playSfx('bowString', {}, e), 'nach 51 ms wieder');
  assertEqual(e.stats.merged, 2, 'zusammengefasst');
});

test('40 Bogenschützen: höchstens 16 Stimmen, danach wieder frei', () => {
  const { e, ctx } = engine();
  e.unlock();
  let n = 0;
  for (let i = 0; i < 40; i++) if (playSfx('bowString', { key: `bogen${i}` }, e)) n++;
  assertEqual(n, A.maxVoices, 'nur 16');
  assertEqual(e.stats.dropped, 40 - A.maxVoices, 'Rest verworfen');
  assert(playSfx('tap', {}, e), 'UI hat eigene Stimmen');
  ctx().currentTime += 2;
  assert(playSfx('bowString', { key: 'später' }, e), 'nach dem Ausklingen wieder Platz');
});

test('Lautstärken, Stumm, Speichern', () => {
  const { e } = engine();
  e.unlock();
  assertEqual(e.settings.music, A.volumes.music, 'Standard');
  e.cycleVolume('music');
  assertEqual(e.settings.music, 0.75, 'Stufe weiter');
  e.setVolume('sfx', 0);
  assert(!playSfx('cannon', {}, e), 'Effekte auf 0 → still');
  assert(playSfx('tap', {}, e), 'UI noch hörbar');
  e.toggleMute(true);
  assertEqual(e.master.gain.value, 0, 'Master stumm');
  assert(!playSfx('buy', {}, e), 'stumm → still');
  const again = new AudioEngine({ create: () => new FakeContext(), storage: e.storage });
  assert(again.settings.muted && again.settings.music === 0.75 && again.settings.sfx === 0, 'gespeichert');
});

test('Stereo nach Bildschirmposition', () => {
  assertEqual(panFor(0, 400), -A.panWidth, 'links');
  assertEqual(panFor(200, 400), 0, 'Mitte');
  assertEqual(panFor(400, 400), A.panWidth, 'rechts');
  assertEqual(panFor(900, 400), A.panWidth, 'begrenzt');
  const { e, ctx } = engine();
  e.unlock();
  playSfx('arrowHit', { pan: -0.5 }, e);
  assertEqual(ctx().nodes.panner, 1, 'Panner angelegt');
});

test('Jeder Sound läuft ohne ungültige Werte (alle Varianten)', () => {
  const { e, ctx } = engine();
  e.unlock();
  const variants = [{}, { level: 5 }, { n: 3 }, { big: true }, { material: 'holz' }, { material: 'gold' }, { high: true }, { flight: 2 }];
  let k = 0;
  for (const [name, s] of Object.entries(SFX)) {
    for (const opt of variants) {
      ctx().currentTime += 5; // Stimmen frei
      const v = e.voice(`${name}${k++}`, { channel: s.ch });
      assert(v, `${name}: Stimme`);
      const d = s.fn(/** @type {any} */ (v), 1.03, opt);
      assert(d > 0 && d < 3.5, `${name}: Länge ${d}`);
    }
  }
  assert(ctx().started > 300, `viele Quellen gestartet (${ctx().started})`);
  assertEqual(Object.keys(SFX).length, 29, 'alle Sounds aus dem Auftrag (+ Münze)');
});

test('Musik: drei Stücke + Titel, je 60–90 s, nahtlos, bekannte Instrumente', () => {
  assertEqual(midi('A4'), 69, 'A4');
  assertEqual(parseLine('D5 . - E5', 0, 2, 'x', 1).map((e) => `${e.s}:${e.l}`).join(' '), '0:4 6:2', 'Notenzeile');
  for (const t of Object.values(TRACKS)) {
    const s = trackSeconds(t);
    assert(s >= 60 && s <= 90, `${t.name}: ${s.toFixed(1)} s`);
    for (const e of t.events) {
      assert(e.s >= 0 && e.s < t.steps, `${t.name}: Schritt ${e.s}`);
      assert(INSTRUMENTS[e.i], `${t.name}: Instrument ${e.i}`);
      assert(e.n >= 0 && e.n < 120 && e.v > 0 && e.v <= 1 && e.l > 0, `${t.name}: Werte`);
    }
  }
  assertEqual(TRACKS.dorf.bpm, 90, 'Dorf 90 BPM');
  assertEqual(TRACKS.raid.bpm, 140, 'Raid 140 BPM');
  assert(TRACKS.titel.events.length > TRACKS.dorf.events.length * 1.5, 'Titel = Dorf mit voller Besetzung');
  assert(TRACKS.raid.events.some((e) => e.i === 'kick') && TRACKS.raid.events.some((e) => e.i === 'snare'), 'Raid mit Trommeln');
  const melodic = (/** @type {any} */ t) => t.events.filter((e) => !['kick', 'snare', 'hat', 'tom'].includes(e.i));
  const pcs = new Set(melodic(TRACKS.blutmond).map((e) => e.n % 12));
  assert(!pcs.has(6) && !pcs.has(1) && !pcs.has(11), 'Blutmond in d-Moll (kein F#, C#, H)');
  assert(pcs.has(5) && pcs.has(10), 'mit F und B');
  assert(melodic(TRACKS.raid).some((e) => e.n % 12 === 6), 'Raid selbst in Dur');
});

test('Sequencer: wartet aufs Entsperren, plant voraus, blendet 1 s über, Tempo +10 %', () => {
  const { e, ctx } = engine();
  const m = new MusicPlayer(e);
  m.play('dorf');
  assertEqual(m.decks.length, 0, 'gesperrt: noch nichts');
  e.unlock();
  assertEqual(m.decks.length, 1, 'nach dem Entsperren läuft Dorf');
  m.tick();
  assert(m.scheduled > 0, 'Noten geplant');
  const c = ctx();
  /** @param {number} sec */
  const advance = (sec) => { for (let t = 0; t < sec; t += 0.025) { c.currentTime += 0.025; m.tick(); } };
  advance(2);
  m.play('raid');
  assertEqual(m.decks.length, 2, 'beim Wechsel spielen beide');
  advance(0.5);
  assertEqual(m.decks.length, 2, 'nach 0,5 s noch überblendet');
  advance(0.7);
  assertEqual(m.decks.length, 1, 'nach 1 s nur noch Raid');
  const d = m.decks[0];
  const before = d.step;
  advance(1);
  const normal = d.step - before;
  m.setTempo(raidTempo(5));
  const mid = d.step;
  advance(1);
  const fast = d.step - mid;
  assert(fast > normal, `schneller: ${normal} → ${fast} Schritte/s`);
  m.play('raid');
  assertEqual(m.decks.length, 1, 'gleiches Stück: kein Neustart');
  m.stop();
  advance(1.2);
  assertEqual(m.decks.length, 0, 'gestoppt');
  if (m.timer) clearInterval(m.timer);
});

test('Stück- und Tempo-Wahl', () => {
  assertEqual(battleTrack(1), 'raid', 'Ante 1');
  assertEqual(battleTrack(CONFIG.match.bloodMoonFromAnte), 'blutmond', 'Blutmond');
  assertEqual(raidTempo(30), 1, 'normal');
  assertEqual(raidTempo(10), 1.1, 'letzte 10 s');
  assertEqual(raidTempo(0), 1, 'vorbei');
});

test('Kampf-Ereignisse → Sounds', () => {
  const b = new Map([[1, { type: 'kanone', level: 1, size: 3 }], [2, { type: 'moerser', level: 1, size: 3 }],
    [3, { type: 'mauer', level: 1, size: 1 }], [4, { type: 'mauer', level: 5, size: 1 }], [5, { type: 'rathaus', level: 2, size: 4 }],
    [6, { type: 'goldmine', level: 1, size: 2 }]]);
  const t = new Map([[100, 'bogenschuetze'], [101, 'krieger'], [102, 'steingolem'], [103, 'katapult']]);
  const look = { buildingType: (id) => b.get(id) ?? null, troopType: (id) => t.get(id) ?? null };
  const name = (e) => soundFor(e, look)?.name ?? null;
  assertEqual(name({ t: 'spawn', id: 9 }), 'deploy', 'Absetzen');
  assertEqual(name({ t: 'shoot', from: 1 }), 'cannon', 'Kanone');
  const m = soundFor({ t: 'shoot', from: 2, flightTicks: 15 }, look);
  assertEqual(m?.name, 'mortar', 'Mörser');
  assertEqual(m?.opt.flight, 1.5, 'Flugzeit für das Pfeifen');
  assertEqual(name({ t: 'hit', from: 100, to: 1 }), 'bowString', 'Bogen');
  assertEqual(name({ t: 'hit', from: 101, to: 1 }), 'swordHit', 'Schwert');
  assertEqual(name({ t: 'hit', from: 1, to: 101 }), null, 'Verteidigung trifft: nur Schuss-Sound');
  assertEqual(name({ t: 'shoot', from: 103 }), 'cannon', 'Katapult');
  assertEqual(soundFor({ t: 'destroyed', id: 3 }, look)?.opt.material, 'holz', 'Holzmauer');
  assertEqual(soundFor({ t: 'destroyed', id: 4 }, look)?.opt.material, 'gold', 'Goldmauer');
  assertEqual(wallMaterial(3), 'stein', 'Stein');
  const big = soundFor({ t: 'destroyed', id: 5 }, look);
  assert(big?.name === 'explosion' && big.opt.big && big.haptic === 'bigExplosion', 'Rathaus: grosse Explosion + Vibration');
  assertEqual(name({ t: 'destroyed', id: 6 }), 'buildingDestroyed', 'kleines Gebäude');
  assertEqual(name({ t: 'death', id: 102 }), 'golemCrumble', 'Golem');
  assertEqual(name({ t: 'trap', type: 'federfalle', phase: 'spring' }), 'spring', 'Boing');
  assertEqual(name({ t: 'trap', type: 'bombe', phase: 'fuse' }), null, 'Zündschnur still');
  assertEqual(name({ t: 'trap', type: 'luftmine', phase: 'explode' }), 'airMine', 'Luftmine');
  assertEqual(name({ t: 'heal', from: 1, to: 2 }), 'heal', 'Heilen');
});

test('Echter Kampf: Ereignisse klingen, Begrenzung hält, Logik unverändert', () => {
  AUDIO.create = () => new FakeContext();
  AUDIO.storage = null;
  AUDIO.settings.muted = false;
  AUDIO.unlock();
  const audio = new BattleSound();
  const played = [];
  const run = (/** @type {boolean} */ withSound) => {
  const battle = createBattle({ defenderVillage: fullTownHall5Village(), attackerArmy: ARMY_70, seed: 3, mode: 'pvp' });
  if (withSound) audio.sync(battle);
  const cells = [];
  for (let k = 0; k < 30; k++) cells.push([k, 0], [0, k]);
  let i = 0;
  for (const type of Object.keys(ARMY_70.troops)) {
    for (let n = 0; n < ARMY_70.troops[type]; n++) {
      const [x, y] = cells.filter(([cx, cy]) => canDeployAt(battle, cx, cy))[i++ % 20];
      queueDeploy(battle, { playerId: 1, type, cellX: x, cellY: y, tick: battle.tick });
    }
  }
  for (let s = 0; s < 400 && !battle.ended; s++) {
    step(battle);
    if (!withSound) continue;
    audio.sync(battle, () => 0.1);
    played.push(...audio.recent.splice(0));
  }
  return JSON.stringify({ tick: battle.tick, n: battle.events.length, last: battle.events.at(-1) });
  };
  const withSound = run(true);
  assertEqual(withSound, run(false), 'Kampf mit und ohne Ton gleich');
  assert(played.includes('deploy'), 'Absetzen gehört');
  assert(played.some((n) => ['cannon', 'bowString', 'mortar', 'rocket', 'ballista', 'lightning', 'flame'].includes(n)), 'Verteidigung gehört');
  assert(played.some((n) => n === 'swordHit' || n === 'bowString'), 'Truppen gehört');
  assert(AUDIO.active.sfx.length <= A.maxVoices, 'nie mehr als 16 Stimmen');
  assert(AUDIO.stats.merged + AUDIO.stats.dropped > 0, `gebremst (${JSON.stringify(AUDIO.stats)})`);
});

test('Haptik: abschaltbar, Muster aus der Konfiguration', () => {
  const calls = [];
  const nav = { vibrate: (p) => { calls.push(p); return true; } };
  const on = { settings: { haptics: true } };
  assert(buzz('lifeLost', on, nav), 'an');
  assertEqual(JSON.stringify(calls[0]), JSON.stringify(A.haptics.lifeLost), 'Muster');
  assert(!buzz('error', { settings: { haptics: false } }, nav), 'aus');
  assert(!buzz('error', on, {}), 'Gerät ohne Vibration');
  assert(vibrate(40, on, nav), 'kurze Vibration');
});

test('src/core kennt kein Audio', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
  for (const f of walk(new URL('../src/core', import.meta.url).pathname).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(f, 'utf8');
    assert(!/audio|AudioContext|vibrate/i.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), `${f} ohne Audio`);
  }
});

summary();
