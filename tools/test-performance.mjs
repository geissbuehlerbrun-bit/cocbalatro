/**
 * Tests für die Leistungs-Änderungen (Prompt 25): räumliches Raster liefert
 * dieselben Ziele wie die Suche über alles, höchstens 20 neue A*-Suchen pro
 * Tick, Geschoss-Pool, Stresstest-Kampf deterministisch. Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { FP } from '../src/core/fixed.js';
import { FIELD_SIZE, cellCenterFP } from '../src/core/grid.js';
import { Rng } from '../src/core/rng.js';
import { createBattle, queueDeploy, step } from '../src/core/battle.js';
import { spatialOf } from '../src/core/spatial.js';
import { takeProjectile, returnProjectile } from '../src/core/pools.js';
import { STRESS_ARMY, stressDeployPlan, stressParams, stressVillage } from '../src/core/stress-village.js';

console.log('Leistung (Raster, A*-Begrenzung, Pools) – Tests');

/** Frischer Stresskampf mit eingeplanten Absetzungen. */
function stressBattle() {
  const battle = createBattle(stressParams());
  for (const d of stressDeployPlan(battle.grid, FIELD_SIZE)) {
    assert(queueDeploy(battle, { playerId: 1, ...d }).ok, `Absetzen ${d.type} ${d.cellX}/${d.cellY}`);
  }
  return battle;
}

test('Stresstest-Dorf: 75 Mauern, Rathaus 5, Armee 70 + 1 + 6', () => {
  const v = stressVillage();
  assertEqual(v.buildings.filter((b) => b.type === 'mauer').length, 75);
  assertEqual(v.buildings.find((b) => b.type === 'rathaus').level, 5);
  assertEqual(STRESS_ARMY.troops.krieger + STRESS_ARMY.troops.steingolem + STRESS_ARMY.troops.heiler, 77);
});

test('Raster: nächstes Gebäude = Suche über alle (300 Punkte, auch ausserhalb)', () => {
  const battle = createBattle(stressParams());
  const index = spatialOf(battle);
  const rng = new Rng(7);
  // ein paar Gebäude zerstören, damit Lücken entstehen
  for (const b of battle.buildings) if (b.id % 3 === 0) b.alive = false;
  for (let n = 0; n < 300; n++) {
    const x = rng.int(-2 * FP, (FIELD_SIZE + 2) * FP);
    const y = rng.int(-2 * FP, (FIELD_SIZE + 2) * FP);
    const accept = n % 2 ? (/** @type {any} */ b) => b.alive && !b.isTrap && !b.isWall
      : (/** @type {any} */ b) => b.alive && b.category === 'defense';
    let best = null;
    let bestD = Infinity;
    for (const b of battle.buildings) {
      if (b.isTrap || !accept(b)) continue;
      const c = cellCenterFP(battle.grid.nearestCellOfBuilding(b, x, y));
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < bestD) { bestD = d; best = b; }
    }
    assertEqual(index.nearestBuilding(x, y, accept)?.id ?? null, best?.id ?? null, `Punkt ${x}/${y}`);
  }
});

test('Raster: nächste Truppe im Umkreis = Suche über alle', () => {
  const battle = stressBattle();
  for (let i = 0; i < 60; i++) step(battle);
  const index = spatialOf(battle);
  index.indexTroops();
  const rng = new Rng(3);
  for (let n = 0; n < 200; n++) {
    const x = rng.int(0, FIELD_SIZE * FP);
    const y = rng.int(0, FIELD_SIZE * FP);
    const r = rng.int(FP, 9 * FP);
    let best = null;
    let bestD = Infinity;
    for (const t of battle.troops) {
      const d = (t.x - x) ** 2 + (t.y - y) ** 2;
      if (d > r * r) continue;
      if (d < bestD || (d === bestD && t.id < best.id)) { bestD = d; best = t; }
    }
    const found = index.nearestTroop(x, y, r, (t) => (t.x - x) ** 2 + (t.y - y) ** 2 <= r * r);
    assertEqual(found?.id ?? null, best?.id ?? null);
  }
});

test(`Höchstens ${CONFIG.performance.maxPathSearchesPerTick} neue A*-Suchen pro Tick (70 Krieger gleichzeitig)`, () => {
  const params = stressParams();
  const battle = createBattle(params);
  const plan = stressDeployPlan(battle.grid, FIELD_SIZE).filter((d) => d.type === 'krieger');
  for (const d of plan) queueDeploy(battle, { playerId: 1, ...d, tick: 0 });
  let maxPerTick = 0;
  let total = 0;
  while (!battle.ended && battle.tick < 300) {
    const before = battle.grid.pathSearches;
    step(battle);
    maxPerTick = Math.max(maxPerTick, battle.grid.pathSearches - before);
    total += battle.grid.pathSearches - before;
  }
  assert(maxPerTick <= CONFIG.performance.maxPathSearchesPerTick, `max ${maxPerTick}`);
  assert(maxPerTick === CONFIG.performance.maxPathSearchesPerTick, 'Begrenzung greift hier wirklich');
  assert(total > 20 && battle.percent > 0, 'Truppen kommen trotzdem voran');
});

test('Stresskampf ist deterministisch (zweimal gleich)', () => {
  const run = () => {
    const b = stressBattle();
    while (!b.ended) step(b);
    return [b.result.checksum, b.result.percent, b.tick];
  };
  assertEqual(JSON.stringify(run()), JSON.stringify(run()));
});

test('Geschoss-Pool: zurückgelegte Objekte werden wiederverwendet', () => {
  const battle = {};
  const a = takeProjectile(battle);
  returnProjectile(battle, a);
  assert(takeProjectile(battle) === a, 'gleiches Objekt');
  assert(takeProjectile(battle) !== a, 'leerer Pool liefert neues Objekt');
});

test('Kampf legt keine neuen Geschoss-Objekte an, wenn der Pool reicht', () => {
  const battle = stressBattle();
  for (let i = 0; i < 120; i++) step(battle);
  const seen = new Set();
  let shots = 0;
  for (let i = 0; i < 80 && !battle.ended; i++) {
    const before = battle.events.length;
    step(battle);
    for (let k = before; k < battle.events.length; k++) if (battle.events[k].t === 'shoot') shots += 1;
    for (const p of battle.defenseProjectiles) seen.add(p);
  }
  assert(shots > seen.size, `mehr Schüsse (${shots}) als Geschoss-Objekte`);
  assert(seen.size < 80, `nur wenige verschiedene Geschoss-Objekte (${seen.size})`);
});

summary();
