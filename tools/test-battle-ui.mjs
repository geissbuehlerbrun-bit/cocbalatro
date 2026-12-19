/**
 * Tests für die Kampf-Szene (Prompt 15) ohne Browser: Eingabe-Schnittstelle
 * (inputSink), Absetzen per Finger (Tipp, Halten, Ziehen, rote Zone, zwei
 * Finger), Mindestgrösse der Tippflächen und PvP-Gegner für den Test.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { canDeployAt, createBattle, replayBattle, step } from '../src/core/battle.js';
import { createStartArmy } from '../src/core/army.js';
import { buildKoboldVillage, koboldLoot } from '../src/core/kobold.js';
import { KOBOLD_LAYOUTS } from '../data/kobold-layouts.js';
import { Camera } from '../src/render/camera.js';
import { worldToScreen } from '../src/render/iso.js';
import { LocalInputSink } from '../src/ui/input-sink.js';
import { DeployController } from '../src/ui/battle-deploy.js';
import { BattleHud } from '../src/ui/battle-hud.js';
import { minTouch } from '../src/ui/pixel-ui.js';
import { botOpponentBattle } from '../src/ui/battle-launch.js';
import { UI_EVENTS } from '../src/ui/ui-events.js';

console.log('src/ui Kampf-Szene – Tests');

/** Startarmee gegen Kobold-Lager Ante 1. */
function campBattle() {
  const layout = KOBOLD_LAYOUTS.lager[0];
  return createBattle({
    defenderVillage: buildKoboldVillage('lager', layout.id, 1), attackerArmy: createStartArmy(),
    attackerResearch: {}, seed: 7, mode: 'kobold', koboldLoot: koboldLoot('lager', 1),
    durationSeconds: CONFIG.timers.koboldCamp,
  });
}

/** Kamera wie in der Szene: ganzer Bildschirm, ganzes Feld sichtbar. */
function camera() {
  const cam = new Camera();
  cam.setViewport(0, 0, 640, 360);
  cam.reset();
  return cam;
}

/** @param {any} battle @param {Camera} cam @param {string} type */
function controller(battle, cam, type = 'krieger') {
  const sink = new LocalInputSink(battle, 1);
  /** @type {any[]} */
  const sent = [];
  const d = new DeployController({
    camera: cam,
    selectedType: () => type,
    canDeploy: (cx, cy) => canDeployAt(battle, cx, cy),
    send: (cmd) => { sent.push(cmd); return sink.deploy(cmd).ok; },
  });
  return { d, sent };
}

/** Bildschirmpunkt der Feldmitte. @param {Camera} cam @param {number} cx @param {number} cy */
function at(cam, cx, cy) {
  const p = worldToScreen(cx + 0.5, cy + 0.5, 0, cam);
  return { x: p.x, y: p.y };
}

/** @param {'down'|'move'|'up'} type @param {{x: number, y: number}} p @param {number} [id] */
function ev(type, p, id = 1) {
  return { type, id, x: p.x, y: p.y, isPrimary: id === 1, pointers: [] };
}

test('LocalInputSink: Absetzen wird bei tick + 5 ausgeführt, Aufgeben beendet', () => {
  const b = campBattle();
  for (let i = 0; i < 3; i++) step(b);
  const sink = new LocalInputSink(b, 1);
  const r = sink.deploy({ type: 'krieger', cellX: 1, cellY: 15 });
  assert(r.ok, `abgelehnt: ${r.reason}`);
  assertEqual(b.pending[0].execTick, 3 + CONFIG.net.lockstepDelayTicks, 'Ausführungs-Tick');
  for (let i = 0; i < 5; i++) step(b);
  assertEqual(b.troops.length, 0, 'noch im Portal');
  step(b); // Tick 8 = 3 + 5 wird ausgeführt
  assertEqual(b.troops.length, 1, 'Truppe erscheint bei tick + 5');
  assert(!sink.deploy({ type: 'krieger', cellX: 14, cellY: 14 }).ok, 'rote Zone abgelehnt');
  sink.surrender();
  step(b);
  assert(b.ended && b.result.endReason === 'surrender', 'Aufgeben');
});

test('Tipp = 1 Truppe; Tipp in die rote Zone: nichts, Aufblinken, Vibration', () => {
  const b = campBattle();
  const cam = camera();
  const { d, sent } = controller(b, cam);
  /** @type {number[]} */
  const buzz = [];
  UI_EVENTS.vibrate = (/** @type {any} */ ms) => { buzz.push(ms); }; // im Spiel: Vibration (abschaltbar)
  d.handle(ev('down', at(cam, 1, 15)), 0);
  d.handle(ev('up', at(cam, 1, 15)), 80);
  assertEqual(sent.length, 1, 'ein Befehl');
  assertEqual(b.pending.length, 1, 'im Kampf eingereiht');
  d.handle(ev('down', at(cam, 14, 14)), 1000);
  d.handle(ev('up', at(cam, 14, 14)), 1050);
  assertEqual(sent.length, 1, 'rote Zone: kein Befehl');
  assert(d.flash(performance.now()) > 0, 'Zone blinkt');
  assertEqual(buzz.length, 1, 'Vibration');
});

test('Halten = 5 Truppen pro Sekunde, Ziehen verteilt entlang der Linie', () => {
  const b = campBattle();
  const cam = camera();
  const { d, sent } = controller(b, cam);
  const start = at(cam, 1, 6);
  d.handle(ev('down', start), 0);
  const hold = CONFIG.battleUi.holdMs;
  for (let t = 0; t <= hold + 1000; t += 16) {
    const k = t / (hold + 1000);
    d.handle(ev('move', at(cam, 1, Math.round(6 + 16 * k))), t);
    d.update(t);
  }
  d.handle(ev('up', at(cam, 1, 22)), hold + 1000);
  const n = CONFIG.battle.deployHoldPerSecond;
  assert(sent.length >= n && sent.length <= n + 1, `${sent.length} Befehle in 1 s`);
  const cells = new Set(sent.map((c) => c.cellY));
  assert(cells.size >= n - 1, `verteilt auf ${cells.size} Felder`);
  assert(sent.every((c) => c.cellX === 1), 'entlang der Linie');
});

test('Zwei Finger = Kamera, kein Absetzen', () => {
  const b = campBattle();
  const cam = camera();
  const { d, sent } = controller(b, cam);
  d.handle(ev('down', at(cam, 1, 15), 1), 0);
  d.handle(ev('down', at(cam, 5, 1), 2), 40);
  d.update(600);
  d.handle(ev('move', at(cam, 7, 1), 2), 650);
  d.handle(ev('up', at(cam, 1, 15), 1), 700);
  d.handle(ev('up', at(cam, 7, 1), 2), 710);
  assertEqual(sent.length, 0, 'keine Truppe');
  assert(!d.fingerOnField, 'kein Finger mehr beim Absetzen');
  assertEqual(cam.fingers.size, 0, 'Kamera hat beide Finger wieder losgelassen');
});

test('Tippflächen mindestens 44 pt; Truppenkarten getroffen', () => {
  for (const scale of [0.9, 1.08, 2.19]) {
    const view = { width: 360 * 1.9, height: 360, scale };
    const hud = new BattleHud();
    const types = Object.keys(CONFIG.troops).filter((t) => t !== 'miniGolem');
    hud.layout(view, types);
    const t = minTouch(view);
    assert(t * scale >= CONFIG.battleUi.minTouchPt, `minTouch bei ${scale}`);
    for (const c of hud.cards) {
      assert(c.w * scale >= 44 && c.h * scale >= 44, `Karte ${c.type} ${c.w}×${c.h} bei ${scale}`);
      assertEqual(hud.cardAt(c.x + c.w / 2, c.y + c.h / 2), c.type, 'cardAt');
    }
  }
});

test('PvP-Probe: Gegner-Kampf ist aufgezeichnet und nachspielbar', () => {
  const opp = botOpponentBattle(2024);
  assert(opp.inputs.length > 0, 'Eingaben');
  assertEqual(replayBattle(opp.params, opp.inputs).checksum, opp.result.checksum, 'Prüfsumme');
});

summary();
