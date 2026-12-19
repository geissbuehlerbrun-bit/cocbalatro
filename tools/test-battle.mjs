/**
 * Tests für den kompletten Kampf (src/core/battle.js).
 * Aufruf: npm test
 */
import { performance } from 'node:perf_hooks';
import { test, assert, assertEqual, expectOk, summary } from './lib/testing.mjs';
import { ARMY_70, fullTownHall5Village } from './lib/fixtures.mjs';
import {
  createBattle, queueDeploy, step, runFast, replayBattle, surrender, canDeployAt,
} from '../src/core/battle.js';
import { slotsUsed } from '../src/core/army.js';
import { Rng } from '../src/core/rng.js';
import { CONFIG } from '../src/config.js';
import { createStartArmy } from '../src/core/army.js';
import { validateVillage } from '../src/core/village.js';

console.log('src/core/battle.js – Tests');

/** Dorf nur mit Rathaus in der Mitte. */
const HALL_ONLY = { buildings: [{ id: 1, type: 'rathaus', level: 1, x: 11, y: 11 }] };

/**
 * Freie Absetz-Felder am Rand, deterministisch reihum.
 * @param {ReturnType<typeof createBattle>} battle
 * @returns {Array<[number, number]>}
 */
function edgeCells(battle) {
  const cells = [];
  for (let k = 0; k < 30; k++) cells.push([k, 0], [29, k], [29 - k, 29], [0, 29 - k]);
  return cells.filter(([x, y]) => canDeployAt(battle, x, y));
}

/**
 * Setzt die ganze Armee reihum am Rand ab (alle im Tick 0).
 * @param {ReturnType<typeof createBattle>} battle
 * @param {{troops: Record<string, number>}} army
 */
function deployAll(battle, army) {
  const cells = edgeCells(battle);
  let i = 0;
  for (const type of Object.keys(army.troops).sort()) {
    for (let n = 0; n < army.troops[type]; n++) {
      const [x, y] = cells[(i * 7) % cells.length];
      expectOk(queueDeploy(battle, { playerId: 1, type, cellX: x, cellY: y, tick: battle.tick }), 'deploy');
      i += 1;
    }
  }
}

test('Startarmee gegen ein Dorf nur mit Rathaus → 3 Sterne', () => {
  const battle = createBattle({ defenderVillage: HALL_ONLY, attackerArmy: createStartArmy(), seed: 1, mode: 'pvp' });
  deployAll(battle, createStartArmy());
  const r = runFast(battle);
  assertEqual(r.stars, 3, 'Sterne');
  assertEqual(r.percent, 100, 'Prozent');
  assert(r.townHallDestroyed, 'Rathaus steht');
  assertEqual(r.endReason, 'complete', 'Endgrund');
  assert(r.ticksUsed < battle.durationTicks, 'Zeit verbraucht');
});

test('Kein Absetzen → Ende nach Ablauf der Zeit, 0 Sterne', () => {
  const battle = createBattle({
    defenderVillage: HALL_ONLY, attackerArmy: createStartArmy(), seed: 1, mode: 'kobold', durationSeconds: 45,
  });
  const r = runFast(battle);
  assertEqual(r.stars, 0, 'Sterne');
  assertEqual(r.ticksUsed, 450, 'Ticks (45 s)');
  assertEqual(r.endReason, 'time', 'Endgrund');
});

test('Absetzen in der roten Zone wird abgelehnt', () => {
  const battle = createBattle({ defenderVillage: HALL_ONLY, attackerArmy: createStartArmy(), seed: 1, mode: 'pvp' });
  const r = queueDeploy(battle, { playerId: 1, type: 'krieger', cellX: 12, cellY: 13, tick: 0 });
  assert(!r.ok, 'angenommen');
  assertEqual(battle.events.filter((e) => e.t === 'deployRejected').length, 1, 'deployRejected-Event');
  assertEqual(battle.inputs.length, 0, 'ins Replay aufgenommen');
  assert(!queueDeploy(battle, { playerId: 1, type: 'magier', cellX: 0, cellY: 0, tick: 0 }).ok, 'Truppe nicht in Armee');
  assert(queueDeploy(battle, { playerId: 1, type: 'krieger', cellX: 0, cellY: 0, tick: 0 }).ok, 'Rand abgelehnt');
});

test('Truppe erscheint bei Tick + 5; letzter Vorrat geht an kleinere Spieler-ID', () => {
  const battle = createBattle({ defenderVillage: HALL_ONLY, attackerArmy: { troops: { krieger: 1 } }, seed: 1, mode: 'pvp' });
  queueDeploy(battle, { playerId: 2, type: 'krieger', cellX: 0, cellY: 0, tick: 0 });
  queueDeploy(battle, { playerId: 1, type: 'krieger', cellX: 29, cellY: 29, tick: 0 });
  for (let i = 0; i < 5; i++) step(battle);
  assertEqual(battle.troops.length, 0, 'zu früh erschienen');
  step(battle);
  assertEqual(battle.troops.length, 1, 'nicht erschienen');
  assertEqual(battle.troops[0].team, 1, 'Spieler 1 bekommt die letzte Einheit');
  assertEqual(battle.events.filter((e) => e.t === 'deployRejected' && e.playerId === 2).length, 1, 'Spieler 2 abgelehnt');
});

test('Aufgeben beendet den Kampf', () => {
  const battle = createBattle({ defenderVillage: HALL_ONLY, attackerArmy: createStartArmy(), seed: 1, mode: 'pvp' });
  for (let i = 0; i < 20; i++) step(battle);
  surrender(battle, 1);
  step(battle);
  assert(battle.ended && battle.result.endReason === 'surrender', 'nicht beendet');
});

/**
 * Zufälliger Kampf: zufällige Truppen zu zufälligen Zeiten.
 * @param {number} seed
 */
function randomParams(seed) {
  const rng = new Rng(seed);
  const village = fullTownHall5Village();
  const kinds = ['krieger', 'bogenschuetze', 'pluenderer', 'sprengmeister', 'schildtraeger', 'katapult',
    'magier', 'bombenballon', 'heiler', 'greif', 'steingolem'];
  /** @type {Record<string, number>} */
  const troops = {};
  for (let i = 0; i < 6; i++) troops[rng.pick(kinds)] = rng.int(1, 6);
  /** @type {Record<string, number>} */
  const research = {};
  for (const k of kinds) research[k] = rng.int(1, 5);
  return {
    params: { defenderVillage: village, attackerArmy: { troops }, attackerResearch: research, seed, mode: 'pvp' },
    rng,
  };
}

test('Live-Kampf und replayBattle: gleiche Checksumme (10 zufällige Kämpfe)', () => {
  const sums = [];
  for (let seed = 1; seed <= 10; seed++) {
    const { params, rng } = randomParams(seed);
    const battle = createBattle(params);
    const cells = edgeCells(battle);
    while (!battle.ended) {
      if (battle.tick < 300 && rng.int(0, 3) === 0) {
        const types = Object.keys(battle.reserve).filter((k) => battle.reserve[k] > 0);
        if (types.length > 0) {
          const [x, y] = rng.pick(cells);
          queueDeploy(battle, { playerId: rng.int(1, 2), type: rng.pick(types), cellX: x, cellY: y, tick: battle.tick });
        }
      }
      step(battle);
    }
    const replay = replayBattle(params, battle.inputs);
    assertEqual(replay.checksum, battle.result.checksum, `Seed ${seed}: Checksumme`);
    assertEqual(replay.stars, battle.result.stars, `Seed ${seed}: Sterne`);
    sums.push(`${battle.result.stars}★ ${battle.result.percent}%`);
  }
  console.log(`      Ergebnisse: ${sums.join(' · ')}`);
});

test('Beute: halb zerstörtes Goldlager gibt halbe Beute', () => {
  const village = { buildings: [
    { id: 1, type: 'kobold_rathaus', level: 1, x: 11, y: 11, hp: 1000 },
    { id: 2, type: 'kobold_goldlager', level: 1, x: 2, y: 2 },
    { id: 3, type: 'kobold_energiespeicher', level: 1, x: 20, y: 2 },
  ] };
  const battle = createBattle({
    defenderVillage: village, attackerArmy: { troops: { krieger: 1 } }, seed: 1, mode: 'kobold',
    koboldLoot: { gold: 1000, energy: 500 }, durationSeconds: 45,
  });
  const lager = battle.buildings.find((b) => b.id === 2);
  assertEqual(lager.maxHp100, 40000, 'Kobold-Goldlager 400 HP');
  lager.hp100 = 20000;
  surrender(battle, 1);
  step(battle);
  assertEqual(battle.result.loot.gold, 400, 'halbe Beute aus dem Lager (80 % von 1000 / 2)');
  assertEqual(battle.result.loot.energy, 0, 'Energie');
  const full = createBattle({ defenderVillage: village, attackerArmy: { troops: {} }, seed: 1, mode: 'kobold',
    koboldLoot: { gold: 1000, energy: 500 } });
  for (const b of full.buildings) b.hp100 = 0;
  surrender(full, 1);
  step(full);
  assertEqual(full.result.loot.gold, 1000, 'volle Beute Gold');
  assertEqual(full.result.loot.energy, 500, 'volle Beute Energie');
});

test('Performance: 70 Plätze gegen volles RH5-Dorf unter 150 ms', () => {
  const village = fullTownHall5Village();
  expectOk(validateVillage(village), 'RH5-Dorf gültig');
  assertEqual(slotsUsed(ARMY_70), 70, 'Plätze');
  const research = Object.fromEntries(Object.keys(CONFIG.troops).map((k) => [k, 3]));
  const params = { defenderVillage: village, attackerArmy: ARMY_70, attackerResearch: research, seed: 5, mode: 'pvp' };
  const warm = createBattle(params);
  deployAll(warm, ARMY_70);
  runFast(warm);
  const times = [];
  let result = null;
  let battle = null;
  for (let i = 0; i < 3; i++) {
    battle = createBattle(params);
    deployAll(battle, ARMY_70);
    const t0 = performance.now();
    result = runFast(battle);
    times.push(performance.now() - t0);
  }
  const best = Math.min(...times);
  console.log(`      ${village.buildings.length} Gebäude, ${battle.events.length} Events, ${result.ticksUsed} Ticks, `
    + `${result.stars}★ ${result.percent}% – ${best.toFixed(1)} ms (bester von 3: ${times.map((t) => t.toFixed(0)).join('/')})`);
  assert(best < 150, `zu langsam: ${best.toFixed(1)} ms`);
});

summary();
