/**
 * Tests für src/core/defenses.js und src/core/traps.js.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { createBattleState, getBuilding } from '../src/core/battle-state.js';
import { spawnTroop, stepTroops } from '../src/core/troops.js';
import { stepDefenses } from '../src/core/defenses.js';
import { stepTraps } from '../src/core/traps.js';
import { checksum } from '../src/core/hash.js';
import { createStartVillage } from '../src/core/village.js';
import { FP } from '../src/core/fixed.js';

console.log('src/core/defenses.js + traps.js – Tests');

/**
 * Mitte eines Feldes (mit Rand) in FP.
 * @param {number} cx
 * @param {number} cy
 * @returns {[number, number]}
 */
function at(cx, cy) {
  return [cx * FP + FP / 2, cy * FP + FP / 2];
}

/**
 * Kampf-Tick: Truppen, Verteidigung, Fallen.
 * @param {ReturnType<typeof createBattleState>} battle
 * @param {number} ticks
 * @param {{troops?: boolean}} [opts] troops=false: Truppen bleiben stehen
 */
function run(battle, ticks, { troops = true } = {}) {
  for (let i = 0; i < ticks; i++) {
    if (troops) stepTroops(battle);
    stepDefenses(battle);
    stepTraps(battle);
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

test('Kanone St. 1 tötet einen Krieger (120 HP) in 3 Schüssen (43.2 pro Schuss)', () => {
  // Kanone Dorf (10,10) = Feld 12..14, Mitte (13.5, 13.5)
  const battle = createBattleState([{ id: 1, type: 'kanone', x: 10, y: 10 }]);
  const k = spawnTroop(battle, 'krieger', 1, ...at(8, 13), { immediate: true });
  run(battle, 100);
  assertEqual(k.state, 'removed', 'Krieger lebt noch');
  const shots = eventsOf(battle, 'shoot').filter((e) => e.from === 1);
  const hits = eventsOf(battle, 'hit').filter((e) => e.kind === 'troop' && e.to === k.id);
  assertEqual(shots.length, 3, 'Schüsse');
  assertEqual(hits.length, 3, 'Treffer');
  assert(hits.slice(0, 2).every((e) => e.dmg === 4320), 'Schaden pro Schuss 43.2');
  assertEqual(shots[0].tick, 0, 'erster Schuss sofort');
  assertEqual(hits[0].tick - shots[0].tick, 3, 'Flugzeit 3 Ticks');
  assertEqual(shots[1].tick - shots[0].tick, 8, 'Abstand 8 Ticks');
});

test('Kanone ignoriert einen Greif', () => {
  const battle = createBattleState([{ id: 1, type: 'kanone', x: 10, y: 10 }]);
  spawnTroop(battle, 'greif', 1, ...at(8, 13), { immediate: true });
  run(battle, 60);
  assertEqual(eventsOf(battle, 'shoot').length, 0, 'Schüsse auf Greif');
});

test('Luftabwehr ignoriert Krieger, trifft Greif', () => {
  const battle = createBattleState([{ id: 1, type: 'luftabwehr', x: 10, y: 10 }]);
  spawnTroop(battle, 'krieger', 1, ...at(8, 13), { immediate: true });
  run(battle, 40);
  assertEqual(eventsOf(battle, 'shoot').length, 0, 'Schüsse auf Krieger');
  const g = spawnTroop(battle, 'greif', 1, ...at(6, 13), { immediate: true });
  run(battle, 5);
  assert(eventsOf(battle, 'shoot').some((e) => e.to === g.id), 'Greif nicht beschossen');
});

test('Mörser trifft keine Truppe näher als 4 Felder', () => {
  const battle = createBattleState([{ id: 1, type: 'moerser', x: 10, y: 10 }]);
  spawnTroop(battle, 'krieger', 1, ...at(10, 13), { immediate: true }); // 3 Felder
  run(battle, 80);
  assertEqual(eventsOf(battle, 'shoot').length, 0, 'Schuss im toten Winkel');
  const far = createBattleState([{ id: 1, type: 'moerser', x: 10, y: 10 }]);
  const k = spawnTroop(far, 'krieger', 1, ...at(5, 13), { immediate: true }); // 8 Felder
  run(far, 1, { troops: false });
  const shot = eventsOf(far, 'shoot')[0];
  assert(shot && shot.to === k.id && shot.flightTicks === 15, 'kein Schuss auf 8 Felder');
});

test('Mörser trifft den Abschusspunkt: laufende Truppe weicht aus', () => {
  const battle = createBattleState([{ id: 1, type: 'moerser', x: 10, y: 10 }, { id: 2, type: 'kobold_huette', x: 0, y: 20 }]);
  const k = spawnTroop(battle, 'krieger', 1, ...at(5, 13), { immediate: true });
  run(battle, 16);
  const impact = eventsOf(battle, 'impact')[0];
  assert(impact, 'kein Einschlag');
  assertEqual(k.hp100, k.maxHp100, 'Krieger trotz Ausweichen getroffen');
});

test('Blitzturm wird erst bei Abstand < 6 aufgedeckt', () => {
  // Blitzturm Dorf (10,10) = Feld 12..13 (2×2), linker Rand bei x = 12000
  const battle = createBattleState([{ id: 1, type: 'blitzturm', x: 10, y: 10 }]);
  const k = spawnTroop(battle, 'krieger', 1, 5500, 12500, { immediate: true }); // 6.5 Felder
  run(battle, 3, { troops: false });
  assert(!getBuilding(battle, 1).revealed, 'zu früh aufgedeckt');
  k.x = 6000; // genau 6 Felder: noch nicht
  run(battle, 1, { troops: false });
  assert(!getBuilding(battle, 1).revealed, 'bei genau 6 aufgedeckt');
  k.x = 6100; // 5.9 Felder
  run(battle, 1, { troops: false });
  assert(getBuilding(battle, 1).revealed, 'nicht aufgedeckt');
  assertEqual(eventsOf(battle, 'reveal').length, 1, 'reveal-Event');
  // Aufdecken zählt zum Rand, schiessen (Reichweite 6) zum Mittelpunkt (13000, 13000).
  k.x = 8000;
  run(battle, 1, { troops: false });
  assert(eventsOf(battle, 'shoot').length >= 1, 'schiesst nach Aufdeckung nicht');
  assertEqual(eventsOf(battle, 'shoot')[0].flightTicks, 0, 'Blitz sofort');
});

test('Flammenwerfer trifft alle Bodentruppen im Kegel, nicht dahinter', () => {
  // Flammenwerfer Dorf (10,10) = Feld 12..13, Mitte (13, 13) = 13000 FP
  const battle = createBattleState([{ id: 1, type: 'flammenwerfer', x: 10, y: 10 }]);
  const a = spawnTroop(battle, 'krieger', 1, 10500, 13000, { immediate: true }); // links, 2.5
  const b = spawnTroop(battle, 'krieger', 1, 10000, 14000, { immediate: true }); // links, im Kegel
  const c = spawnTroop(battle, 'krieger', 1, 15500, 13000, { immediate: true }); // rechts, ausserhalb
  run(battle, 1, { troops: false });
  const flame = eventsOf(battle, 'flame')[0];
  assert(flame, 'keine Flamme');
  assertEqual(flame.dir, 4, 'Richtung West');
  assertEqual(flame.hits.join(), `${a.id},${b.id}`, 'Treffer');
  assertEqual(c.hp100, c.maxHp100, 'Truppe hinten getroffen');
  run(battle, 2, { troops: false });
  assertEqual(eventsOf(battle, 'flame').length, 2, 'alle 2 Ticks');
});

test('Federfalle entfernt 5 Krieger; bei 2 Schildträgern genau einen', () => {
  const battle = createBattleState([{ id: 1, type: 'federfalle', x: 10, y: 10 }, { id: 2, type: 'kobold_huette', x: 0, y: 0 }]);
  const pos = at(12, 12);
  const ks = [];
  for (let i = 0; i < 7; i++) ks.push(spawnTroop(battle, 'krieger', 1, ...pos, { immediate: true }));
  run(battle, 1, { troops: false });
  assertEqual(ks.filter((k) => k.state === 'removed').length, 5, 'entfernte Krieger');
  assertEqual(ks.slice(0, 5).every((k) => k.state === 'removed'), true, 'nach ID sortiert');
  assertEqual(eventsOf(battle, 'trapReveal').length, 1, 'trapReveal');

  const b2 = createBattleState([{ id: 1, type: 'federfalle', x: 10, y: 10 }, { id: 2, type: 'kobold_huette', x: 0, y: 0 }]);
  const s1 = spawnTroop(b2, 'schildtraeger', 1, ...pos, { immediate: true });
  const s2 = spawnTroop(b2, 'schildtraeger', 1, ...pos, { immediate: true });
  run(b2, 1, { troops: false });
  assertEqual(s1.state, 'removed', 'erster Schildträger');
  assertEqual(s2.state, 'moving', 'zweiter Schildträger');
  run(b2, 3, { troops: false });
  assertEqual(eventsOf(b2, 'trap').length, 1, 'löst nur einmal aus');
});

test('Bombe trifft eine Gruppe von 6 Kriegern alle', () => {
  const battle = createBattleState([{ id: 1, type: 'bombe', x: 10, y: 10 }, { id: 2, type: 'kobold_huette', x: 0, y: 0 }]);
  const offsets = [[0, 0], [600, 0], [-600, 0], [0, 600], [0, -600], [700, 700]];
  const [cx, cy] = at(12, 12);
  const ks = offsets.map(([dx, dy]) => spawnTroop(battle, 'krieger', 1, cx + dx, cy + dy, { immediate: true }));
  run(battle, 1, { troops: false });
  const fuse = eventsOf(battle, 'trap')[0];
  assertEqual(fuse.phase, 'fuse', 'Zünder');
  run(battle, 5, { troops: false });
  const boom = eventsOf(battle, 'trap')[1];
  assertEqual(boom.phase, 'explode', 'Explosion');
  assertEqual(boom.tick - fuse.tick, 5, '5 Ticks Verzögerung');
  assert(ks.every((k) => k.hp100 === 12000 - 6000), 'nicht alle 6 Krieger getroffen');
});

test('Luftmine trifft genau eine Lufttruppe mit 250', () => {
  const battle = createBattleState([{ id: 1, type: 'luftmine', x: 10, y: 10 }]);
  const [cx, cy] = at(12, 12);
  const g1 = spawnTroop(battle, 'greif', 1, cx + 1000, cy, { immediate: true });
  const g2 = spawnTroop(battle, 'greif', 1, cx - 1000, cy, { immediate: true });
  spawnTroop(battle, 'krieger', 1, cx, cy, { immediate: true });
  run(battle, 1, { troops: false });
  assertEqual(g1.hp100, 50000 - 25000, 'erster Greif (kleinere ID)');
  assertEqual(g2.hp100, 50000, 'zweiter Greif');
});

/**
 * Voller Kampf mit Verteidigung, Fallen und gemischten Truppen.
 * @param {number} seed
 */
function fullBattle(seed) {
  const v = createStartVillage();
  const extra = [
    { id: 50, type: 'kanone', x: 4, y: 4, level: 2 }, { id: 51, type: 'bogenturm', x: 19, y: 4 },
    { id: 52, type: 'moerser', x: 4, y: 19 }, { id: 53, type: 'blitzturm', x: 20, y: 20 },
    { id: 54, type: 'flammenwerfer', x: 9, y: 6 }, { id: 55, type: 'luftabwehr', x: 18, y: 18 },
    { id: 56, type: 'ballista', x: 3, y: 12 }, { id: 57, type: 'bombe', x: 8, y: 8 },
    { id: 58, type: 'federfalle', x: 17, y: 8 }, { id: 59, type: 'luftmine', x: 14, y: 6 },
    { id: 60, type: 'goldlager', x: 21, y: 11 },
  ];
  const battle = createBattleState([...v.buildings, ...extra], { seed });
  const types = ['krieger', 'bogenschuetze', 'pluenderer', 'sprengmeister', 'katapult', 'magier',
    'bombenballon', 'heiler', 'greif', 'steingolem', 'schildtraeger'];
  for (let t = 0; t < 900; t++) {
    if (t < 120 && t % 4 === 0) {
      const side = battle.rng.int(0, 3);
      const k = battle.rng.int(0, 29);
      const [cx, cy] = [[k, 0], [29, k], [k, 29], [0, k]][side];
      spawnTroop(battle, battle.rng.pick(types), battle.rng.int(1, 3), ...at(cx, cy));
    }
    run(battle, 1);
  }
  return battle;
}

test('Determinismus: identische Event-Checksumme bei zwei Läufen', () => {
  const a = fullBattle(99);
  const b = fullBattle(99);
  assertEqual(checksum(a.events), checksum(b.events), 'Event-Prüfsumme');
  const kinds = ['shoot', 'flame', 'trap', 'reveal', 'death', 'destroyed'];
  const counts = kinds.map((k) => `${k} ${eventsOf(a, k).length}`).join(', ');
  console.log(`      ${a.events.length} Events: ${counts}`);
  assert(eventsOf(a, 'shoot').length > 10 && eventsOf(a, 'death').length > 0, 'Kampf zu ruhig');
  assert(checksum(fullBattle(100).events) !== checksum(a.events), 'anderer Seed gleich');
});

summary();
