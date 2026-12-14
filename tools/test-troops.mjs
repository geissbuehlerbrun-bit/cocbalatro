/**
 * Tests für src/core/troops.js mit einem Mini-Kampf-Stub (ohne
 * Verteidigung). Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { createBattleState, getBuilding } from '../src/core/battle-state.js';
import { spawnTroop, stepTroops, takeDamage, isTargetableBy } from '../src/core/troops.js';
import { checksum } from '../src/core/hash.js';
import { createStartVillage } from '../src/core/village.js';
import { FP } from '../src/core/fixed.js';

console.log('src/core/troops.js – Tests');

/**
 * Mitte eines Feldes (mit Rand) in FP.
 * @param {number} cx
 * @param {number} cy
 */
function at(cx, cy) {
  return [cx * FP + FP / 2, cy * FP + FP / 2];
}

/**
 * Lässt den Kampf laufen, bis stop() wahr ist oder maxTicks erreicht sind.
 * @param {ReturnType<typeof createBattleState>} battle
 * @param {number} maxTicks
 * @param {() => boolean} [stop]
 */
function run(battle, maxTicks, stop = () => false) {
  for (let i = 0; i < maxTicks && !stop(); i++) {
    stepTroops(battle);
    battle.tick += 1;
  }
}

/**
 * @param {ReturnType<typeof createBattleState>} battle
 * @param {string} t
 */
function eventsOf(battle, t) {
  return battle.events.filter((e) => e.t === t);
}

test('Spawn: 5 Ticks warten, dann unterwegs', () => {
  const battle = createBattleState([{ id: 1, type: 'kobold_huette', x: 10, y: 10 }]);
  const k = spawnTroop(battle, 'krieger', 1, ...at(2, 2));
  run(battle, 5);
  assertEqual(k.state, 'spawning', 'nach 5 Ticks (Tick 0..4)');
  run(battle, 1);
  assertEqual(k.state, 'moving', 'ab Tick 5');
  assert(!isTargetableBy({ ...k, state: 'spawning' }, { type: 'kanone' }), 'spawning darf nicht beschossen werden');
  assert(isTargetableBy(k, { type: 'kanone' }), 'Kanone trifft Boden');
  assert(!isTargetableBy(k, { type: 'luftabwehr' }), 'Luftabwehr trifft keinen Boden');
});

test('1 Krieger zerstört eine Hütte (200 HP) in 15 Schlägen', () => {
  const battle = createBattleState([{ id: 1, type: 'kobold_huette', x: 10, y: 10 }]);
  const k = spawnTroop(battle, 'krieger', 1, ...at(2, 13));
  const hut = getBuilding(battle, 1);
  run(battle, 600, () => !hut.alive);
  assert(!hut.alive, 'Hütte steht noch');
  const hits = eventsOf(battle, 'hit').filter((e) => e.from === k.id && e.to === 1);
  assertEqual(hits.length, 15, 'Schläge');
  for (let i = 1; i < hits.length; i++) assertEqual(hits[i].tick - hits[i - 1].tick, 10, 'Abstand zwischen Schlägen');
  assertEqual(hits.reduce((s, e) => s + e.dmg, 0), 20000, 'Gesamtschaden hp100');
  assertEqual(eventsOf(battle, 'destroyed').length, 1, 'destroyed-Event');
});

test('Plünderer ignoriert eine nähere Hütte und läuft zum Goldlager', () => {
  const battle = createBattleState([
    { id: 1, type: 'kobold_huette', x: 4, y: 10 },
    { id: 2, type: 'goldlager', x: 18, y: 10, hp: 400 }, // Kobold-Goldlager
  ]);
  const p = spawnTroop(battle, 'pluenderer', 1, ...at(2, 12));
  run(battle, 800, () => !getBuilding(battle, 2).alive);
  assertEqual(eventsOf(battle, 'target')[0].targetId, 2, 'erstes Ziel');
  assert(!getBuilding(battle, 2).alive, 'Goldlager steht noch');
  assert(getBuilding(battle, 1).alive, 'Hütte wurde angegriffen');
  const hit = eventsOf(battle, 'hit').find((e) => e.from === p.id);
  assertEqual(hit.dmg, 2000, 'doppelter Schaden (10 × 2 × 100)');
});

test('Sprengmeister sprengt eine Mauer St. 1 (300 HP) mit einer Explosion', () => {
  const battle = createBattleState([
    { id: 1, type: 'kobold_huette', x: 15, y: 10 },
    { id: 2, type: 'mauer', x: 8, y: 11 },
  ]);
  const s = spawnTroop(battle, 'sprengmeister', 1, ...at(2, 13));
  run(battle, 400, () => s.state === 'removed');
  assertEqual(eventsOf(battle, 'explode').length, 1, 'Explosionen');
  assert(!getBuilding(battle, 2).alive, 'Mauer steht noch');
  assertEqual(s.state, 'removed', 'Sprengmeister lebt noch');
  assertEqual(getBuilding(battle, 1).hp100, 20000, 'Hütte ausserhalb r 1.5 getroffen');
});

test('Sprengmeister ohne Mauern explodiert am nächsten Gebäude mit 60', () => {
  const battle = createBattleState([{ id: 1, type: 'kobold_huette', x: 10, y: 10 }]);
  const s = spawnTroop(battle, 'sprengmeister', 1, ...at(2, 13));
  run(battle, 400, () => s.state === 'removed');
  assertEqual(getBuilding(battle, 1).hp100, 20000 - 6000, 'Hütte nach Explosion');
});

test('Golem-Tod erzeugt 2 Mini-Golems', () => {
  const battle = createBattleState([{ id: 1, type: 'kanone', x: 10, y: 10 }]);
  const g = spawnTroop(battle, 'steingolem', 1, ...at(5, 5), { immediate: true });
  takeDamage(g, g.hp100, battle, 1);
  assertEqual(g.state, 'dead', 'Golem tot');
  const minis = battle.troops.filter((t) => t.type === 'miniGolem');
  assertEqual(minis.length, 2, 'Mini-Golems');
  assertEqual(minis[0].x, g.x - 500, 'links versetzt');
  assertEqual(minis[1].x, g.x + 500, 'rechts versetzt');
  assert(minis.every((m) => m.state === 'moving' && m.hp100 === 40000), 'sofort aktiv mit 400 HP');
  assertEqual(eventsOf(battle, 'split').length, 1, 'split-Event');
  run(battle, 2);
  assertEqual(g.state, 'removed', 'Golem nach einem Tick entfernt');
  assertEqual(minis[0].targetId, 1, 'Mini-Golem greift Verteidigung an');
});

test('Heiler heilt einen verletzten Krieger und überheilt nie', () => {
  // Hütte nah: Der Krieger bleibt stehen und kämpft, der langsamere Heiler
  // (Tempo 1.5 statt 2.0) holt ihn ein.
  const battle = createBattleState([{ id: 1, type: 'kobold_huette', x: 4, y: 2 }]);
  const k = spawnTroop(battle, 'krieger', 1, ...at(3, 3), { immediate: true });
  const h = spawnTroop(battle, 'heiler', 1, ...at(2, 2), { immediate: true });
  takeDamage(k, 5000, battle);
  let maxSeen = 0;
  run(battle, 120, () => {
    maxSeen = Math.max(maxSeen, k.hp100);
    return false;
  });
  const heals = eventsOf(battle, 'heal');
  assert(heals.length >= 4, `zu wenige Heilungen: ${heals.length}`);
  assert(heals.every((e) => e.from === h.id && e.to === k.id && e.amount <= 1500), 'Heilmenge');
  assertEqual(k.hp100, k.maxHp100, 'voll geheilt');
  assert(maxSeen <= k.maxHp100, 'überheilt');
  assertEqual(heals.reduce((s, e) => s + e.amount, 0), 5000, 'genau der Schaden geheilt');
  assertEqual(h.followId, k.id, 'folgt dem Krieger');
});

test('Katapult: Geschoss fliegt 10 Ticks, verpufft bei zerstörtem Ziel', () => {
  const battle = createBattleState([{ id: 1, type: 'kobold_huette', x: 10, y: 10 }]);
  spawnTroop(battle, 'katapult', 1, ...at(4, 13), { immediate: true });
  run(battle, 40);
  const shot = eventsOf(battle, 'shoot')[0];
  const impact = eventsOf(battle, 'impact')[0];
  assert(shot && impact, 'kein Schuss');
  assertEqual(impact.tick - shot.tick, 10, 'Flugzeit');
  battle.projectiles.push({ from: 99, targetId: 1, x: 0, y: 0, impactTick: battle.tick, dmg100: 1, splashFP: 0 });
  getBuilding(battle, 1).alive = false;
  run(battle, 1);
  assertEqual(eventsOf(battle, 'fizzle').length, 1, 'verpufft');
});

test('Ballon fliegt über Mauern direkt zur Verteidigung', () => {
  const ring = [];
  let id = 10;
  for (let x = 8; x <= 14; x++) for (let y = 8; y <= 14; y++) {
    if (x === 8 || x === 14 || y === 8 || y === 14) ring.push({ id: id++, type: 'mauer', x, y });
  }
  const battle = createBattleState([{ id: 1, type: 'kanone', x: 10, y: 10 }, { id: 2, type: 'kobold_huette', x: 2, y: 2 }, ...ring]);
  const b = spawnTroop(battle, 'bombenballon', 1, ...at(2, 13), { immediate: true });
  run(battle, 300, () => !getBuilding(battle, 1).alive);
  assertEqual(eventsOf(battle, 'target')[0].targetId, 1, 'Ziel Kanone');
  assert(!getBuilding(battle, 1).alive, 'Kanone steht noch');
  assert(eventsOf(battle, 'hit').some((e) => e.from === b.id), 'kein Treffer');
});

/**
 * Gemischter Kampf auf dem Startdorf mit zusätzlichen Gebäuden.
 * @param {number} seed
 */
function mixedBattle(seed) {
  const v = createStartVillage();
  const extra = [
    { id: 50, type: 'kanone', x: 4, y: 4 }, { id: 51, type: 'goldlager', x: 20, y: 4 },
    { id: 52, type: 'kobold_huette', x: 4, y: 20 }, { id: 53, type: 'blitzturm', x: 20, y: 20 },
  ];
  const battle = createBattleState([...v.buildings, ...extra], { seed });
  const types = ['krieger', 'bogenschuetze', 'pluenderer', 'sprengmeister', 'katapult', 'magier',
    'bombenballon', 'heiler', 'greif', 'steingolem', 'schildtraeger'];
  for (let i = 0; i < 25; i++) {
    const side = battle.rng.int(0, 3);
    const k = battle.rng.int(0, 29);
    const [cx, cy] = [[k, 0], [29, k], [k, 29], [0, k]][side];
    spawnTroop(battle, battle.rng.pick(types), battle.rng.int(1, 3), ...at(cx, cy));
  }
  for (let t = 0; t < 600; t++) {
    if (t % 50 === 25) {
      const victim = battle.troops.find((x) => x.type === 'steingolem' && x.state === 'moving');
      if (victim) takeDamage(victim, 100000, battle, 53);
    }
    stepTroops(battle);
    battle.tick += 1;
  }
  return battle;
}

test('Zwei Läufe mit gleichem Seed → identische Event-Listen', () => {
  const a = mixedBattle(4242);
  const b = mixedBattle(4242);
  assert(a.events.length > 100, `zu wenige Events: ${a.events.length}`);
  assertEqual(checksum(a.events), checksum(b.events), 'Event-Prüfsumme');
  const state = (/** @type {typeof a} */ x) => x.troops.map((t) => [t.id, t.x, t.y, t.hp100, t.state]);
  assertEqual(checksum(state(a)), checksum(state(b)), 'Truppen-Zustand');
  assert(checksum(mixedBattle(4243).events) !== checksum(a.events), 'anderer Seed gleich');
  const destroyed = eventsOf(a, 'destroyed').length;
  console.log(`      ${a.events.length} Events, ${destroyed} Gebäude zerstört, ${eventsOf(a, 'reveal').length} Aufdeckung(en)`);
});

summary();
