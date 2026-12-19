/**
 * Serialisierung und Prüfung von Dörfern. validateVillage() prüft auch
 * Daten aus dem Netzwerk und darf deshalb keiner Eingabe vertrauen.
 */
import { CONFIG } from '../config.js';
import {
  GRID_SIZE, VILLAGE_VERSION, fail, highestLevelOf, insideGrid, limitsFor, maxLevelFor, storageCap,
} from './village-base.js';
import { stableStringify } from './hash.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {import('./village-base.js').Failure} Failure */

const VILLAGE_KEYS = ['version', 'townHallLevel', 'gold', 'energy', 'buildings', 'research', 'nextBuildingId'];
const BUILDING_KEYS = ['id', 'type', 'level', 'x', 'y'];

/**
 * @param {unknown} v
 * @returns {v is number}
 */
function isNonNegInt(v) {
  return Number.isInteger(v) && /** @type {number} */ (v) >= 0;
}

/**
 * Prüft ein Objekt auf genau die erwarteten Schlüssel.
 * @param {object} obj
 * @param {string[]} keys
 * @returns {boolean}
 */
function hasExactKeys(obj, keys) {
  const own = Object.keys(obj).sort();
  const want = [...keys].sort();
  return own.length === want.length && own.every((k, i) => k === want[i]);
}

/**
 * Dorf → JSON-Text (Schlüssel sortiert, dadurch auf allen Geräten gleich).
 * @param {Village} village
 * @returns {string}
 */
export function serializeVillage(village) {
  return stableStringify(village);
}

/**
 * JSON-Text → geprüftes Dorf.
 * @param {string} text
 * @returns {{ok: true, village: Village} | Failure}
 */
export function deserializeVillage(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('Dorfdaten sind beschädigt.');
  }
  if (!data || typeof data !== 'object') return fail('Dorfdaten sind beschädigt.');
  if (data.version !== VILLAGE_VERSION) return fail(`Unbekannte Dorf-Version ${data.version}.`);
  const check = validateVillage(data);
  if (!check.ok) return check;
  return { ok: true, village: data };
}

/**
 * Prüft ein Dorf vollständig: Felder, Stufen, Limits, Überlappungen,
 * Ressourcen und Forschung.
 * @param {unknown} village
 * @returns {{ok: true} | Failure}
 */
export function validateVillage(village) {
  if (!village || typeof village !== 'object' || Array.isArray(village)) return fail('Kein Dorf.');
  const v = /** @type {Village} */ (village);
  if (!hasExactKeys(v, VILLAGE_KEYS)) return fail('Dorf hat falsche Felder.');
  if (v.version !== VILLAGE_VERSION) return fail(`Unbekannte Dorf-Version ${v.version}.`);
  if (!Number.isInteger(v.townHallLevel) || v.townHallLevel < 1 || v.townHallLevel > CONFIG.buildings.rathaus.maxLevel) {
    return fail('Ungültige Rathaus-Stufe.');
  }
  if (!isNonNegInt(v.gold) || !isNonNegInt(v.energy)) return fail('Ungültige Ressourcen.');
  if (!isNonNegInt(v.nextBuildingId)) return fail('Ungültige nächste Gebäude-ID.');
  if (!Array.isArray(v.buildings)) return fail('Gebäudeliste fehlt.');

  const buildingCheck = validateBuildings(v);
  if (!buildingCheck.ok) return buildingCheck;

  const cap = storageCap(v);
  if (v.gold > cap.gold || v.energy > cap.energy) return fail('Ressourcen über der Lagergrenze.');

  return validateResearch(v);
}

/**
 * @param {Village} v
 * @returns {{ok: true} | Failure}
 */
function validateBuildings(v) {
  const ids = new Set();
  const grid = new Array(GRID_SIZE * GRID_SIZE).fill(0);
  /** @type {Record<string, number>} */
  const counts = {};
  let halls = 0;

  for (const b of v.buildings) {
    if (!b || typeof b !== 'object' || !hasExactKeys(b, BUILDING_KEYS)) return fail('Gebäude hat falsche Felder.');
    const def = CONFIG.buildings[b.type];
    if (!def) return fail(`Unbekanntes Gebäude «${b.type}».`);
    if (!Number.isInteger(b.id) || b.id < 1 || b.id >= v.nextBuildingId || ids.has(b.id)) {
      return fail(`Ungültige Gebäude-ID ${b.id}.`);
    }
    ids.add(b.id);
    if (!Number.isInteger(b.level) || b.level < 1 || b.level > maxLevelFor(v, b.type)) {
      return fail(`${def.name} hat eine unzulässige Stufe ${b.level}.`);
    }
    if (b.type === 'rathaus') {
      halls += 1;
      if (b.level !== v.townHallLevel) return fail('Rathaus-Stufe passt nicht.');
    }
    counts[b.type] = (counts[b.type] ?? 0) + 1;

    if (b.x === null || b.y === null) {
      if (b.x !== b.y) return fail(`${def.name} hat eine halbe Position.`);
      continue;
    }
    if (!insideGrid(b.x, b.y, def.size)) return fail(`${def.name} liegt ausserhalb des Dorfs.`);
    for (let dy = 0; dy < def.size; dy++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cell = (b.y + dy) * GRID_SIZE + (b.x + dx);
        if (grid[cell] !== 0) return fail(`${def.name} überlappt ein anderes Gebäude.`);
        grid[cell] = b.id;
      }
    }
  }
  if (halls !== 1) return fail('Es muss genau ein Rathaus geben.');

  const limits = limitsFor(v.townHallLevel);
  for (const type of Object.keys(counts).sort()) {
    if (counts[type] > (limits.get(type) ?? 0)) return fail(`Zu viele ${CONFIG.buildings[type].name}.`);
  }
  return { ok: true };
}

/**
 * @param {Village} v
 * @returns {{ok: true} | Failure}
 */
function validateResearch(v) {
  if (!v.research || typeof v.research !== 'object' || Array.isArray(v.research)) {
    return fail('Forschung fehlt.');
  }
  const maxResearch = Math.min(Math.max(1, highestLevelOf(v, 'labor')), CONFIG.research.maxLevel);
  for (const id of Object.keys(CONFIG.troops).sort()) {
    const troop = CONFIG.troops[id];
    if (!troop.trainable) continue;
    const level = v.research[id];
    if (!Number.isInteger(level) || level < 1 || level > maxResearch) {
      return fail(`Ungültige Forschungsstufe für ${troop.name}.`);
    }
  }
  for (const id of Object.keys(v.research)) {
    if (!CONFIG.troops[id]?.trainable) return fail(`Forschung für unbekannte Truppe «${id}».`);
  }
  return { ok: true };
}
