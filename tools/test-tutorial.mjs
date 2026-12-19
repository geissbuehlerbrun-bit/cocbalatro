/**
 * Tests für das Tutorial-Overlay (Prompt 18) ohne Grafik: Spotlight sperrt
 * alles ausser dem Loch, Ereignisse schalten weiter, Schritte nur in der
 * richtigen Szene, einmalige Hinweise mit Speicher, Bau-Schritte aus dem
 * Match-Zustand, Gratis-Aktionen über den Match-Host.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { createMatch, advance, applyAction } from '../src/core/match.js';
import { TutorialOverlay } from '../src/ui/tutorial.js';
import { HINTS, RAID_STEPS, buildSteps, tutorialStep } from '../src/ui/tutorial-steps.js';

console.log('src/ui Tutorial-Overlay – Tests');

function memoryStore() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return /** @type {any} */ ({
    getItem: (/** @type {string} */ k) => m.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => { m.set(k, String(v)); },
    removeItem: (/** @type {string} */ k) => { m.delete(k); },
  });
}

/** Szenen-Ersatz mit einem Ziel 'karte' bei (100..140, 200..240). */
function fakeScenes(name = 'battle') {
  /** @type {string[]} */
  const actions = [];
  const scene = {
    tutorialTarget: (/** @type {string} */ n) => (n === 'karte' ? { x: 100, y: 200, w: 40, h: 40 } : null),
    tutorialAction: (/** @type {string} */ n) => actions.push(n),
  };
  return { currentName: name, current: scene, view: { width: 640, height: 360, scale: 1 }, actions };
}

/** @param {string} type @param {number} x @param {number} y @param {number} [id] */
const ev = (type, x, y, id = 1) => /** @type {any} */ ({ type, x, y, id, pointers: [] });

/** @param {TutorialOverlay} o */
function tapReady(o) {
  o.enterIfNeeded();
  o.shownAt = -1e9;
}

test('Spotlight: Finger im Loch geht an die Szene, ausserhalb ist gesperrt', () => {
  const sc = fakeScenes();
  const o = new TutorialOverlay(/** @type {any} */ (sc), null);
  o.play('t', [{ scene: 'battle', highlight: 'karte', text: 'Wähle.', waitFor: 'pick', action: 'öffnen' }]);
  assert(o.pointer(ev('down', 10, 10)), 'ausserhalb gesperrt');
  assertEqual(sc.actions.join(), 'öffnen', 'Aktion beim Betreten genau einmal');
  assert(!o.pointer(ev('down', 120, 220, 2)), 'im Loch frei');
  assert(!o.pointer(ev('move', 400, 50, 2)), 'gleicher Finger bleibt frei, auch ausserhalb');
  assert(!o.pointer(ev('up', 400, 50, 2)), 'loslassen frei');
  assert(o.pointer(ev('up', 10, 10)), 'Tippen ausserhalb schaltet nicht weiter');
  assert(o.active, 'wartet noch auf das Ereignis');
  o.emit('anderes');
  assert(o.active, 'falsches Ereignis zählt nicht');
  o.emit('pick');
  assert(!o.running(), 'fertig');
  assert(!o.pointer(ev('down', 10, 10)), 'danach nichts mehr gesperrt');
});

test('Schritt endet mit Finger unten: dessen «up» geht trotzdem an die Szene', () => {
  const sc = fakeScenes();
  const o = new TutorialOverlay(/** @type {any} */ (sc), null);
  o.play('t', [{ highlight: 'karte', text: 'x', waitFor: 'pick' }, { highlight: 'fehlt-nicht', text: 'y', waitFor: 'tap' }]);
  assert(!o.pointer(ev('down', 120, 220, 5)), 'down im Loch');
  o.emit('pick');
  assertEqual(o.step?.text, 'y', 'nächster Schritt');
  assert(!o.pointer(ev('up', 120, 220, 5)), 'up des alten Fingers geht durch');
  assert(o.pointer(ev('down', 120, 220, 6)), 'neuer Finger ist im Tipp-Schritt gesperrt');
});

test('Ziel nicht sichtbar → nichts sperren; falsche Szene → unsichtbar', () => {
  const sc = fakeScenes('build');
  const o = new TutorialOverlay(/** @type {any} */ (sc), null);
  o.play('t', [{ scene: 'battle', highlight: 'karte', text: 'x', waitFor: 'pick' }]);
  assert(!o.active, 'falsche Szene');
  o.emit('pick');
  assert(o.running('t'), 'Ereignis in falscher Szene zählt nicht');
  sc.currentName = 'battle';
  assert(o.active, 'richtige Szene');
  o.queue[0].steps[0].highlight = 'fehlt';
  assert(!o.pointer(ev('down', 10, 10)), 'ohne Ziel frei');
});

test('Tippen = weiter, Zähler, Reihenfolge mehrerer Folgen', () => {
  const sc = fakeScenes();
  const o = new TutorialOverlay(/** @type {any} */ (sc), null);
  let done = 0;
  o.play('a', [{ text: 'Eins.', waitFor: 'tap' }, { text: 'Zwei.', waitFor: 'train', count: 3 }], () => { done += 1; });
  o.play('a', [{ text: 'doppelt', waitFor: 'tap' }]);
  o.play('b', [{ text: 'Drei.', waitFor: 'tap' }]);
  assertEqual(o.queue.length, 2, 'gleiche ID nur einmal');
  o.enterIfNeeded();
  assert(o.pointer(ev('up', 5, 5)), 'zu früh getippt');
  assertEqual(o.step?.text, 'Eins.', 'Mindestzeit');
  tapReady(o);
  o.pointer(ev('up', 5, 5));
  assertEqual(o.step?.text, 'Zwei.', 'weiter');
  o.emit('train');
  o.emit('train');
  assertEqual(o.step?.text, 'Zwei.', 'braucht 3');
  o.emit('train');
  assertEqual(done, 1, 'onDone');
  assertEqual(o.step?.text, 'Drei.', 'nächste Folge');
  o.clear();
  assert(!o.running(), 'clear');
});

test('Fremder Dialog (z. B. «i» oder «Entlassen» im Armee-Panel) lässt sich bedienen und schliessen', () => {
  const sc = fakeScenes('build');
  const dialog = { open: false };
  /** @type {any} */ (sc.current).dialog = dialog;
  const o = new TutorialOverlay(/** @type {any} */ (sc), null);
  o.play('t', [{ scene: 'build', highlight: 'karte', text: 'Bilde aus.', waitFor: 'troopTrained' }]);
  assert(o.pointer(ev('down', 10, 10)), 'ohne Dialog: ausserhalb gesperrt');
  dialog.open = true;
  assert(!o.pointer(ev('down', 10, 10, 3)), 'Dialog offen: Finger geht an den Dialog');
  assert(!o.pointer(ev('up', 10, 10, 3)), 'auch das Loslassen');
  dialog.open = false;
  assert(o.pointer(ev('down', 10, 10, 4)), 'Dialog zu: Spotlight wieder aktiv');
  assert(o.active, 'Schritt läuft weiter');
});

test('Einmalige Hinweise: gemerkt pro Gerät, zurücksetzbar', () => {
  const store = memoryStore();
  const o = new TutorialOverlay(/** @type {any} */ (fakeScenes()), store);
  assert(o.hintOnce('firstPvp', HINTS.firstPvp), 'erstes Mal');
  o.clear();
  assert(!o.hintOnce('firstPvp', HINTS.firstPvp), 'zweites Mal nicht');
  const o2 = new TutorialOverlay(/** @type {any} */ (fakeScenes()), store);
  assert(!o2.hintOnce('firstPvp', HINTS.firstPvp), 'auch nach Neustart nicht');
  o2.resetHints();
  assert(o2.hintOnce('firstPvp', HINTS.firstPvp), 'nach Zurücksetzen wieder');
  for (const k of ['firstPvp', 'bloodMoon', 'firstLoss', 'rathaus2']) assert(HINTS[k]?.text, `Hinweis ${k}`);
});

test('Texte: höchstens 2 kurze Sätze, Schweizer «ss»', () => {
  const m = ok(advance(ok(createMatch({ seed: 3, players: [1, 2] })), 650));
  const all = [...RAID_STEPS, ...buildSteps(m, m.sides[0]), ...Object.values(HINTS)];
  for (const s of all) {
    const sentences = s.text.split(/[.!?]+/).filter((x) => x.trim().length > 0);
    assert(sentences.length <= 2, `zu viele Sätze: ${s.text}`);
    assert(!s.text.includes('ß'), `ß in: ${s.text}`);
  }
});

test('Bau-Tutorial: Schritte aus dem Zustand, Gratis-Aktionen über den Host', () => {
  let m = ok(advance(ok(createMatch({ seed: 3, players: [1, 2] })), 650));
  assertEqual(m.phase, 'buildA', 'Bauphase A');
  const steps = buildSteps(m, m.sides[0]);
  assertEqual(steps.map((s) => s.waitFor).join(), 'cannonPlaced,cannonSelected,cannonUpgraded,troopTrained,tap', 'alle Schritte');
  assertEqual(steps[3].count, 3, '3 Krieger');
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialPlaceCannon', x: null, y: null }));
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialUpgradeCannon' }));
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialTrain' }));
  assertEqual(tutorialStep(m, m.sides[0]), 3, 'noch Truppen offen');
  const rest = buildSteps(m, m.sides[0]);
  assertEqual(rest.map((s) => s.waitFor).join(), 'troopTrained,tap', 'nur offene Schritte (nach Fortsetzen)');
  assertEqual(rest[0].count, 2, 'noch 2 Krieger');
  const k = m.sides[0].village.buildings.find((b) => b.id === m.sides[0].tutorial.kanoneId);
  assert(k && k.x !== null && k.level === 2, 'Kanone platziert, Stufe 2');
});

/** @param {any} r */
function ok(r) {
  if (!r.ok) throw new Error(r.reason);
  return r.match;
}

summary();
