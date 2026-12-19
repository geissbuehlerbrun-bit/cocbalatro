/**
 * Bot-Strategien (SPEC 13, Prompt 11). Reine Beschreibung, keine Logik.
 * Das sind Verhaltensregeln der KI, keine Spielzahlen: Preise, HP usw.
 * kommen weiterhin nur aus CONFIG.
 *
 * Felder:
 *   kaserneTarget  Ziel-Stufe der Kaserne
 *   army           Ziel-Mischung als Platz-Gewichte; nicht freigeschaltete
 *                  Typen fallen weg, der Rest wird mit `filler` aufgefüllt
 *   armyLate       optional: Mischung, sobald alle ihre Typen frei sind
 *   research       Truppen, die erforscht werden (Reihenfolge = Vorrang)
 *   defenseShare   Anteil Verteidigung am investierten Wert (Prozent)
 *   defenses       gewünschter Anteil am Limit je Verteidigungstyp (Prozent)
 *   wallShare      Anteil am Mauer-Limit (Prozent)
 *   trapShare      Anteil am Fallen-Limit (Prozent)
 *   economy        'früh' = Minen/Generatoren/Lager zuerst, sonst 'normal'
 *   armeelagerFirst  Armeelager vor Kaserne ausbauen
 *   payUpgrades    'gold' (Angriff) oder 'goldDannEnergie' (Verteidigung)
 *   layout         Variante der Layout-KI
 */

/** Verteidigungen in Bau-Reihenfolge. */
export const DEFENSE_ORDER = Object.freeze([
  'kanone', 'bogenturm', 'moerser', 'luftabwehr', 'flammenwerfer', 'blitzturm', 'ballista',
]);
export const TRAP_ORDER = Object.freeze(['bombe', 'federfalle', 'luftmine']);

const FEW = Object.freeze({ kanone: 50, bogenturm: 50 });
const ALL = Object.freeze(Object.fromEntries(DEFENSE_ORDER.map((t) => [t, 100])));

export const STRATEGIES = Object.freeze({
  masse: {
    kaserneTarget: 2, armeelagerFirst: true,
    army: { krieger: 4, bogenschuetze: 4, pluenderer: 2 },
    research: ['krieger', 'bogenschuetze'],
    defenseShare: 15, defenses: FEW, wallShare: 20, trapShare: 0,
    economy: 'normal', payUpgrades: 'gold', layout: 'verteilt',
  },
  schild_magier: {
    kaserneTarget: 4, armeelagerFirst: false,
    army: { schildtraeger: 4, magier: 4, sprengmeister: 1, bogenschuetze: 1 },
    research: ['magier', 'schildtraeger'],
    defenseShare: 25, defenses: { kanone: 100, bogenturm: 100, moerser: 50, luftabwehr: 50 },
    wallShare: 60, trapShare: 50, economy: 'normal', payUpgrades: 'gold', layout: 'kern',
  },
  luft: {
    kaserneTarget: 5, armeelagerFirst: false,
    army: { bombenballon: 5, bogenschuetze: 2, krieger: 1 },
    armyLate: { bombenballon: 4, greif: 5, bogenschuetze: 1 },
    research: ['bombenballon', 'greif'],
    defenseShare: 20, defenses: { kanone: 100, bogenturm: 100, luftabwehr: 50 },
    wallShare: 20, trapShare: 50, economy: 'normal', payUpgrades: 'gold', layout: 'verteilt',
  },
  golem_heiler: {
    kaserneTarget: 6, armeelagerFirst: false,
    army: { schildtraeger: 5, krieger: 2, bogenschuetze: 3 },
    armyLate: { steingolem: 4, heiler: 2, schildtraeger: 2, bogenschuetze: 2 },
    research: ['schildtraeger', 'steingolem', 'heiler'],
    defenseShare: 25, defenses: { kanone: 100, bogenturm: 100, moerser: 50 },
    wallShare: 60, trapShare: 50, economy: 'normal', payUpgrades: 'gold', layout: 'kern',
  },
  wirtschaft: {
    kaserneTarget: 4, armeelagerFirst: false,
    army: { krieger: 3, bogenschuetze: 3, magier: 2, schildtraeger: 2 },
    research: ['bogenschuetze', 'magier'],
    defenseShare: 40, defenses: ALL, wallShare: 70, trapShare: 70,
    economy: 'früh', payUpgrades: 'goldDannEnergie', layout: 'kammern',
  },
  ausgeglichen: {
    kaserneTarget: 4, armeelagerFirst: false,
    army: { krieger: 2, bogenschuetze: 3, schildtraeger: 2, magier: 2, katapult: 1 },
    research: ['bogenschuetze', 'magier', 'schildtraeger'],
    defenseShare: 50, defenses: ALL, wallShare: 100, trapShare: 100,
    economy: 'normal', payUpgrades: 'goldDannEnergie', layout: 'kern',
  },
  turtle: {
    kaserneTarget: 3, armeelagerFirst: false,
    army: { krieger: 3, bogenschuetze: 3, katapult: 2 },
    research: ['bogenschuetze'],
    defenseShare: 70, defenses: ALL, wallShare: 100, trapShare: 100,
    economy: 'normal', payUpgrades: 'goldDannEnergie', layout: 'kammern',
  },
});

/** Alle Strategie-Namen in fester Reihenfolge. */
export const STRATEGY_NAMES = Object.freeze(Object.keys(STRATEGIES));

/** Auffüllen freier Plätze, wenn die Ziel-Mischung nicht aufgeht. */
export const FILLER = Object.freeze(['krieger', 'bogenschuetze']);
