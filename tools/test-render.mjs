/**
 * Tests für die Rechenteile der Iso-Ansicht (src/render/iso.js, camera.js,
 * sprites.js): Projektion hin und zurück, Zeichenreihenfolge, Kamera.
 * Aufruf: npm test (kein Browser nötig)
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { FIELD_SIZE, BORDER } from '../src/core/grid.js';
import { depthKey, fieldToIso, isoToField, screenToWorld, sortByDepth, worldToScreen } from '../src/render/iso.js';
import { Camera } from '../src/render/camera.js';
import { zoomStage } from '../src/render/sprites.js';
import { StaticLayer } from '../src/render/static-layer.js';

console.log('src/render – Tests');

const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-9;

test('Projektion 2:1: Kachel 32 × 16, Feld (1,0) bei (16, 8)', () => {
  assertEqual(JSON.stringify(fieldToIso(1, 0)), JSON.stringify({ x: 16, y: 8 }), 'Feld (1,0)');
  assertEqual(JSON.stringify(fieldToIso(0, 1)), JSON.stringify({ x: -16, y: 8 }), 'Feld (0,1)');
  assertEqual(fieldToIso(2, 2, 10).y, 32 - 10, 'Höhe hebt an');
  const f = isoToField(fieldToIso(7.25, 3.5).x, fieldToIso(7.25, 3.5).y);
  assert(near(f.x, 7.25) && near(f.y, 3.5), 'Welt → Feld zurück');
});

test('worldToScreen ↔ screenToWorld mit Kamera (Zoom, Verschiebung, Ausschnitt)', () => {
  const cam = new Camera();
  cam.setViewport(0, 26, 600, 280);
  for (const [zoom, x, y] of [[0.6, 0, 240], [1.7, -120, 300], [2.5, 55, 180]]) {
    cam.zoom = zoom;
    cam.x = x;
    cam.y = y;
    for (const [fx, fy] of [[0.5, 0.5], [15.5, 3.5], [29.9, 29.9], [12.3, 20.7]]) {
      const s = worldToScreen(fx, fy, 0, cam);
      const w = screenToWorld(s.x, s.y, cam);
      assert(Math.abs(w.x - fx) < 1e-6 && Math.abs(w.y - fy) < 1e-6, `Feld ${fx}/${fy} bei Zoom ${zoom}`);
    }
  }
});

test('Tipp in die Mitte einer Kachel trifft genau dieses Feld', () => {
  const cam = new Camera();
  cam.setViewport(0, 0, 700, 300);
  cam.reset();
  for (let cy = 0; cy < FIELD_SIZE; cy += 7) {
    for (let cx = 0; cx < FIELD_SIZE; cx += 5) {
      const s = worldToScreen(cx + 0.5, cy + 0.5, 0, cam);
      const w = screenToWorld(s.x, s.y, cam);
      assertEqual(`${Math.floor(w.x)}/${Math.floor(w.y)}`, `${cx}/${cy}`, 'Feld');
    }
  }
});

test('Zeichenreihenfolge: vorderes Gebäudefeld zählt, Truppe davor wird danach gezeichnet', () => {
  const kanone = { depth: depthKey(10, 10, 3), layer: 1, name: 'kanone' }; // vorderes Feld 12/12
  const hinten = { depth: depthKey(11.5, 9.5), layer: 2, name: 'hinten' };
  const vorne = { depth: depthKey(13.5, 13.5), layer: 2, name: 'vorne' };
  const mauer = { depth: depthKey(9, 9, 1), layer: 1, name: 'mauer' };
  const order = sortByDepth([vorne, kanone, hinten, mauer]).map((d) => d.name);
  assertEqual(order.join(','), 'mauer,hinten,kanone,vorne', 'Reihenfolge');
});

test('Kamera: Zoom bleibt in 0.6–2.5, Punkt unter dem Finger bleibt stehen', () => {
  const cam = new Camera();
  cam.setViewport(0, 0, 600, 300);
  cam.reset();
  assert(cam.zoom >= CONFIG.view.camera.zoomMin && cam.zoom <= CONFIG.view.camera.zoomMax, 'Startzoom');
  const before = screenToWorld(200, 120, cam);
  cam.zoomAt(1.8, 200, 120);
  const after = screenToWorld(200, 120, cam);
  assert(Math.abs(before.x - after.x) < 1e-6 && Math.abs(before.y - after.y) < 1e-6, 'Anker fest');
  cam.zoomAt(99, 300, 150);
  assertEqual(cam.zoom, CONFIG.view.camera.zoomMax, 'max');
  cam.zoomAt(0.01, 300, 150);
  assertEqual(cam.zoom, CONFIG.view.camera.zoomMin, 'min');
});

test('Kamera: Dorf kann nicht aus dem Bild geschoben werden', () => {
  const cam = new Camera();
  cam.setViewport(0, 0, 600, 300);
  cam.reset();
  cam.zoom = 2.5;
  cam.x += 50000;
  cam.y -= 30000;
  cam.clamp();
  const mid = screenToWorld(300, 150, cam);
  assert(mid.x >= BORDER - 1e-9 && mid.x <= FIELD_SIZE - BORDER + 1e-9, `Mitte x ${mid.x}`);
  assert(mid.y >= BORDER - 1e-9 && mid.y <= FIELD_SIZE - BORDER + 1e-9, `Mitte y ${mid.y}`);
});

test('Kamera: Ziehen mit einem Finger verschiebt, Tipp ohne Bewegung meldet onTap', () => {
  const cam = new Camera();
  cam.setViewport(0, 0, 600, 300);
  cam.reset();
  cam.zoom = 1;
  /** @type {number[][]} */
  const taps = [];
  cam.onTap = (x, y) => taps.push([x, y]);
  const ev = (/** @type {any} */ type, /** @type {number} */ x, /** @type {number} */ y) =>
    cam.handle({ type, id: 1, x, y, isPrimary: true, pointers: [] });
  const x0 = cam.x;
  ev('down', 300, 150);
  ev('move', 340, 150);
  ev('up', 340, 150);
  assert(near(cam.x, x0 - 40), 'um 40 Einheiten verschoben');
  assertEqual(taps.length, 0, 'Ziehen ist kein Tipp');
  ev('down', 100, 100);
  ev('up', 101, 100);
  assertEqual(taps.length, 1, 'Tipp gemeldet');
  assert(!cam.handle({ type: 'down', id: 2, x: 900, y: 100, isPrimary: true, pointers: [] }), 'ausserhalb ignoriert');
});

test('Sprite-Stufen: nur 1, 1.5 und 2', () => {
  const stages = new Set([0.6, 0.9, 1.2, 1.4, 1.7, 2, 2.5].map(zoomStage));
  assertEqual([...stages].sort().join(','), '1,1.5,2', 'Stufen');
});

test('Statische Ebene: zerstörtes Gebäude wird als Ruine gemalt, nicht wieder heil', () => {
  /** @type {any} Zeichenfläche, die alles schluckt */
  const ctx = new Proxy({}, { get: (_o, k) => (k === 'canvas' ? {} : () => {}), set: () => true });
  const groundCanvas = {};
  const ground = { ensure() {}, canvas: groundCanvas, stage: 1, w: 2000, h: 1200, ox: 1000, oy: 100, hatchPattern: () => null };
  /** @type {any[]} */
  const drawn = [];
  const artist = { glow: false, draw: (/** @type {any} */ _c, /** @type {any} */ it) => drawn.push(it) };
  const layer = new StaticLayer(/** @type {any} */ (ground), /** @type {any} */ (artist));
  layer.canvas = /** @type {any} */ ({ width: 2000, height: 1200 });
  layer.ctx = ctx;
  layer.groundCanvas = /** @type {any} */ (groundCanvas);
  const kanone = { id: 7, type: 'kanone', level: 1, x: 10, y: 10, size: 3, team: 'rot', fill: 0 };
  layer.update(1, [kanone], null, 0);
  drawn.length = 0;
  layer.update(1, [{ id: 7, type: 'kanone', level: 1, x: 10, y: 10, size: 3, ruin: true }], null, 0);
  assert(drawn.length > 0, 'neu gemalt');
  assert(drawn.every((it) => it.ruin), 'nur die Ruine gemalt, kein heiles Gebäude');
  // ganzer Neuaufbau (z. B. neuer Zoom) malt ebenfalls die Ruine
  assert(layer.sorted.every((e) => e.item.ruin), 'sortierte Liste zeigt die Ruine');
});

test('Kamera: Geister-Finger (verlorenes «up») blockiert nicht mehr', () => {
  const cam = new Camera();
  cam.setViewport(0, 0, 600, 300);
  const ev = (/** @type {string} */ type, /** @type {number} */ id, /** @type {number[]} */ ids) =>
    /** @type {any} */ ({ type, id, x: 100 + id, y: 100, isPrimary: id === 1, pointers: ids.map((i) => ({ id: i, x: 100, y: 100 })) });
  cam.handle(ev('down', 1, [1]));
  assertEqual(cam.fingers.size, 1, 'ein Finger');
  // «up» von Finger 1 geht verloren; neuer Finger 2 ist laut System der einzige
  cam.handle(ev('down', 2, [2]));
  assertEqual(cam.fingers.size, 1, 'Geist entfernt, kein Pinch');
  cam.handle(ev('up', 2, [2]));
  assertEqual(cam.fingers.size, 0, 'frei');
  cam.handle(ev('down', 3, [3]));
  cam.resetInput();
  assertEqual(cam.fingers.size, 0, 'resetInput leert');
});

summary();
