/**
 * Tests für die Gebäude-Grafik (Prompt 13), ohne Browser: Mauer-Autotiling
 * (16 Formen, Übergang zur tieferen Stufe), Schadensstufen, Richtungen der
 * drehbaren Aufbauten, Auswahl der sichtbaren Gebäude im Kampf und im Dorf.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { createBattle, queueDeploy, step } from '../src/core/battle.js';
import { createStartVillage } from '../src/core/village.js';
import { ART, artBox, goldLevel } from '../src/render/buildings/index.js';
import { WALL_BIT, armLevels, wallMask } from '../src/render/buildings/walls.js';
import { dirOf, dirVec } from '../src/render/buildings/common.js';
import { MS_PER_TICK, battleItems, dirToward, scanRecent, villageItems, wallArms, wallDamage } from '../src/render/scene-items.js';
import { WALL_RUBBLE_MS } from '../src/render/building-renderer.js';

console.log('src/render/buildings – Tests');

test('Jedes Gebäude (ausser Mauer) hat eine Pixel-Art mit passender Sprite-Grösse', () => {
  for (const [type, def] of Object.entries(CONFIG.buildings)) {
    if (type === 'mauer') continue;
    assert(ART[type] !== undefined, `Grafik für ${type}`);
    const box = artBox(type);
    assertEqual(box.w, def.size * 32 + 24, `Breite ${type}`);
    assert(box.gy >= ART[type].height(def.maxLevel), `Sprite hoch genug: ${type}`);
  }
});

test('Goldglanz nur auf der höchsten Stufe, nicht bei Kobolden, Fallen und Mauern', () => {
  assertEqual(goldLevel('kanone'), 5, 'Kanone');
  assertEqual(goldLevel('kaserne'), 6, 'Kaserne (6 Stufen)');
  assertEqual(goldLevel('kobold_rathaus'), 0, 'Kobold');
  assertEqual(goldLevel('bombe'), 0, 'Falle');
  assertEqual(goldLevel('mauer'), 0, 'Mauer (eigene Runen)');
});

test('Mauer-Bitmaske: 16 verschiedene Formen aus den 4 Nachbarn', () => {
  const masks = new Set();
  for (let m = 0; m < 16; m++) {
    const has = (/** @type {number} */ dx, /** @type {number} */ dy) => Boolean(
      (dy === -1 && m & WALL_BIT.n) || (dx === 1 && m & WALL_BIT.e) || (dy === 1 && m & WALL_BIT.s) || (dx === -1 && m & WALL_BIT.w));
    masks.add(wallMask(has));
  }
  assertEqual(masks.size, 16, '16 Formen');
  assertEqual(wallMask((dx, dy) => dx === 1 && dy === 0), WALL_BIT.e, 'nur Osten');
});

test('Übergang zwischen Stufen: Arm immer in der tieferen Stufe, beidseitig gleich', () => {
  const walls = new Map([['5,5', 5], ['6,5', 2], ['5,6', 4], ['5,4', 5]]);
  const at = (/** @type {number} */ x, /** @type {number} */ y) => walls.get(`${x},${y}`) ?? 0;
  const a = wallArms(at, 5, 5, 5);
  assertEqual(JSON.stringify(a), JSON.stringify({ n: 5, e: 2, s: 4, w: 0 }), 'Arme der Stufe-5-Mauer');
  const b = wallArms(at, 6, 5, 2);
  assertEqual(b.w, a.e, 'beide Hälften der Verbindung gleich (Stufe 2)');
  assertEqual(wallArms(at, 5, 6, 4).n, a.s, 'Verbindung nach Süden gleich (Stufe 4)');
  assertEqual(JSON.stringify(armLevels(3, { n: 0, e: 0, s: 0, w: 0 })), JSON.stringify({ n: 0, e: 0, s: 0, w: 0 }), 'einzeln');
});

test('Mauer-Schaden: Risse unter 50 %, fehlende Steine unter 25 %', () => {
  assertEqual(wallDamage(100, 100), 0, 'heil');
  assertEqual(wallDamage(50, 100), 0, 'genau 50 %');
  assertEqual(wallDamage(49, 100), 1, 'Risse');
  assertEqual(wallDamage(25, 100), 1, 'genau 25 %');
  assertEqual(wallDamage(24, 100), 2, 'fehlende Steine');
});

test('8 Richtungen: dirOf ist die Umkehrung von dirVec; Ziel rechts unten im Bild → 1', () => {
  for (let d = 0; d < 8; d++) {
    const [x, y] = dirVec(d);
    assertEqual(dirOf(x * 10, y * 10), d, `Richtung ${d}`);
  }
  // Feld +x liegt im Bild rechts unten
  assertEqual(dirToward({ x: 10, y: 10, size: 2 }, { x: 16, y: 11 }), 1, 'Feld +x');
  assertEqual(dirToward({ x: 10, y: 10, size: 2 }, { x: 11, y: 16 }), 3, 'Feld +y = links unten');
  assertEqual(dirToward({ x: 10, y: 10, size: 2 }, { x: 5, y: 5 }), 6, 'Feld −x−y = oben');
});

/** Testdorf mit Blitzturm, Falle, Mauer und Lager. */
function village() {
  const v = createStartVillage();
  let id = 500;
  const extra = [
    { type: 'blitzturm', x: 4, y: 4 }, { type: 'bombe', x: 10, y: 4 }, { type: 'goldlager', x: 18, y: 18 },
    { type: 'kanone', x: 18, y: 4 },
    ...[0, 1, 2].map((i) => ({ type: 'mauer', x: 12 + i, y: 20 })),
  ];
  return { buildings: [...v.buildings, ...extra.map((b) => ({ id: id++, level: 2, ...b }))] };
}

test('Kampf: versteckter Blitzturm und Fallen unsichtbar, Mauern mit Nachbarn, Füllstand folgt HP', () => {
  const battle = createBattle({ defenderVillage: village(), attackerArmy: { troops: { krieger: 5 } },
    attackerResearch: {}, seed: 3, mode: 'pvp' });
  const items = battleItems(battle, battle.tick, scanRecent(battle, 30), new Map(), new Map(), 0);
  const types = items.map((i) => i.type);
  assert(!types.includes('blitzturm'), 'Blitzturm versteckt');
  assert(!types.includes('bombe'), 'Falle versteckt');
  const B = CONFIG.battle.border;
  const walls = items.filter((i) => i.type === 'mauer' && i.y === 20 + B);
  assertEqual(walls.length, 3, '3 Mauern in der Testreihe');
  const mid = walls.find((w) => w.x === 13 + B);
  assertEqual(`${mid.arms?.e}${mid.arms?.w}`, '22', 'mittlere Mauer hat Arme nach O und W');
  const lager = items.find((i) => i.type === 'goldlager');
  assertEqual(lager?.fill, 4, 'volles Lager');
  assertEqual(lager?.team, 'rot', 'Verteidiger im Test rot');
  const b = battle.buildings.find((x) => x.type === 'goldlager');
  b.hp100 = Math.floor(b.maxHp100 * 0.3);
  const again = battleItems(battle, battle.tick, scanRecent(battle, 30), new Map(), new Map(), 0);
  assertEqual(again.find((i) => i.type === 'goldlager')?.fill, 1, 'Füllstand sinkt mit HP');
});

test('Zerstörte Mauer: Trümmer genau 2 s, danach weg; zerstörtes Gebäude wird Ruine', () => {
  const battle = createBattle({ defenderVillage: village(), attackerArmy: { troops: { krieger: 1 } },
    attackerResearch: {}, seed: 3, mode: 'pvp' });
  const wall = battle.buildings.find((x) => x.type === 'mauer');
  const kanone = battle.buildings.find((x) => x.type === 'kanone');
  wall.alive = false;
  kanone.alive = false;
  battle.events.push({ t: 'destroyed', id: wall.id, tick: battle.tick });
  const at = (/** @type {number} */ ms) => battleItems(battle, battle.tick + ms / MS_PER_TICK,
    scanRecent(battle, 30), new Map(), new Map(), 0);
  assertEqual(at(500).find((i) => i.id === wall.id)?.rubbleMs, 500, 'Trümmer nach 0.5 s');
  assertEqual(at(WALL_RUBBLE_MS + 100).find((i) => i.id === wall.id), undefined, 'nach 2 s weg');
  assertEqual(at(0).find((i) => i.id === kanone.id)?.ruin, true, 'Ruine');
});

test('Drehbarer Aufbau zeigt auf das Ziel und behält die Richtung ohne Ziel', () => {
  const battle = createBattle({ defenderVillage: village(), attackerArmy: { troops: { krieger: 5 } },
    attackerResearch: {}, seed: 3, mode: 'pvp' });
  queueDeploy(battle, { playerId: 1, type: 'krieger', cellX: 27, cellY: 6, tick: battle.tick });
  /** @type {Map<number, number>} */
  const dirs = new Map();
  let aimed = false;
  for (let i = 0; i < 300 && !aimed; i++) {
    step(battle);
    const k = battle.buildings.find((x) => x.type === 'kanone');
    if (k.targetId !== null) {
      const t = battle.troops.find((x) => x.id === k.targetId);
      const pos = new Map([[t.id, { x: t.x / 1000, y: t.y / 1000 }]]);
      const items = battleItems(battle, battle.tick, scanRecent(battle, 30), pos, dirs, 0);
      assertEqual(items.find((x) => x.id === k.id)?.dir, dirToward(k, pos.get(t.id)), 'Richtung zum Ziel');
      aimed = true;
    }
  }
  assert(aimed, 'Kanone hat ein Ziel bekommen');
  const k = battle.buildings.find((x) => x.type === 'kanone');
  const before = dirs.get(k.id);
  k.targetId = null;
  const items = battleItems(battle, battle.tick, scanRecent(battle, 30), new Map(), dirs, 0);
  assertEqual(items.find((x) => x.id === k.id)?.dir, before, 'letzte Richtung bleibt');
});

test('Dorf (Besitzer): Fallen und Blitzturm halbtransparent, Banner blau', () => {
  const items = villageItems(village());
  assert((items.find((i) => i.type === 'bombe')?.alpha ?? 1) < 1, 'Falle als dezente Markierung');
  assert((items.find((i) => i.type === 'blitzturm')?.alpha ?? 1) < 1, 'Blitzturm halbtransparent');
  assertEqual(items.find((i) => i.type === 'kanone')?.alpha, undefined, 'Kanone normal');
  assertEqual(items.find((i) => i.type === 'kanone')?.team, 'blau', 'eigenes Dorf blau');
});

summary();
