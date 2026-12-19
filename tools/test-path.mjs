/**
 * Tests für src/core/grid.js und src/core/pathfinding.js.
 * Aufruf: npm test
 */
import { performance } from 'node:perf_hooks';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { BattleGrid, cellIndex, cellCoords, CELL_COUNT, FIELD_SIZE } from '../src/core/grid.js';
import { findPath, computePath, airTarget, pathCost } from '../src/core/pathfinding.js';
import { Rng } from '../src/core/rng.js';
import { checksum } from '../src/core/hash.js';
import { toFP } from '../src/core/fixed.js';
import { createStartVillage } from '../src/core/village.js';

console.log('src/core/grid.js + pathfinding.js – Tests');

const MELEE = toFP(0.6);
const ARCHER = toFP(3.5);
const TARGET_ID = 1;

/**
 * Kanone (3×3) bei Dorf (12,12) = Feld (14..16), optional mit Mauerring
 * Dorf 9..17 = Feld 11..19. Lücken als Dorf-Koordinaten [x, y].
 * @param {{ring?: boolean, gaps?: number[][]}} [opts]
 */
function ringScenario({ ring = false, gaps = [] } = {}) {
  const buildings = [{ id: TARGET_ID, type: 'kanone', x: 12, y: 12 }];
  let id = 100;
  if (ring) {
    for (let y = 9; y <= 17; y++) {
      for (let x = 9; x <= 17; x++) {
        const onRing = x === 9 || x === 17 || y === 9 || y === 17;
        const isGap = gaps.some(([gx, gy]) => gx === x && gy === y);
        if (onRing && !isGap) buildings.push({ id: id++, type: 'mauer', x, y });
      }
    }
  }
  return new BattleGrid(buildings);
}

/** Startfeld links vom Ring, Feld (8, 15). */
const START = cellIndex(8, 15);

test('Raster: Dorf-Koordinate + 2, Fallen belegen kein Feld', () => {
  const grid = new BattleGrid([
    { id: 1, type: 'kanone', x: 0, y: 0 },
    { id: 2, type: 'bombe', x: 10, y: 10 },
    { id: 3, type: 'mauer', x: 5, y: 5 },
  ]);
  assertEqual(grid.occupancy[cellIndex(2, 2)], 1, 'Kanone bei Feld (2,2)');
  assertEqual(grid.occupancy[cellIndex(4, 4)], 1, 'Kanone 3×3');
  assertEqual(grid.occupancy[cellIndex(5, 5)], 0, 'neben der Kanone frei');
  assertEqual(grid.occupancy[cellIndex(12, 12)], 0, 'Bombe ist begehbar');
  assertEqual(grid.occupancy[cellIndex(7, 7)], 3, 'Mauer belegt ihr Feld');
  grid.removeBuilding(3);
  assertEqual(grid.occupancy[cellIndex(7, 7)], 0, 'Mauer entfernt');
  assertEqual(grid.gridVersion, 1, 'gridVersion erhöht');
});

test('Absetz-Maske: 2 Felder Abstand, Rand frei, ändert sich nicht', () => {
  const grid = new BattleGrid(createStartVillage().buildings);
  const mask = grid.deployMask();
  assertEqual(mask.length, CELL_COUNT, 'Länge');
  assert(mask[cellIndex(0, 0)], 'Ecke muss frei sein');
  assert(!mask[cellIndex(13, 13)], 'im Rathaus');
  // Rathaus Dorf (11,11) = Feld 13..16; darüber liegt nichts anderes.
  assert(!mask[cellIndex(14, 12)], 'direkt über dem Rathaus (Abstand 1)');
  assert(mask[cellIndex(14, 11)], 'Abstand 2 zum Rathaus muss erlaubt sein');
  grid.removeBuilding(1);
  assertEqual(grid.deployMask(), mask, 'Maske neu berechnet');
});

test('Abstand zum Gebäuderand und nächstes Feld', () => {
  const grid = ringScenario();
  const b = grid.getBuilding(TARGET_ID);
  assertEqual(grid.distanceToBuilding(b, 13500, 15500), 500, 'Nachbarfeld-Mitte');
  assertEqual(grid.distanceToBuilding(b, 15000, 15000), 0, 'innen');
  const near = cellCoords(grid.nearestCellOfBuilding(b, 0, 0));
  assert(near.cx === 14 && near.cy === 14, 'nächstes Feld oben links');
});

test('Leeres Feld: gerader Weg', () => {
  const grid = ringScenario();
  const r = findPath(grid, cellIndex(2, 15), TARGET_ID, MELEE);
  assert(r.path, 'kein Weg');
  for (const c of r.path) assertEqual(cellCoords(c).cy, 15, 'Weg verlässt die Zeile');
  assertEqual(cellCoords(r.path[r.path.length - 1]).cx, 13, 'endet direkt vor der Kanone');
  assertEqual(r.path.length, 12, 'Länge');
  const archer = findPath(grid, cellIndex(2, 15), TARGET_ID, ARCHER);
  assertEqual(cellCoords(archer.path[archer.path.length - 1]).cx, 10, 'Bogenschütze stoppt in Reichweite');
});

test('Geschlossener Mauerring → immer dieselbe Mauer des Rings', () => {
  const grid = ringScenario({ ring: true });
  const r = findPath(grid, START, TARGET_ID, MELEE);
  assertEqual(r.path, null, 'Weg trotz Ring');
  const wall = grid.getBuilding(r.breakWall);
  assert(wall && wall.isWall, 'keine Mauer');
  assert(wall.x === 11 && wall.y === 15, `erwartet Mauer bei Feld (11,15), erhalten (${wall.x},${wall.y})`);
  const again = computePath(ringScenario({ ring: true }), START, TARGET_ID, MELEE);
  assertEqual(again.breakWall, r.breakWall, 'nicht deterministisch');
});

test('Ring mit Lücke nahe dem Start → Weg durch die Lücke', () => {
  const grid = ringScenario({ ring: true, gaps: [[9, 13]] }); // Feld (11,15)
  const r = findPath(grid, START, TARGET_ID, MELEE);
  assert(r.path, `kein Weg (breakWall ${r.breakWall})`);
  assert(r.path.includes(cellIndex(11, 15)), 'Weg führt nicht durch die Lücke');
  for (const c of r.path) assertEqual(grid.occupancy[c], 0, 'Weg durch belegtes Feld');
});

test('Ring mit Lücke auf der Gegenseite (Umweg > 3×) → breakWall', () => {
  const grid = ringScenario({ ring: true, gaps: [[17, 13]] }); // Feld (19,15)
  const r = findPath(grid, START, TARGET_ID, MELEE);
  assertEqual(r.path, null, 'Umweg wurde akzeptiert');
  assert(grid.getBuilding(r.breakWall)?.isWall, 'keine Mauer');
  // Von weit weg ist derselbe Umweg erlaubt (Luftlinie grösser).
  const far = findPath(grid, cellIndex(29, 15), TARGET_ID, MELEE);
  assert(far.path, 'Weg durch die Lücke von der Gegenseite fehlt');
});

test('Keine Ecken schneiden', () => {
  // Zwei Mauern diagonal: Durchgang zwischen ihnen ist verboten.
  const grid = new BattleGrid([
    { id: 1, type: 'kanone', x: 10, y: 10 },
    { id: 2, type: 'mauer', x: 3, y: 4 },
    { id: 3, type: 'mauer', x: 4, y: 3 },
  ]);
  const r = findPath(grid, cellIndex(5, 5), 1, MELEE);
  for (let i = 1; i < r.path.length; i++) {
    const a = cellCoords(r.path[i - 1]);
    const b = cellCoords(r.path[i]);
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    if (dx !== 0 && dy !== 0) {
      assert(grid.isFree(a.cx + dx, a.cy) && grid.isFree(a.cx, a.cy + dy), 'Ecke geschnitten');
    }
  }
  // Mauern auf Feld (5,6) und (6,5): der direkte Schritt (5,5) → (6,6)
  // ginge zwischen ihnen durch und ist verboten.
  assert(r.path[1] !== cellIndex(6, 6), 'Weg schneidet zwischen zwei Mauern durch');
});

test('Pfad-Cache teilt Ergebnisse, neue gridVersion rechnet neu', () => {
  const grid = ringScenario({ ring: true });
  const a = findPath(grid, START, TARGET_ID, MELEE);
  const b = findPath(grid, START, TARGET_ID, MELEE);
  assert(a === b, 'nicht geteilt');
  assert(Object.isFrozen(a), 'nicht eingefroren');
  grid.removeBuilding(a.breakWall);
  const c = findPath(grid, START, TARGET_ID, MELEE);
  assert(c.path, 'nach Mauerfall kein Weg');
});

test('Lufttruppen: gerade Linie zum nächsten Feld', () => {
  const grid = ringScenario({ ring: true });
  const t = airTarget(grid, 0, 15500, TARGET_ID);
  assert(t && t.x === 14500 && t.y === 15500, `Ziel ${JSON.stringify(t)}`);
});

/**
 * 1000 zufällige Aufrufe auf zufälligen Dörfern; Ergebnis als Prüfsumme.
 * @param {number} seed
 * @returns {number}
 */
function randomRun(seed) {
  const rng = new Rng(seed);
  const results = [];
  let grid = null;
  for (let i = 0; i < 1000; i++) {
    if (i % 100 === 0) {
      const buildings = [{ id: 1, type: 'rathaus', x: rng.int(4, 18), y: rng.int(4, 18) }];
      for (let w = 0; w < 120; w++) buildings.push({ id: 10 + w, type: 'mauer', x: rng.int(0, 25), y: rng.int(0, 25) });
      // Überlappungen der Mauern mit dem Rathaus entfernen
      const hall = buildings[0];
      grid = new BattleGrid(buildings.filter((b, k) => k === 0
        || b.x < hall.x || b.x > hall.x + 3 || b.y < hall.y || b.y > hall.y + 3));
    }
    if (i % 7 === 0) grid.removeBuilding(10 + rng.int(0, 119));
    let start = rng.int(0, CELL_COUNT - 1);
    while (grid.occupancy[start] !== 0) start = (start + 1) % CELL_COUNT;
    const r = findPath(grid, start, 1, rng.pick([MELEE, ARCHER, toFP(8)]));
    results.push([r.path ? [...r.path] : null, r.breakWall]);
  }
  return checksum(results);
}

test('1000 zufällige Aufrufe: zweimal exakt dasselbe', () => {
  const a = randomRun(777);
  const b = randomRun(777);
  assertEqual(a, b, 'Prüfsummen');
  assert(randomRun(778) !== a, 'anderer Seed ergibt dasselbe');
});

test('Laufzeit: 200 Pfade unter 50 ms', () => {
  const grid = ringScenario({ ring: true, gaps: [[17, 13]] });
  const starts = [];
  for (let i = 0; i < 200; i++) {
    const side = i % 4;
    const k = Math.floor(i / 4) % FIELD_SIZE;
    starts.push([cellIndex(k, 0), cellIndex(29, k), cellIndex(k, 29), cellIndex(0, k)][side]);
  }
  for (const s of starts) computePath(grid, s, TARGET_ID, MELEE); // aufwärmen (JIT)
  const t0 = performance.now();
  let found = 0;
  for (const s of starts) if (computePath(grid, s, TARGET_ID, MELEE).path) found += 1;
  const ms = performance.now() - t0;
  console.log(`      200 Pfade ohne Cache: ${ms.toFixed(1)} ms (${found} Wege, Rest Mauer-Regel)`);
  assert(ms < 50, `zu langsam: ${ms.toFixed(1)} ms`);
  assert(pathCost([cellIndex(0, 0), cellIndex(1, 1), cellIndex(2, 1)]) === 24, 'pathCost');
});

summary();
