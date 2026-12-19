/**
 * Tests für die Bauphase (Prompt 16) ohne Browser: actionSink, Sandbox,
 * Platzieren mit Bestätigung, Mauer-Linie (Limit und Gold), Verschieben
 * mit Rückgängig, Mauer-Reihe, «Alle Mauern»-Vorschau, Bezahl-Möglichkeiten,
 * Shop-Sperren, Layout-Plätze und «Bereit» mit Bot.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { BORDER } from '../src/core/grid.js';
import { Camera } from '../src/render/camera.js';
import { worldToScreen } from '../src/render/iso.js';
import { LocalMatchHost } from '../src/ui/action-sink.js';
import { createSandboxHost, BOT_ID } from '../src/ui/build-launch.js';
import { BuildPlacer } from '../src/ui/build-placer.js';
import { upgradeDiff, infoLine, troopInfo } from '../src/ui/build-info.js';
import { wallRow } from '../src/ui/panels/info-bar.js';
import { allWallsPreview, payOptions } from '../src/ui/panels/upgrade-dialog.js';
import { shopState } from '../src/ui/panels/shop-panel.js';
import { captureLayout, positionsFor, readSlots } from '../src/ui/panels/layout-slots.js';
import { researchDiff } from '../src/ui/panels/research-panel.js';

console.log('src/ui Bauphase – Tests');

function camera() {
  const cam = new Camera();
  cam.setViewport(0, 0, 640, 360);
  cam.reset();
  return cam;
}

/** @param {LocalMatchHost} host */
function placer(host) {
  /** @type {string[]} */
  const toasts = [];
  const p = new BuildPlacer({ camera: camera(), village: () => host.side.village, sink: host, toast: (t) => toasts.push(t) });
  return { p, toasts };
}

/** Bildschirmpunkt eines Dorf-Felds. @param {BuildPlacer} p @param {number} x @param {number} y */
function at(p, x, y) {
  return worldToScreen(x + BORDER + 0.5, y + BORDER + 0.5, 0, p.host.camera);
}

/** @param {BuildPlacer} p @param {'down'|'move'|'up'} type @param {number} x @param {number} y */
function ev(p, type, x, y) {
  const s = at(p, x, y);
  return { type, id: 1, x: s.x, y: s.y, isPrimary: true, pointers: [] };
}

test('Sandbox: Bauphase A mit 5000 Gold, 5000 Energie, Rathaus 3', () => {
  const host = createSandboxHost();
  const v = host.side.village;
  assertEqual(host.match.phase, 'buildA');
  assertEqual(v.gold, CONFIG.buildUi.sandbox.gold);
  assertEqual(v.energy, CONFIG.buildUi.sandbox.energy);
  assertEqual(v.townHallLevel, 3);
  assertEqual(v.buildings.find((b) => b.type === 'rathaus')?.level, 3);
  assert(host.readyCheck().ok, 'Tutorial «kurz» erledigt, alles platziert');
});

test('actionSink: Fehler kommt als Text zurück, Dorf bleibt gleich', () => {
  const host = createSandboxHost();
  host.match.sides[0].village.gold = 10;
  const before = JSON.stringify(host.side.village);
  const r = host.apply({ type: 'placeNew', building: 'kanone', x: 0, y: 0 });
  assertEqual(r.ok, false);
  assertEqual(r.reason, 'Nicht genug Gold.');
  assertEqual(JSON.stringify(host.side.village), before);
  assert(host.apply({ type: 'placeNew', building: 'mauer', x: 0, y: 0 }).ok, 'sideId setzt der Sink');
});

test('Neues Gebäude: erst das Häkchen bezahlt, Kreuz kauft nichts', () => {
  const host = createSandboxHost();
  const { p } = placer(host);
  const gold = host.side.village.gold;
  p.startNew('bogenturm', null);
  assert(p.held && p.held.released, 'hängt in der Bildmitte, Häkchen sichtbar');
  assertEqual(host.side.village.gold, gold);
  p.cancel();
  assertEqual(host.side.village.gold, gold);
  p.startNew('bogenturm', null);
  p.handle(ev(p, 'down', p.held.x + 1, p.held.y + 1));
  p.handle(ev(p, 'move', 2, 3));
  p.handle(ev(p, 'up', 2, 3));
  assertEqual([p.held.x, p.held.y].join(), '1,2');
  p.confirm();
  assertEqual(host.side.village.gold, gold - CONFIG.buildings.bogenturm.cost);
  assert(host.side.village.buildings.some((b) => b.type === 'bogenturm' && b.x === 1 && b.y === 2), 'am gezogenen Platz');
});

test('Mauer-Werkzeug: Linie nur so lang wie Limit und Gold erlauben', () => {
  const host = createSandboxHost();
  const { p } = placer(host);
  p.startNew('mauer', null);
  p.confirm();
  assert(p.wallTool, 'Werkzeug bleibt aktiv');
  host.match.sides[0].village.gold = CONFIG.buildings.mauer.cost * 4;
  p.handle(ev(p, 'down', 0, 0));
  p.handle(ev(p, 'move', 12, 1));
  assertEqual(p.line.length, 4);
  assert(p.line.every((c) => c.y === 0), 'gerade Linie entlang der längeren Achse');
  p.handle(ev(p, 'up', 12, 1));
  assertEqual(host.side.village.gold, 0);
  assertEqual(host.side.village.buildings.filter((b) => b.type === 'mauer' && b.y === 0).length, 4);
});

test('Verschieben ist gratis und rückgängig machbar', () => {
  const host = createSandboxHost();
  const { p } = placer(host);
  const k = host.side.village.buildings.find((b) => b.type === 'kanone');
  const from = [k.x, k.y];
  const gold = host.side.village.gold;
  p.startMove([k.id], at(p, k.x, k.y));
  p.handle(ev(p, 'move', 2, 2));
  p.handle(ev(p, 'up', 2, 2));
  const moved = host.side.village.buildings.find((b) => b.id === k.id);
  assertEqual([moved.x, moved.y].join(), '2,2');
  assertEqual(host.side.village.gold, gold);
  p.undo();
  const back = host.side.village.buildings.find((b) => b.id === k.id);
  assertEqual([back.x, back.y].join(), from.join());
});

test('Ganze Reihe: verbundene Mauern in einer Linie, gemeinsam verschieben', () => {
  const host = createSandboxHost();
  const walls = host.side.village.buildings.filter((b) => b.type === 'mauer');
  const row = wallRow(host.side.village, walls[3].id);
  assertEqual(row.length, walls.length);
  assertEqual(row[0], walls[3].id);
  const { p } = placer(host);
  p.startMove(row, at(p, walls[3].x, walls[3].y));
  p.handle(ev(p, 'move', walls[3].x, walls[3].y + 3));
  p.handle(ev(p, 'up', walls[3].x, walls[3].y + 3));
  assert(host.side.village.buildings.filter((b) => b.type === 'mauer').every((b) => b.y === walls[0].y + 3), 'ganze Reihe verschoben');
});

test('«Alle Mauern»-Vorschau und Bezahl-Möglichkeiten', () => {
  const host = createSandboxHost();
  const n = host.side.village.buildings.filter((b) => b.type === 'mauer').length;
  const price = n * 4;
  assertEqual(allWallsPreview(host.side.village, 'gold').text, `${n} Mauern auf Stufe 2 für ${price} Gold`);
  const a = payOptions(100, 60, 70, true);
  assert(!a.byGold && !a.byEnergy && a.mixed, 'gemischt nur wenn keine Währung allein reicht');
  assertEqual([a.minGold, a.maxGold].join(), '30,60');
  const b = payOptions(100, 60, 70, false);
  assert(!b.mixed && !b.byEnergy, 'Rathaus: nur Gold');
  assert(payOptions(100, 120, 0, true).byGold, 'Gold reicht');
});

test('Shop: Sperren «ab Rathaus N» und Limit', () => {
  const host = createSandboxHost();
  const v = host.side.village;
  assertEqual(shopState(v, 'ballista').lockedUntil, 4);
  assertEqual(shopState(v, 'ballista').reason, 'Ab Rathaus 4.');
  assertEqual(shopState(v, 'kanone').allowed, 3);
  assertEqual(shopState(v, 'kaserne').reason, 'Limit erreicht.');
  assert(infoLine('bogenturm').includes('Boden und Luft, Reichweite 9'), infoLine('bogenturm'));
});

test('Texte: Upgrade-Unterschied, Forschung, Truppen-Info', () => {
  assertEqual(upgradeDiff('kanone', 1, 2)[0], 'HP 570 → 684');
  assertEqual(researchDiff('krieger', 1, 2)[0], 'HP 120 → 138');
  const info = troopInfo('heiler', 1);
  assert(info.some((l) => l.startsWith('Konter:')) && info.some((l) => l.startsWith('Ziel:')), 'Ziel und Konter');
});

test('Layout-Plätze: speichern und auf das Dorf übertragen', () => {
  const host = createSandboxHost();
  const saved = captureLayout(host.side.village, 'jetzt');
  const k = host.side.village.buildings.find((b) => b.type === 'kanone');
  assert(host.apply({ type: 'move', id: k.id, x: 0, y: 0 }).ok, 'verschoben');
  assert(host.apply({ type: 'arrange', positions: positionsFor(host.side.village, saved) }).ok, 'geladen');
  const back = host.side.village.buildings.find((b) => b.id === k.id);
  assertEqual([back.x, back.y].join(), [k.x, k.y].join());
  /** @type {Record<string, string>} */
  const data = {};
  const store = /** @type {any} */ ({ getItem: (/** @type {string} */ key) => data[key] ?? null });
  assertEqual(readSlots(store).length, CONFIG.buildUi.layoutSlots);
  data['koboldRaid.layouts.v1'] = 'kaputt';
  assertEqual(readSlots(store).filter(Boolean).length, 0);
});

test('«Bereit»: beide bereit → Raid auf die Festung', () => {
  const host = createSandboxHost();
  assert(host.setReady(true).ok, 'Spieler bereit');
  host.tick();
  assertEqual(host.match.phase, 'buildA');
  assert(host.readyFor(BOT_ID, true).ok, 'Bot bereit');
  host.tick();
  assertEqual(host.match.phase, 'raidFestung');
  assertEqual(host.apply({ type: 'placeNew', building: 'mauer', x: 0, y: 0 }).reason, 'Bauen geht nur in den Bauphasen.');
});

summary();
