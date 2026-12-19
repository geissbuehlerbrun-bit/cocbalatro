/**
 * Tutorial-Schritte als Daten (Prompt 18, SPEC 8). Erzähler: Knirps, ein
 * frech-freundlicher Kobold. Höchstens 2 kurze Sätze pro Blase.
 * Ziele (highlight) liefern die Szenen über tutorialTarget(name), Aktionen
 * über tutorialAction(name), Ereignisse (waitFor) über scenes.emit(name).
 */
import { CONFIG } from '../config.js';

/** @typedef {import('./tutorial.js').TutorialStep} TutorialStep */

/** Erster Kobold-Raid (Ante 1, Lager, Tutorial «normal»). @type {TutorialStep[]} */
export const RAID_STEPS = Object.freeze([
  { scene: 'battle', highlight: 'troopCards', text: 'Hoi, ich bin Knirps! Wähle unten eine Truppe.', waitFor: 'troopSelected' },
  { scene: 'battle', highlight: 'field', arrow: 'none', bubble: 'top', text: 'Tippe aufs Feld, aber nicht in die rote Zone.', waitFor: 'troopDeployed' },
  { scene: 'battle', highlight: 'goldlager', text: 'Zerstör die Goldlager, dort liegt die Beute!', waitFor: 'tap' },
]);

/** Gesamtzahl Gratis-Truppen (3 Krieger). */
export function freeTroopCount() {
  return Object.values(CONFIG.tutorial.freeTroops).reduce((a, b) => a + b, 0);
}

/**
 * Offener Tutorial-Schritt der Seite in Bauphase A von Ante 1 (0 = fertig
 * oder nicht dran): 1 Kanone, 2 Upgrade, 3 Truppen.
 * @param {any} match @param {any} side
 */
export function tutorialStep(match, side) {
  if (match.ante !== 1 || match.phase !== 'buildA') return 0;
  const t = side.tutorial;
  if (!t.kanone) return 1;
  if (!t.upgrade) return 2;
  if (!t.troops) return 3;
  return 0;
}

/**
 * Erste Bauphase (Pflicht, Tutorial «normal»): nur die noch offenen Schritte.
 * @param {any} match @param {any} side
 * @returns {TutorialStep[]}
 */
export function buildSteps(match, side) {
  const step = tutorialStep(match, side);
  if (match.ante !== 1 || match.phase !== 'buildA') return [];
  /** @type {TutorialStep[]} */
  const list = [];
  if (step === 1) {
    list.push({ scene: 'build', action: 'holdCannon', highlight: 'heldCannon',
      text: 'Hier ist deine erste Kanone – gratis! Zieh sie hin und tipp aufs Häkchen.', waitFor: 'cannonPlaced' });
  }
  if (step >= 1 && step <= 2) {
    list.push({ scene: 'build', highlight: 'cannon', text: 'Tipp die Kanone an und mach ein Upgrade.', waitFor: 'cannonSelected' });
    list.push({ scene: 'build', action: 'openCannonUpgrade', highlight: 'upgradeButton', arrow: 'none', inDialog: true,
      text: 'Gebäude kosten Gold – Upgrades gehen auch mit Energie. Dieses hier ist gratis.', waitFor: 'cannonUpgraded' });
  }
  if (step >= 1 && step <= 3) {
    const left = freeTroopCount() - (side.tutorial.trained ?? 0);
    list.push({ scene: 'build', action: 'openArmy', highlight: 'freeTroopCard',
      text: 'Truppen kosten Energie. Bilde 3 Krieger aus – auch gratis.', waitFor: 'troopTrained', count: left });
  }
  list.push({ scene: 'build', action: 'closePanels', highlight: 'readyButton',
    text: 'Der Rest der Zeit gehört dir. Drück «Bereit», wenn du fertig bist.', waitFor: 'tap' });
  return list;
}

/** Option «kurz»: eine einzige Blase. @type {TutorialStep[]} */
export const SHORT_STEPS = Object.freeze([
  { scene: 'build', highlight: 'cannon', waitFor: 'tap',
    text: 'Kanone, Stufe 2 und 3 Krieger hab ich dir gratis hingestellt. Drück «Bereit», wenn du fertig bist.' },
]);

/** Einmalige Hinweise pro Gerät. @type {Record<string, TutorialStep>} */
export const HINTS = Object.freeze({
  firstPvp: { scene: 'battle', waitFor: 'tap', text: 'Dein Gegner greift gleichzeitig dein Dorf an! Hol mehr Sterne als er.' },
  bloodMoon: { scene: 'match-card', bubble: 'bottom', waitFor: 'tap', text: 'Ab jetzt kostet jede Niederlage 2 Leben. Gib alles!' },
  firstLoss: { waitFor: 'tap', text: 'Autsch, ein Leben weg! Trotz-Bonus: Du bekommst extra Gold und Energie.' },
  rathaus2: { scene: 'build', highlight: 'buildButton', waitFor: 'tap', text: 'Rathaus 2! Neue Gebäude freigeschaltet – schau unter «Bauen».' },
});
