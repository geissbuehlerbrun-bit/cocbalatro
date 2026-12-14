/**
 * Tests für Kobold-Dörfer (src/core/kobold.js, data/kobold-layouts.js).
 * Aufruf: npm test  ·  Layout-Prüfung + Balance: node tools/check-layouts.mjs
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { KOBOLD_LAYOUTS } from '../data/kobold-layouts.js';
import {
  buildKoboldVillage, extrasForAnte, koboldLevel, koboldLoot, pickLayouts,
} from '../src/core/kobold.js';
import { createBattle, step, surrender } from '../src/core/battle.js';

console.log('src/core/kobold.js – Tests');

/** @param {{buildings: Array<{type: string}>}} v @param {string} type */
const count = (v, type) => v.buildings.filter((b) => b.type === type).length;

test('Je 4 Layouts pro Art mit Namen und eindeutigen IDs', () => {
  for (const art of /** @type {const} */ (['lager', 'festung'])) {
    assertEqual(KOBOLD_LAYOUTS[art].length, CONFIG.kobold.layoutsPerType, `${art}: Anzahl`);
    const ids = new Set(KOBOLD_LAYOUTS[art].map((l) => l.id));
    assertEqual(ids.size, 4, `${art}: eindeutige IDs`);
    for (const l of KOBOLD_LAYOUTS[art]) assert(l.name.length > 3, `${l.id}: Name`);
  }
});

test('Ante 1: Zusammensetzung wie SPEC 7, alles Stufe 1, Rathaus 1000/1500 HP', () => {
  const lager = buildKoboldVillage('lager', 'lager-1', 1);
  for (const [type, n] of Object.entries(CONFIG.kobold.camp.buildings)) assertEqual(count(lager, type), n, `Lager ${type}`);
  assert(lager.buildings.every((b) => b.level === 1), 'Stufe 1');
  assertEqual(lager.buildings.find((b) => b.type === 'kobold_rathaus')?.hp, 1000, 'Lager-Rathaus');
  const festung = buildKoboldVillage('festung', 'festung-3', 1);
  for (const [type, n] of Object.entries(CONFIG.kobold.fortress.buildings)) assertEqual(count(festung, type), n, `Festung ${type}`);
  assertEqual(festung.buildings.find((b) => b.type === 'kobold_rathaus')?.hp, 1500, 'Festungs-Rathaus');
});

test('Neuheiten: Lager +1 Verteidigung pro Ante abwechselnd, Festung gemäss SPEC', () => {
  assertEqual(extrasForAnte('lager', 1).length, 0, 'Lager Ante 1');
  assertEqual(extrasForAnte('lager', 4).map((e) => e.type).join(','), 'bogenturm,kanone,bogenturm', 'Lager Ante 4');
  const l4 = buildKoboldVillage('lager', 'lager-2', 4);
  assertEqual(count(l4, 'bogenturm'), 3, 'Bogentürme Ante 4');
  assertEqual(count(l4, 'kanone'), 2, 'Kanonen Ante 4');
  const f = (/** @type {number} */ ante) => buildKoboldVillage('festung', 'festung-2', ante);
  assertEqual(count(f(1), 'flammenwerfer'), 0, 'Ante 1 ohne Flammenwerfer');
  assertEqual(count(f(2), 'flammenwerfer') + count(f(2), 'federfalle'), 2, 'Ante 2');
  assertEqual(count(f(3), 'blitzturm') + count(f(3), 'luftmine'), 2, 'Ante 3');
  assertEqual(count(f(3), 'moerser'), 2, '2. Mörser ab Ante 3');
  assertEqual(count(f(4), 'ballista'), 1, 'Ballista ab Ante 4');
  assertEqual(count(f(5), 'blitzturm'), 2, '2. Blitzturm ab Ante 5');
  assertEqual(count(f(8), 'blitzturm'), 2, 'danach keine weiteren');
});

test('Stufe = Ante, höchstens 5; HP +20 % pro Stufe im Kampf', () => {
  assertEqual(koboldLevel(3), 3, 'Ante 3');
  assertEqual(koboldLevel(7), 5, 'Ante 7');
  const v = buildKoboldVillage('lager', 'lager-1', 2);
  assert(v.buildings.every((b) => b.level === 2), 'Stufe 2');
  const battle = createBattle({ defenderVillage: v, attackerArmy: { troops: {} }, seed: 1, mode: 'kobold' });
  const hall = battle.buildings.find((b) => b.type === 'kobold_rathaus');
  const store = battle.buildings.find((b) => b.type === 'kobold_goldlager');
  const hut = battle.buildings.find((b) => b.type === 'kobold_huette');
  assertEqual(hall?.maxHp100, 120000, 'Rathaus 1000 × 1.2');
  assertEqual(store?.maxHp100, 48000, 'Goldlager 400 × 1.2');
  assertEqual(hut?.maxHp100, 24000, 'Hütte 200 × 1.2');
});

test('Beute: Faktor pro Ante, 20 % Rathaus / 80 % Lager', () => {
  const a1 = koboldLoot('lager', 1);
  assertEqual(`${a1.gold}/${a1.energy}`, '400/250', 'Lager A1');
  assertEqual(`${a1.townHall.gold}/${a1.townHall.energy}`, '80/50', 'Rathaus-Anteil');
  assertEqual(`${a1.storages.gold}/${a1.storages.energy}`, '320/200', 'Lager-Anteil');
  const f2 = koboldLoot('festung', 2);
  assertEqual(`${f2.gold}/${f2.energy}`, '1050/600', 'Festung A2 (×1.5)');
});

test('Alles zerstört → volle Beute im Kampfergebnis', () => {
  const loot = koboldLoot('festung', 3);
  const battle = createBattle({
    defenderVillage: buildKoboldVillage('festung', 'festung-1', 3), attackerArmy: { troops: {} },
    seed: 1, mode: 'kobold', koboldLoot: loot,
  });
  for (const b of battle.buildings) b.hp100 = 0;
  surrender(battle, 1);
  step(battle);
  assertEqual(battle.result?.loot.gold, loot.gold, 'Gold');
  assertEqual(battle.result?.loot.energy, loot.energy, 'Energie');
});

test('pickLayouts: deterministisch, gültige IDs, alle Layouts kommen vor', () => {
  assertEqual(JSON.stringify(pickLayouts(99, 3)), JSON.stringify(pickLayouts(99, 3)), 'gleicher Seed');
  const seen = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const p = pickLayouts(seed, 1);
    seen.add(p.lager);
    seen.add(p.festung);
    assert(KOBOLD_LAYOUTS.lager.some((l) => l.id === p.lager), 'Lager-ID');
    assert(KOBOLD_LAYOUTS.festung.some((l) => l.id === p.festung), 'Festungs-ID');
  }
  assertEqual(seen.size, 8, 'alle 8 Layouts gewählt');
});

summary();
