/**
 * Grundfunktionen des Dorf-Modells (SPEC 3, 5): Kopieren, Suchen, Limits,
 * Belegung des Rasters, Lagergrenzen. Alle Funktionen sind rein.
 *
 * Village (reines JSON):
 * {
 *   version: 1, townHallLevel, gold, energy,
 *   buildings: [{ id, type, level, x, y }],  // x/y null = im Inventar
 *   research: { krieger: 1, … },
 *   nextBuildingId
 * }
 */
import { CONFIG } from '../config.js';

export const VILLAGE_VERSION = 1;
export const GRID_SIZE = CONFIG.battle.villageSize;

/**
 * @typedef {object} Building
 * @property {number} id
 * @property {string} type
 * @property {number} level
 * @property {number | null} x linke obere Ecke, null = im Inventar
 * @property {number | null} y
 */

/**
 * @typedef {object} Village
 * @property {number} version
 * @property {number} townHallLevel
 * @property {number} gold
 * @property {number} energy
 * @property {Building[]} buildings
 * @property {Record<string, number>} research
 * @property {number} nextBuildingId
 */

/**
 * @typedef {{ok: false, reason: string}} Failure
 */

/**
 * Fehlerobjekt mit deutscher Meldung.
 * @param {string} reason
 * @returns {Failure}
 */
export function fail(reason) {
  return { ok: false, reason };
}

/**
 * Tiefe Kopie eines Dorfs (nur JSON-Daten).
 * @param {Village} village
 * @returns {Village}
 */
export function cloneVillage(village) {
  return {
    ...village,
    buildings: village.buildings.map((b) => ({ ...b })),
    research: { ...village.research },
  };
}

/**
 * @param {Village} village
 * @param {number} id
 * @returns {Building | undefined}
 */
export function findBuilding(village, id) {
  return village.buildings.find((b) => b.id === id);
}

/**
 * Anzeigename eines Gebäudetyps.
 * @param {string} type
 * @returns {string}
 */
export function buildingName(type) {
  return CONFIG.buildings[type]?.name ?? type;
}

/**
 * Erlaubte Anzahl pro Gebäudetyp für eine Rathaus-Stufe.
 * @param {number} townHallLevel 1..5
 * @returns {Map<string, number>}
 */
export function limitsFor(townHallLevel) {
  const index = Math.min(Math.max(townHallLevel, 1), 5) - 1;
  const result = new Map();
  for (const type of Object.keys(CONFIG.limits).sort()) {
    result.set(type, CONFIG.limits[type][index]);
  }
  return result;
}

/**
 * Anzahl Gebäude eines Typs (platziert und im Inventar).
 * @param {Village} village
 * @param {string} type
 * @returns {number}
 */
export function countOf(village, type) {
  let n = 0;
  for (const b of village.buildings) if (b.type === type) n += 1;
  return n;
}

/**
 * Höchste Stufe eines Gebäudetyps im Dorf, 0 wenn keines vorhanden.
 * @param {Village} village
 * @param {string} type
 * @returns {number}
 */
export function highestLevelOf(village, type) {
  let level = 0;
  for (const b of village.buildings) if (b.type === type && b.level > level) level = b.level;
  return level;
}

/**
 * Maximale Stufe eines Gebäudetyps = min(Rathaus + 1, eigenes Maximum).
 * @param {Village} village
 * @param {string} type
 * @returns {number}
 */
export function maxLevelFor(village, type) {
  const own = CONFIG.buildings[type].maxLevel;
  if (type === 'rathaus') return own;
  return Math.min(village.townHallLevel + CONFIG.upgrades.maxLevelAboveTownHall, own);
}

/**
 * Belegungsraster: Zelle → Gebäude-ID (0 = frei).
 * @param {Village} village
 * @param {number} [ignoreId] dieses Gebäude nicht eintragen
 * @returns {number[]} Länge GRID_SIZE², Index y * GRID_SIZE + x
 */
export function occupancy(village, ignoreId) {
  const grid = new Array(GRID_SIZE * GRID_SIZE).fill(0);
  for (const b of village.buildings) {
    if (b.x === null || b.y === null || b.id === ignoreId) continue;
    const size = CONFIG.buildings[b.type].size;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const cx = b.x + dx;
        const cy = b.y + dy;
        if (cx >= 0 && cx < GRID_SIZE && cy >= 0 && cy < GRID_SIZE) grid[cy * GRID_SIZE + cx] = b.id;
      }
    }
  }
  return grid;
}

/**
 * Liegt ein Gebäude der Grösse size bei (x, y) ganz im Raster?
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @returns {boolean}
 */
export function insideGrid(x, y, size) {
  return Number.isInteger(x) && Number.isInteger(y)
    && x >= 0 && y >= 0 && x + size <= GRID_SIZE && y + size <= GRID_SIZE;
}

/**
 * Ist die Fläche im Belegungsraster frei?
 * @param {number[]} grid aus occupancy()
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @returns {boolean}
 */
export function areaFree(grid, x, y, size) {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (grid[(y + dy) * GRID_SIZE + (x + dx)] !== 0) return false;
    }
  }
  return true;
}

/**
 * Prüft, ob ein Gebäude bei (x, y) stehen darf.
 * Mit ignoreId wird ein bestehendes Gebäude verschoben: Es zählt dann weder
 * für die Überlappung noch fürs Limit.
 * @param {Village} village
 * @param {string} type
 * @param {number} x
 * @param {number} y
 * @param {number} [ignoreId]
 * @returns {{ok: true} | Failure}
 */
export function canPlace(village, type, x, y, ignoreId) {
  const def = CONFIG.buildings[type];
  if (!def) return fail(`Unbekanntes Gebäude «${type}».`);
  if (!insideGrid(x, y, def.size)) return fail(`${def.name} passt hier nicht aufs Feld.`);
  if (ignoreId === undefined) {
    const allowed = limitsFor(village.townHallLevel).get(type) ?? 0;
    if (countOf(village, type) >= allowed) {
      return fail(`Limit erreicht: höchstens ${allowed}× ${def.name} bei Rathaus-Stufe ${village.townHallLevel}.`);
    }
  }
  if (!areaFree(occupancy(village, ignoreId), x, y, def.size)) return fail('Der Platz ist besetzt.');
  return { ok: true };
}

/**
 * Lagergrenzen aus Basis + eigenen Lagern (SPEC 3).
 * @param {Village} village
 * @returns {{gold: number, energy: number}}
 */
export function storageCap(village) {
  let gold = CONFIG.economy.storage.base.gold;
  let energy = CONFIG.economy.storage.base.energy;
  const lager = CONFIG.buildings.goldlager;
  const speicher = CONFIG.buildings.energiespeicher;
  for (const b of village.buildings) {
    if (b.type === 'goldlager') gold += lager.storesGold + lager.storesGoldPerLevel * (b.level - 1);
    if (b.type === 'energiespeicher') {
      energy += speicher.storesEnergy + speicher.storesEnergyPerLevel * (b.level - 1);
    }
  }
  return { gold, energy };
}
