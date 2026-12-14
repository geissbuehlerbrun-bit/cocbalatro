/**
 * Tests für die Bot-KI (src/core/ai/): Bau-KI, Layout-KI, Angriffs-KI und
 * ein komplettes Bot-Match. Aufruf: npm test
 */
import { readFileSync, readdirSync } from 'node:fs';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { Rng } from '../src/core/rng.js';
import { addResources, allPlaced, arrange, createStartVillage } from '../src/core/village.js';
import { createStartArmy, slotsMax, slotsUsed } from '../src/core/army.js';
import { applyBuildAction } from '../src/core/match.js';
import { createBattle, canDeployAt } from '../src/core/battle.js';
import { buildKoboldVillage } from '../src/core/kobold.js';
import { planBuild } from '../src/core/ai/builder.js';
import { LAYOUT_VARIANTS, planLayout } from '../src/core/ai/layout.js';
import { planAttack, visibleVillage } from '../src/core/ai/attacker.js';
import { STRATEGY_NAMES } from '../src/core/ai/strategies.js';
import { runMatch } from './lib/bot-match.mjs';

console.log('src/core/ai – Tests');

/**
 * Spielt n Bauphasen mit festem Einkommen.
 * @param {string} strategy
 * @param {number} rounds
 * @param {number} seed
 */
function grow(strategy, rounds, seed) {
  const side = { village: createStartVillage(), army: createStartArmy() };
  const rng = new Rng(seed);
  /** @type {any[]} */
  const all = [];
  for (let i = 0; i < rounds; i++) {
    side.village = addResources(side.village, 800, 500).village;
    const actions = planBuild(side.village, side.army, strategy, rng);
    for (const a of actions) {
      const r = applyBuildAction(side, a);
      assert(r.ok, `${strategy}: Aktion ${a.type} abgelehnt: ${r.ok ? '' : r.reason}`);
    }
    all.push(actions);
  }
  return { side, all };
}

test('Bau-KI: alle Strategien liefern nur gültige Aktionen und sind deterministisch', () => {
  for (const s of STRATEGY_NAMES) {
    const a = grow(s, 6, 3);
    const b = grow(s, 6, 3);
    assertEqual(JSON.stringify(a.all), JSON.stringify(b.all), `${s} gleich bei gleichem Seed`);
    assert(slotsUsed(a.side.army) <= slotsMax(a.side.village), `${s}: Armee passt ins Lager`);
    assert(a.side.village.gold >= 0 && a.side.village.energy >= 0, `${s}: keine Schulden`);
  }
});

test('Bau-KI: Rathaus wird ausgebaut, Kaserne-Ziel der Strategie gilt', () => {
  const masse = grow('masse', 8, 1).side.village;
  const luft = grow('luft', 8, 1).side.village;
  assert(masse.townHallLevel >= 2, 'masse baut das Rathaus aus');
  assertEqual(masse.buildings.find((b) => b.type === 'kaserne')?.level, 2, 'masse: Kaserne bleibt auf 2');
  assert((luft.buildings.find((b) => b.type === 'kaserne')?.level ?? 0) >= 4, 'luft: Kaserne mindestens 4');
});

test('Bau-KI: turtle investiert mehr in Verteidigung als masse', () => {
  const count = (/** @type {any} */ v) => v.buildings.filter((b) => CONFIG.buildings[b.type].category === 'defense').length;
  const t = grow('turtle', 5, 2).side.village;
  const m = grow('masse', 5, 2).side.village;
  assert(count(t) > count(m), `turtle ${count(t)} > masse ${count(m)} Verteidigungen`);
});

test('Layout-KI: jede Variante ergibt ein gültiges Layout, Rathaus in der Mitte', () => {
  for (const s of ['turtle', 'ausgeglichen', 'masse']) {
    const village = grow(s, 7, 4).side.village;
    for (const variant of LAYOUT_VARIANTS) {
      const positions = planLayout(village, variant, new Rng(9));
      const r = arrange(village, positions);
      assert(r.ok, `${s}/${variant}: ${r.ok ? '' : r.reason}`);
      if (!r.ok) continue;
      assert(allPlaced(r.village), `${s}/${variant}: alles platziert`);
      const hall = r.village.buildings.find((b) => b.type === 'rathaus');
      assertEqual(hall?.x, 11, `${s}/${variant}: Rathaus x`);
      const again = planLayout(village, variant, new Rng(9));
      assertEqual(JSON.stringify(again), JSON.stringify(positions), `${s}/${variant}: deterministisch`);
    }
  }
});

test('Angriffs-KI: nur erlaubte Felder, sortierte Ticks, ganze Armee, keine Fallen sichtbar', () => {
  const village = buildKoboldVillage('festung', 'festung-1', 3);
  const army = { troops: { krieger: 6, bogenschuetze: 6, schildtraeger: 2, sprengmeister: 2, magier: 1, bombenballon: 1 } };
  const battle = createBattle({ defenderVillage: village, attackerArmy: army, seed: 1, mode: 'kobold' });
  const plan = planAttack(village, army, { rng: new Rng(5), kobold: true, canDeploy: (x, y) => canDeployAt(battle, x, y) });
  const total = Object.values(army.troops).reduce((a, b) => a + b, 0);
  assertEqual(plan.length, total, 'jede Einheit wird abgesetzt');
  for (let i = 0; i < plan.length; i++) {
    assert(canDeployAt(battle, plan[i].cellX, plan[i].cellY), `Feld ${plan[i].cellX},${plan[i].cellY} erlaubt`);
    if (i > 0) assert(plan[i].tick >= plan[i - 1].tick, 'Ticks aufsteigend');
  }
  const firstTank = plan.find((c) => c.type === 'schildtraeger');
  const firstRanged = plan.find((c) => c.type === 'bogenschuetze');
  assert(firstTank && firstRanged && firstTank.tick < firstRanged.tick, 'Tanks vor Fernkämpfern');
  const spreng = plan.find((c) => c.type === 'sprengmeister');
  assert(spreng && firstTank && spreng.tick >= firstTank.tick + 20, 'Sprengmeister 2 s nach den Tanks');
  assert(visibleVillage(village).every((b) => CONFIG.buildings[b.type].category !== 'trap'
    && !CONFIG.buildings[b.type].hidden), 'keine Fallen/Blitztürme sichtbar');
});

test('Angriffs-KI: tiefe Schwierigkeit streut, hohe ist reproduzierbar', () => {
  const village = buildKoboldVillage('lager', 'lager-2', 1);
  const army = createStartArmy();
  const a = planAttack(village, army, { rng: new Rng(1), difficulty: 100 });
  const b = planAttack(village, army, { rng: new Rng(2), difficulty: 100 });
  assertEqual(JSON.stringify(a), JSON.stringify(b), 'Schwierigkeit 100 ohne Zufall');
  const sides = new Set();
  for (let s = 0; s < 12; s++) {
    const p = planAttack(village, army, { rng: new Rng(s), difficulty: 0 });
    sides.add(`${p[0].cellX},${p[0].cellY}`);
  }
  assert(sides.size > 1, 'Schwierigkeit 0 wählt verschiedene Punkte');
});

test('Bot-Match: läuft durch, hat Sieger, ist deterministisch', () => {
  const a = runMatch({ seed: 7, strategies: ['ausgeglichen', 'masse'], lives: 2 });
  const b = runMatch({ seed: 7, strategies: ['ausgeglichen', 'masse'], lives: 2 });
  assert(a.winner !== null, 'Match beendet');
  assertEqual(JSON.stringify(a), JSON.stringify(b), 'gleicher Seed, gleiches Match');
  assert(a.pvp.length >= 2, 'mindestens ein PvP');
  assertEqual(a.koboldA1.length, 2, 'beide Seiten im Kobold-Lager Ante 1');
});

test('src/core/ai: kein Math.random, kein Date, kein DOM', () => {
  const dir = new URL('../src/core/ai/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const bad of ['Math.random', 'Date', 'document', 'window']) {
      assert(!code.includes(bad), `${file} enthält ${bad}`);
    }
  }
});

summary();
