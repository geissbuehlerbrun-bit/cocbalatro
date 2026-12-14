/**
 * Tests für die deterministischen Grundbausteine in src/core.
 * Aufruf: npm test
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Rng, hashString } from '../src/core/rng.js';
import {
  isqrt, moveToward, levelMul, stepPerTick, dist2, angleBucket, inCone,
  coneCos1000, damagePerHit, toFP, FP,
} from '../src/core/fixed.js';
import { checksum } from '../src/core/hash.js';
import { IdGenerator } from '../src/core/ids.js';
import { TickClock } from '../src/core/clock.js';
import { CONFIG } from '../src/config.js';

let passed = 0;
/** @type {string[]} */
const failures = [];

/**
 * @param {string} name
 * @param {() => void} fn wirft bei Fehler
 */
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${/** @type {Error} */ (err).message}`);
  }
}

/**
 * @param {unknown} cond
 * @param {string} msg
 */
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

console.log('src/core – Tests');

test('Rng: gleicher Seed → gleiche 1000 Zahlen', () => {
  const a = new Rng(12345);
  const b = new Rng(12345);
  for (let i = 0; i < 1000; i++) {
    const x = a.nextU32();
    const y = b.nextU32();
    assert(x === y, `Abweichung bei #${i}: ${x} ≠ ${y}`);
    assert(Number.isInteger(x) && x >= 0 && x < 2 ** 32, `kein U32: ${x}`);
  }
});

test('Rng: verschiedene Seeds → verschiedene Folgen', () => {
  const a = new Rng(1);
  const b = new Rng(2);
  let same = 0;
  for (let i = 0; i < 1000; i++) if (a.nextU32() === b.nextU32()) same += 1;
  assert(same < 5, `${same} gleiche Zahlen`);
});

test('Rng: entspricht der Referenz-Implementierung von mulberry32', () => {
  // Verbreitete Original-Fassung (liefert eigentlich 0..1; hier ×2^32 zurück).
  function reference(a) {
    return function next() {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  for (const seed of [0, 1, 12345, 0xdeadbeef]) {
    const ref = reference(seed);
    const r = new Rng(seed);
    for (let i = 0; i < 1000; i++) {
      const want = ref() * 4294967296;
      const got = r.nextU32();
      assert(got === want, `Seed ${seed}, #${i}: ${got} ≠ ${want}`);
    }
  }
});

test('Rng: int bleibt im Bereich und trifft beide Ränder', () => {
  const r = new Rng(99);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 5000; i++) {
    const v = r.int(-3, 7);
    assert(Number.isInteger(v) && v >= -3 && v <= 7, `ausserhalb: ${v}`);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  assert(min === -3 && max === 7, `Ränder nicht erreicht: ${min}..${max}`);
});

test('Rng: shuffle ist deterministisch und behält alle Elemente', () => {
  const a = new Rng(7).shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const b = new Rng(7).shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert(a.join() === b.join(), 'unterschiedlich gemischt');
  assert([...a].sort((x, y) => x - y).join() === '1,2,3,4,5,6,7,8,9,10', 'Elemente verloren');
});

test('Rng: fork ist unabhängig vom Ziehstand und vom Salt abhängig', () => {
  const a = new Rng(42);
  const b = new Rng(42);
  b.nextU32();
  b.nextU32();
  assert(a.fork('kampf').nextU32() === b.fork('kampf').nextU32(), 'fork hängt vom Ziehstand ab');
  assert(a.fork('kampf').nextU32() !== a.fork('beute').nextU32(), 'Salt ohne Wirkung');
  assert(new Rng(42).pick(['x', 'y', 'z']) === new Rng(42).pick(['x', 'y', 'z']), 'pick uneinheitlich');
});

test('hashString: stabil, verschiedene Codes → verschiedene Seeds', () => {
  assert(hashString('4821') === hashString('4821'), 'nicht stabil');
  assert(hashString('4821') !== hashString('4822'), 'Kollision');
  assert(hashString('') === 0x811c9dc5, 'FNV-Offset falsch');
});

test('isqrt korrekt für 0..100000', () => {
  for (let n = 0; n <= 100000; n++) {
    const r = isqrt(n);
    assert(r * r <= n && (r + 1) * (r + 1) > n, `isqrt(${n}) = ${r}`);
  }
  const big = 2 * 30000 * 30000;
  const r = isqrt(big);
  assert(r * r <= big && (r + 1) * (r + 1) > big, `isqrt(${big}) = ${r}`);
});

test('moveToward erreicht das Ziel exakt und überschiesst nie', () => {
  const rng = new Rng(2024);
  const max = CONFIG.battle.fieldSize * FP;
  const steps = Object.values(CONFIG.troops).map((t) => stepPerTick(t.speed));
  steps.push(1, 2, 3);
  for (let i = 0; i < 3000; i++) {
    let x = rng.int(0, max);
    let y = rng.int(0, max);
    const tx = rng.int(0, max);
    const ty = rng.int(0, max);
    const step = steps[i % steps.length];
    let prev = dist2(x, y, tx, ty);
    const limit = Math.ceil(Math.sqrt(prev) / step) + 2 + isqrt(prev);
    let n = 0;
    while (x !== tx || y !== ty) {
      const p = moveToward(x, y, tx, ty, step);
      // nie über das Ziel hinaus: Vorzeichen der Restdistanz bleibt gleich
      assert(Math.sign(tx - p.x) * Math.sign(tx - x) >= 0, `überschiesst in x (#${i})`);
      assert(Math.sign(ty - p.y) * Math.sign(ty - y) >= 0, `überschiesst in y (#${i})`);
      assert(Number.isInteger(p.x) && Number.isInteger(p.y), 'keine Ganzzahl');
      const d = dist2(p.x, p.y, tx, ty);
      assert(d < prev, `kein Fortschritt (#${i})`);
      assert(dist2(x, y, p.x, p.y) <= (step + 1) * (step + 1), `Schritt zu gross (#${i})`);
      prev = d;
      x = p.x;
      y = p.y;
      n += 1;
      assert(n <= limit, `Ziel nicht erreicht nach ${n} Schritten (#${i})`);
    }
  }
});

test('levelMul: Kanone 570 HP, Stufe 1..5 → 570, 684, 798, 912, 1026', () => {
  const hp = CONFIG.buildings.kanone.hp;
  const got = [1, 2, 3, 4, 5].map((l) => levelMul(hp, l, CONFIG.upgrades.bonusPctPerLevel));
  assert(got.join() === '570,684,798,912,1026', `erhalten ${got.join()}`);
});

test('damagePerHit: Kanone 54 dps, alle 8 Ticks → 4320 hp100', () => {
  const k = CONFIG.buildings.kanone;
  assert(damagePerHit(k.dps, k.attackInterval) === 4320, `${damagePerHit(k.dps, k.attackInterval)}`);
});

test('angleBucket und inCone (Flammenwerfer 60°)', () => {
  const cases = [[10, 0, 0], [10, 10, 1], [0, 10, 2], [-10, 10, 3], [-10, 0, 4], [-10, -10, 5], [0, -10, 6], [10, -10, 7]];
  for (const [dx, dy, want] of cases) {
    assert(angleBucket(dx, dy) === want, `angleBucket(${dx},${dy}) = ${angleBucket(dx, dy)}, erwartet ${want}`);
  }
  const cos = coneCos1000(CONFIG.buildings.flammenwerfer.coneDeg);
  assert(inCone(0, 1000, 0, cos), 'geradeaus nicht im Kegel');
  assert(inCone(0, 1000, 570, cos), '~29.7° nicht im Kegel');
  assert(!inCone(0, 1000, 600, cos), '~31° fälschlich im Kegel');
  assert(!inCone(0, -1000, 0, cos), 'hinten fälschlich im Kegel');
  assert(inCone(1, toFP(3), toFP(3), cos), 'diagonal nicht im Kegel');
});

test('checksum unabhängig von der Schlüssel-Reihenfolge', () => {
  const a = { hp: 42000, pos: { x: 1000, y: 2000 }, troops: [{ id: 1, t: 'krieger' }], tick: 5 };
  const b = { tick: 5, troops: [{ t: 'krieger', id: 1 }], pos: { y: 2000, x: 1000 }, hp: 42000 };
  assert(checksum(a) === checksum(b), 'Reihenfolge beeinflusst Prüfsumme');
  assert(checksum(a) !== checksum({ ...a, tick: 6 }), 'Änderung nicht erkannt');
  assert(checksum([1, 2]) !== checksum([2, 1]), 'Array-Reihenfolge ignoriert');
  let threw = false;
  try { checksum({ x: 0.5 }); } catch { threw = true; }
  assert(threw, 'Kommazahl nicht abgelehnt');
});

test('IdGenerator und TickClock', () => {
  const ids = new IdGenerator();
  assert(ids.nextId() === 1 && ids.nextId() === 2, 'IDs nicht fortlaufend');
  const clock = new TickClock();
  clock.advance();
  assert(clock.tick === 1 && clock.ticksPerSecond === 10, 'Uhr falsch');
  assert(clock.secondsToTicks(0.5) === 5 && clock.secondsToTicks(90) === 900, 'secondsToTicks falsch');
  assert(clock.ticksToSeconds(15) === 1.5, 'ticksToSeconds falsch');
});

test('src/core enthält keine verbotenen Aufrufe', () => {
  const dir = fileURLToPath(new URL('../src/core/', import.meta.url));
  const forbidden = [/Math\.random/, /\bDate\b/, /\bwindow\b/, /\bdocument\b/, /performance\.now/, /Math\.atan2/];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(dir + file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const re of forbidden) assert(!re.test(code), `${file} enthält ${re.source}`);
  }
});

console.log(`\n${passed} bestanden, ${failures.length} fehlgeschlagen`);
if (failures.length > 0) process.exitCode = 1;
