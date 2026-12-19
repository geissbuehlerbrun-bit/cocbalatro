/**
 * Tests für Truppen-Grafik und Effekte (Prompt 14): Richtungen und
 * Spiegelung, Animationswahl, jedes Bild jeder Truppe (mit einem
 * Ersatz-Canvas in Node), Partikel-Pool, Effekte aus battle.events und
 * vor allem: Die Grafik verändert die Logik nicht.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { createBattle, queueDeploy, runFast, step } from '../src/core/battle.js';
import { createStartVillage } from '../src/core/village.js';
import { queueSimpleAttack } from '../src/core/kobold-bot.js';
import { ANIMS, DRAWN_DIRS, TROOP_ART, drawTroopFrame, frameCol, sheetRow } from '../src/render/troops/index.js';
import { pickAnim, TroopArtist } from '../src/render/troops/troop-artist.js';
import { MAX_PARTICLES, P, ParticlePool } from '../src/render/fx/particles.js';
import { FxDirector } from '../src/render/fx/director.js';

console.log('src/render/troops + fx – Tests');

/** Ersatz-Canvas: RGBA-Puffer mit fillRect, getImageData, putImageData. */
class FakeCtx {
  /** @param {number} w @param {number} h */
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.fillStyle = '#000000';
    this.globalAlpha = 1;
    this.font = '';
    this.textAlign = '';
    this.textBaseline = '';
    this.imageSmoothingEnabled = false;
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h */
  fillRect(x, y, w, h) {
    const c = String(this.fillStyle);
    const n = c.startsWith('#') ? parseInt(c.slice(1, 7), 16) : 0x808080;
    for (let yy = Math.max(0, y); yy < Math.min(this.h, y + h); yy++) {
      for (let xx = Math.max(0, x); xx < Math.min(this.w, x + w); xx++) {
        const i = (yy * this.w + xx) * 4;
        this.data[i] = n >> 16;
        this.data[i + 1] = (n >> 8) & 255;
        this.data[i + 2] = n & 255;
        this.data[i + 3] = 255;
      }
    }
  }

  getImageData() {
    return { data: new Uint8ClampedArray(this.data) };
  }

  /** @param {{data: Uint8ClampedArray}} img */
  putImageData(img) {
    this.data.set(img.data);
  }

  fillText() {}
  save() {}
  restore() {}
  translate() {}
  scale() {}
  drawImage() {}
}

/**
 * Zeichnet ein Bild und gibt die Deckkraft-Maske zurück.
 * @param {string} type @param {number} L @param {number} dir @param {keyof typeof ANIMS} anim @param {number} f
 * @param {'blau'|'rot'} [color]
 */
function frame(type, L, dir, anim, f, color = 'blau') {
  const b = TROOP_ART[type].box;
  const ctx = new FakeCtx(b.w, b.h);
  drawTroopFrame(/** @type {any} */ (ctx), type, L, color, dir, anim, f);
  return ctx;
}

/** @param {FakeCtx} c */
function opaque(c) {
  let n = 0;
  for (let i = 3; i < c.data.length; i += 4) if (c.data[i]) n++;
  return n;
}

test('8 Richtungen: 5 gezeichnet, 3, 4, 5 gespiegelt aus 1, 0, 7', () => {
  assertEqual(DRAWN_DIRS.join(','), '0,1,2,6,7', 'gezeichnete Richtungen');
  for (const d of DRAWN_DIRS) assert(!sheetRow(d).flip, `Richtung ${d} nicht gespiegelt`);
  assertEqual(sheetRow(3).drawn, 1, '3 ← 1');
  assertEqual(sheetRow(4).drawn, 0, '4 ← 0');
  assertEqual(sheetRow(5).drawn, 7, '5 ← 7');
  for (const d of [3, 4, 5]) assert(sheetRow(d).flip, `Richtung ${d} gespiegelt`);
});

test('Animationen: idle 2, walk 4, attack 3, die 3 Bilder in 12 Spalten', () => {
  assertEqual(ANIMS.idle.n + ANIMS.walk.n + ANIMS.attack.n + ANIMS.die.n, 12, 'Spalten');
  assertEqual(frameCol('walk', 5), ANIMS.walk.col + 1, 'Bild läuft im Kreis');
  assertEqual(frameCol('die', 2), 11, 'letztes Sterbebild');
});

test('Jede Truppe zeichnet jedes Bild, mit Umriss und ohne am Rand abgeschnitten zu werden', () => {
  for (const type of Object.keys(CONFIG.troops)) {
    assert(TROOP_ART[type], `Grafik für ${type}`);
    for (const L of [1, 3, 5]) {
      for (const dir of DRAWN_DIRS) {
        for (const [anim, n] of /** @type {Array<[keyof typeof ANIMS, number]>} */ ([['idle', 2], ['walk', 4], ['attack', 3], ['die', 3]])) {
          for (let f = 0; f < n; f++) {
            const c = frame(type, L, dir, anim, f);
            assert(opaque(c) > 20, `${type} St. ${L} R${dir} ${anim}${f} leer`);
            for (let x = 0; x < c.w; x++) {
              assert(!c.data[x * 4 + 3] && !c.data[((c.h - 1) * c.w + x) * 4 + 3], `${type} ${anim}${f} R${dir}: Rand oben/unten`);
            }
            for (let y = 0; y < c.h; y++) {
              assert(!c.data[y * c.w * 4 + 3] && !c.data[(y * c.w + c.w - 1) * 4 + 3], `${type} ${anim}${f} R${dir}: Rand links/rechts`);
            }
          }
        }
      }
    }
  }
});

test('Grösse: Menschen 16–24 px hoch, Golem um 40 px, Mini-Golem halb so gross', () => {
  /** @param {string} type */
  const height = (type) => {
    const c = frame(type, 1, 2, 'idle', 0);
    let top = c.h;
    let bottom = 0;
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        if (c.data[(y * c.w + x) * 4 + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
      }
    }
    return bottom - top + 1;
  };
  for (const type of ['krieger', 'bogenschuetze', 'pluenderer', 'sprengmeister']) {
    const h = height(type);
    assert(h >= 16 && h <= 26, `${type}: ${h} px`);
  }
  const golem = height('steingolem');
  const mini = height('miniGolem');
  assert(golem >= 36 && golem <= 50, `Golem ${golem} px`);
  assert(mini >= golem * 0.4 && mini <= golem * 0.65, `Mini-Golem ${mini} px (Golem ${golem})`);
});

test('Stufen sichtbar: Rüstung je Stufe anders, ab St. 3 andere Waffe (Silhouette)', () => {
  /** @param {FakeCtx} a @param {FakeCtx} b */
  const diff = (a, b, alphaOnly = false) => {
    let n = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (alphaOnly ? (a.data[i + 3] !== b.data[i + 3]) : (a.data[i] !== b.data[i] || a.data[i + 3] !== b.data[i + 3])) n++;
    }
    return n;
  };
  for (const type of Object.keys(TROOP_ART)) {
    for (let L = 1; L < 5; L++) {
      assert(diff(frame(type, L, 1, 'idle', 0), frame(type, L + 1, 1, 'idle', 0)) > 0, `${type}: St. ${L} = St. ${L + 1}`);
    }
  }
  for (const type of ['krieger', 'bogenschuetze', 'magier', 'pluenderer', 'schildtraeger', 'katapult', 'bombenballon']) {
    let n = 0;
    for (const d of DRAWN_DIRS) n += diff(frame(type, 2, d, 'attack', 1), frame(type, 3, d, 'attack', 1), true);
    assert(n > 10, `${type}: Waffe ab St. 3 gleich (${n})`);
  }
  assert(diff(frame('krieger', 2, 1, 'idle', 0, 'blau'), frame('krieger', 2, 1, 'idle', 0, 'rot')) > 3, 'Spielerfarbe sichtbar');
});

test('Animationswahl: Schlag, Erholen, Ausholen, Laufen, Stehen', () => {
  const s = (/** @type {object} */ o) => ({ moving: false, attacking: true, ...o });
  assertEqual(pickAnim(1000, 1, 'krieger', s({ lastAttack: 950 })).frame, 1, 'Schlag');
  assertEqual(pickAnim(1000, 1, 'krieger', s({ lastAttack: 800 })).frame, 2, 'Erholen');
  const wind = pickAnim(1000, 1, 'krieger', s({ lastAttack: 1000 - 900 }));
  assertEqual(`${wind.anim}${wind.frame}`, 'attack0', 'Ausholen kurz vor dem nächsten Schlag');
  assertEqual(pickAnim(1000, 1, 'krieger', { moving: true, attacking: false }).anim, 'walk', 'Laufen');
  assertEqual(pickAnim(1000, 1, 'krieger', { moving: false, attacking: false }).anim, 'idle', 'Stehen');
});

test(`Partikel-Pool: höchstens ${MAX_PARTICLES}, die ältesten werden ersetzt`, () => {
  const pool = new ParticlePool();
  for (let i = 0; i < 500; i++) pool.spawn({ kind: P.square, life: 1e6 });
  assertEqual(pool.count, MAX_PARTICLES, 'Anzahl');
  assertEqual(pool.items.length, MAX_PARTICLES, 'keine neuen Objekte');
  const born = pool.items.map((p) => p.born);
  assertEqual(Math.min(...born), 100, 'die 100 ältesten sind ersetzt');
  pool.update(2e6);
  assertEqual(pool.count, 0, 'abgelaufen');
});

/** Testdorf mit allen Verteidigungen und Fallen. */
function village() {
  const v = createStartVillage();
  let id = 500;
  const extra = [['kanone', 6, 6], ['bogenturm', 17, 6], ['moerser', 11, 16], ['luftabwehr', 6, 16],
    ['flammenwerfer', 17, 17], ['blitzturm', 20, 13], ['ballista', 11, 3], ['bombe', 4, 12], ['federfalle', 21, 9],
    ['luftmine', 13, 21]];
  return { buildings: [...v.buildings, ...extra.map(([type, x, y]) => ({ id: id++, type, level: 2, x, y }))] };
}
const ARMY = { troops: { krieger: 12, bogenschuetze: 8, sprengmeister: 3, katapult: 2, magier: 3, bombenballon: 2,
  heiler: 1, greif: 2, steingolem: 1, schildtraeger: 2, pluenderer: 4 } };
const params = () => ({ defenderVillage: village(), attackerArmy: ARMY, seed: 77, mode: /** @type {'pvp'} */ ('pvp') });

/**
 * Kampf Tick für Tick mit voller Grafik-Pipeline (ohne Bildschirm).
 * @param {(fx: FxDirector) => void} [setup]
 */
function runWithFx(setup) {
  const battle = createBattle(params());
  queueSimpleAttack(battle, 1);
  const artist = new TroopArtist();
  const fx = new FxDirector();
  setup?.(fx);
  const ctx = new FakeCtx(4, 4);
  /** @type {Set<string>} */
  const seen = new Set();
  let ms = 0;
  let maxParticles = 0;
  let flings = 0;
  let dying = 0;
  let texts = 0;
  while (!battle.ended) {
    const prev = new Map(battle.troops.map((t) => [t.id, { x: t.x, y: t.y }]));
    step(battle);
    for (let k = 0; k < 2; k++) {
      ms += 50;
      const before = JSON.stringify(battle.events.slice(-20));
      const { infos } = artist.collect(battle, prev, k / 2, ms, fx);
      fx.sync(battle, ms, infos);
      fx.update(50, battle.tick + k / 2);
      fx.drawTop(/** @type {any} */ (ctx), battle.tick + k / 2);
      assertEqual(JSON.stringify(battle.events.slice(-20)), before, 'Ereignisse unverändert');
      for (const s of fx.shots) seen.add(s.kind);
      maxParticles = Math.max(maxParticles, fx.pool.count);
      flings += fx.flings.length;
      dying += fx.dying.length;
      texts += fx.pool.items.filter((p) => p.alive && p.kind === P.text).length;
    }
  }
  return { battle, fx, seen, maxParticles, flings, dying, texts };
}

test('Die Grafik verändert die Logik nie: gleiche Prüfsumme mit und ohne Effekte', () => {
  const plain = createBattle(params());
  queueSimpleAttack(plain, 1);
  const r1 = runFast(plain);
  const { battle } = runWithFx();
  assertEqual(battle.result.checksum, r1.checksum, 'Prüfsumme');
  assertEqual(battle.events.length, plain.events.length, 'gleich viele Ereignisse');
});

test('Effekte entstehen aus battle.events: Geschosse, Sterben, Pool-Grenze, Federfalle', () => {
  const r = runWithFx();
  for (const kind of ['ball', 'arrow', 'mortar', 'stone', 'fireball']) assert(r.seen.has(kind), `Geschoss ${kind} fehlt (${[...r.seen]})`);
  assert(r.dying > 0, 'Sterbe-Animationen');
  assert(r.maxParticles > 50 && r.maxParticles <= MAX_PARTICLES, `Partikel ${r.maxParticles}`);
  assertEqual(r.texts, 0, 'Schadenszahlen aus (Standard)');
  const springs = r.battle.events.filter((e) => e.t === 'trap' && e.type === 'federfalle' && e.removed?.length).length;
  if (springs > 0) assert(r.flings > 0, 'Federfalle schleudert Truppen');
});

test('Einstellungen: Schadenszahlen an zeigt Zahlen, Wackeln aus ergibt kein Wackeln', () => {
  const r = runWithFx((fx) => { fx.options = { shake: false, numbers: true }; });
  assert(r.texts > 0, 'Zahlen sichtbar');
  for (let i = 0; i < 20; i++) {
    r.fx.addShake(8);
    const o = r.fx.shakeOffset(r.fx.ms);
    assert(o.x === 0 && o.y === 0, 'kein Wackeln');
  }
  const fx = new FxDirector();
  fx.ms = 1000;
  fx.addShake(6);
  let moved = false;
  for (let i = 0; i < 30; i++) {
    const o = fx.shakeOffset(1010);
    moved ||= o.x !== 0 || o.y !== 0;
    assert(Math.abs(o.x) <= 6 && Math.abs(o.y) <= 6 && Number.isInteger(o.x), 'ganze Pixel, begrenzt');
  }
  assert(moved, 'Wackeln an');
  assertEqual(fx.shakeOffset(1000 + 400).x, 0, 'klingt ab');
});

test('Portal: wartender Absetz-Befehl öffnet das Portal, danach fällt die Truppe hinein', () => {
  const battle = createBattle({ defenderVillage: village(), attackerArmy: { troops: { krieger: 1 } }, seed: 1, mode: 'pvp' });
  const r = queueDeploy(battle, { playerId: 1, type: 'krieger', cellX: 27, cellY: 6, tick: battle.tick });
  assert(r.ok, 'angenommen');
  assertEqual(battle.pending.length, 1, 'Befehl wartet (Lockstep)');
  const artist = new TroopArtist();
  const fx = new FxDirector();
  let ms = 0;
  let lifted = false;
  for (let i = 0; i < CONFIG.net.lockstepDelayTicks + 2; i++) {
    step(battle);
    ms += 100;
    const { infos, views } = artist.collect(battle, new Map(), 1, ms, fx);
    fx.sync(battle, ms, infos);
    if (views.length) lifted ||= views[0].lift > 0;
  }
  assert(battle.troops.length === 1, 'Truppe erschienen');
  assert(lifted, 'Truppe fällt von oben ins Portal');
});

summary();
