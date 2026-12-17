/**
 * «Nachschlagen» (Prompt 24): Werte-Tabellen aller Truppen und Gebäude,
 * automatisch aus CONFIG erzeugt – damit sie immer zu den Spielregeln
 * passen. Reine Funktion ohne Zeichnen (testbar in Node).
 */
import { CONFIG } from '../../config.js';
import { TEXT } from '../texts.js';

const L = TEXT.lookup;
const TPS = CONFIG.battle.ticksPerSecond;

/** @typedef {{key: string, title: string, cols: string[], rows: {id: string, cells: string[]}[], notes: string[]}} LookupTable */

/** Zahl kurz und ohne unnötige Nachkommastellen. @param {number} n */
function num(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** Sekunden aus Ticks. @param {number} ticks */
function secs(ticks) {
  return ticks > 0 ? L.seconds(num(ticks / TPS)) : '–';
}

/** @param {any} b Gebäude-Eintrag */
function hits(b) {
  if (b.hitsGround && b.hitsAir) return L.groundAir;
  if (b.hitsAir) return L.airOnly;
  return L.ground;
}

/** @param {any} b @returns {string} */
function size(b) {
  return `${b.size}×${b.size}`;
}

/** Ausbildbare Truppen (in CONFIG-Reihenfolge). */
export function troopTable() {
  /** @type {LookupTable} */
  const t = { key: 'troops', title: L.tabs.troops, cols: L.troopCols, rows: [], notes: [L.research(CONFIG.research.bonusPctPerLevel)] };
  for (const tr of Object.values(CONFIG.troops)) {
    if (!tr.trainable) continue;
    let dmg = num(tr.dps);
    if (tr.healPerSecond) dmg = L.heal(tr.healPerSecond);
    else if (tr.oneShot) dmg = L.oneShot(tr.wallDamage, tr.buildingDamage);
    const name = tr.air ? `${tr.name} (${L.air})` : tr.name;
    t.rows.push({ id: tr.id, cells: [name, num(tr.slots), num(tr.hp), dmg, num(tr.range), num(tr.speed), num(tr.cost), num(tr.kaserneLevel)] });
  }
  return t;
}

/** Verteidigungen. */
export function defenseTable() {
  /** @type {LookupTable} */
  const t = { key: 'defenses', title: L.tabs.defenses, cols: L.defenseCols, rows: [], notes: [] };
  for (const b of Object.values(CONFIG.buildings)) {
    if (b.category !== 'defense') continue;
    t.rows.push({ id: b.id, cells: [b.name, size(b), num(b.hp), num(b.dps), secs(b.attackInterval), L.range(b.minRange, b.range), hits(b), num(b.cost)] });
  }
  return t;
}

/** Fallen und Mauern. */
export function trapTable() {
  /** @type {LookupTable} */
  const t = { key: 'traps', title: L.tabs.traps, cols: L.trapCols, rows: [], notes: [] };
  for (const b of Object.values(CONFIG.buildings)) {
    if (b.category !== 'trap') continue;
    let what = '';
    if (b.id === 'federfalle') what = L.spring(b.maxSlotsRemoved);
    else if (b.hitsAir) what = L.airMine(b.damage);
    else what = L.bomb(b.damage, b.splashRadius);
    t.rows.push({ id: b.id, cells: [b.name, what, num(b.cost)] });
  }
  const wall = CONFIG.buildings.mauer;
  t.rows.push({ id: 'mauer', cells: [wall.name, L.wall(wall.hpByLevel), num(wall.cost)] });
  return t;
}

/** Haupt- und Wirtschaftsgebäude (ohne Kobold-Gebäude). */
export function buildingTable() {
  /** @type {LookupTable} */
  const t = { key: 'buildings', title: L.tabs.buildings, cols: L.buildingCols, rows: [], notes: [] };
  for (const b of Object.values(CONFIG.buildings)) {
    if (b.category !== 'main' && b.category !== 'economy' && b.category !== 'army') continue;
    if (b.id.startsWith('kobold_')) continue;
    t.rows.push({ id: b.id, cells: [b.name, size(b), num(b.hp), num(b.maxLevel), b.cost > 0 ? num(b.cost) : '–'] });
  }
  return t;
}

/** Alle Tabellen in Anzeige-Reihenfolge. @returns {LookupTable[]} */
export function lookupTables() {
  return [troopTable(), defenseTable(), trapTable(), buildingTable()];
}

/**
 * Zeile «Truppen und Konter» der Anleitung: Ziel und gefährliche Verteidigungen.
 * @returns {{id: string, name: string, target: string, counter: string, air: boolean}[]}
 */
export function counterRows() {
  const H = TEXT.howto;
  return Object.values(CONFIG.troops).filter((tr) => tr.trainable).map((tr) => ({
    id: tr.id,
    name: tr.name,
    target: /** @type {Record<string, string>} */ (H.targets)[tr.target] ?? tr.target,
    counter: /** @type {Record<string, string>} */ (H.counters)[tr.id] ?? '–',
    air: Boolean(tr.air),
  }));
}
