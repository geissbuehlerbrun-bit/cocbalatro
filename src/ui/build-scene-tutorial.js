/**
 * Tutorial-Anbindung der Bau-Szene (Prompt 18): Spotlight-Ziele, Aktionen
 * für die Schritte und Ereignisse an das Overlay. Die Gratis-Schritte laufen
 * als Aktionen über den actionSink (tutorialPlaceCannon, tutorialUpgradeCannon,
 * tutorialTrain) und werden in match.js geprüft.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { findBuilding, highestLevelOf } from '../core/village-base.js';
import { tutorialPlaceCannon } from '../core/match-tutorial.js';
import { artHeight } from '../render/buildings/index.js';
import { HINTS, tutorialStep } from './tutorial-steps.js';
import { buildingScreenRect } from './tutorial.js';
import { UI } from './pixel-ui.js';

/** @typedef {import('./build-scene.js').BuildScene} BuildScene */

/** @param {{x: number, y: number, w: number, h: number}} b */
const rectOf = (b) => ({ x: b.x, y: b.y, w: b.w, h: b.h });

/** Nächste Gratis-Truppe (z. B. 'krieger'). */
function nextFreeTroop() {
  return Object.keys(CONFIG.tutorial.freeTroops).sort()[0];
}

/**
 * Bildschirm-Rechteck eines Gebäudes im Dorf.
 * @param {BuildScene} s @param {{type: string, level: number, x: number, y: number}} b
 */
function rectOfBuilding(s, b) {
  const size = CONFIG.buildings[b.type].size;
  return buildingScreenRect(s.renderer.camera, b.x + BORDER, b.y + BORDER, size, artHeight(b.type, b.level));
}

/**
 * @param {BuildScene} s @param {string} name
 * @returns {any}
 */
export function buildTarget(s, name) {
  const side = s.host.side;
  switch (name) {
    case 'heldCannon': {
      const h = s.placer.held;
      if (!h || !h.tutorial) return null;
      const list = [rectOfBuilding(s, h)];
      if (s.okButton.visible) list.push(rectOf(s.okButton));
      return list;
    }
    case 'cannon': {
      const b = findBuilding(s.village, side.tutorial.kanoneId ?? -1);
      return b && b.x !== null && b.y !== null ? rectOfBuilding(s, /** @type {any} */ (b)) : null;
    }
    case 'upgradeButton': return s.dialog.open && s.dialog.buttons[0] ? rectOf(s.dialog.buttons[0]) : null;
    case 'freeTroopCard': return s.panel === 'army' ? s.army.cardRect(nextFreeTroop()) : null;
    case 'readyButton': return rectOf(s.buttons.ready);
    case 'buildButton': return rectOf(s.buttons.build);
    default: return null;
  }
}

/**
 * Aktion zu Beginn eines Schritts.
 * @param {BuildScene} s @param {string} name
 */
export function buildAction(s, name) {
  const side = s.host.side;
  if (name === 'holdCannon' && !side.tutorial.kanone) holdCannon(s);
  else if (name === 'openCannonUpgrade') openTutorialUpgrade(s);
  else if (name === 'openArmy') { s.dialog.close(); s.selection = []; s.panel = 'army'; }
  else if (name === 'closePanels') { s.dialog.close(); s.panel = null; }
}

/**
 * Gratis-Kanone an den Finger hängen, an einen guten Platz neben dem
 * Rathaus (derselbe Platz, den «kurz» automatisch nimmt).
 * @param {BuildScene} s
 */
function holdCannon(s) {
  const side = s.host.side;
  const probe = { ...side, village: side.village, tutorial: { ...side.tutorial } };
  const r = tutorialPlaceCannon(/** @type {any} */ (probe), null, null);
  s.panel = null;
  s.selection = [];
  s.dialog.close();
  s.placer.startNew(CONFIG.tutorial.freeBuilding, null);
  const h = s.placer.held;
  if (!h) return;
  h.tutorial = true;
  const placed = r.ok ? probe.village.buildings.find((b) => b.id === probe.tutorial.kanoneId) : null;
  if (placed && placed.x !== null && placed.y !== null) { h.x = placed.x; h.y = placed.y; }
}

/**
 * Upgrade-Dialog der Tutorial-Kanone mit Preis 0.
 * @param {BuildScene} s
 */
export function openTutorialUpgrade(s) {
  const side = s.host.side;
  const id = side.tutorial.kanoneId;
  if (id === null || side.tutorial.upgrade) return;
  s.panel = null;
  s.selection = [id];
  s.dialog.show({
    title: 'Kanone upgraden',
    lines: [`Stufe 1 > ${CONFIG.tutorial.freeUpgradeToLevel}: Steinsockel, mehr Schaden.`, 'Preis: 0 Gold (Tutorial)'],
    align: 'bottom',
    buttons: [{
      label: 'Upgrade: 0', fill: UI.green,
      onPress: () => {
        const r = s.sink.apply({ type: 'tutorialUpgradeCannon' });
        if (!r.ok) { s.toasts.show(r.reason ?? 'Geht nicht.'); return; }
        s.dialog.close();
        s.celebrate([id]);
      },
    }],
  });
}

/**
 * actionSink für das Armee-Panel: im Tutorial-Schritt 3 wird «ausbilden»
 * der Gratis-Truppe zu tutorialTrain.
 * @param {BuildScene} s
 */
export function armySink(s) {
  return {
    /** @param {any} a */
    apply: (a) => {
      const step = tutorialStep(s.host.match, s.host.side);
      if (step === 3 && a.type === 'train' && a.troop === nextFreeTroop() && (a.count ?? 1) === 1) {
        return s.host.apply({ type: 'tutorialTrain' });
      }
      return s.host.apply(a);
    },
    /** @param {boolean} r */
    setReady: (r) => s.host.setReady(r),
  };
}

/**
 * Pro Tick: Tutorial-Fortschritt als Ereignisse melden, Rathaus-2-Hinweis.
 * @param {BuildScene} s
 */
export function watchTutorial(s) {
  const t = s.host.side.tutorial;
  const seen = s.tutorialSeen;
  if (t.kanone && !seen.kanone) s.scenes.emit?.('cannonPlaced');
  if (t.upgrade && !seen.upgrade) s.scenes.emit?.('cannonUpgraded');
  for (let i = seen.trained ?? 0; i < (t.trained ?? 0); i++) s.scenes.emit?.('troopTrained');
  s.tutorialSeen = { ...t };
  if (s.managed && highestLevelOf(s.village, 'rathaus') >= 2) s.scenes.overlay?.hintOnce('rathaus2', HINTS.rathaus2);
}
