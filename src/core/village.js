/**
 * Dorf-Modell von Kobold-Raid (SPEC 3, 5). Nur Logik, keine Grafik.
 *
 * Alle Funktionen sind rein: Das übergebene Dorf wird nie verändert.
 * Rückgabe { ok: true, village } oder { ok: false, reason: 'Text' }.
 *
 * Diese Datei ist der Einstiegspunkt; Teile liegen in village-base.js,
 * village-upgrades.js, village-stats.js und village-io.js.
 */
import { CONFIG } from '../config.js';
import {
  GRID_SIZE, VILLAGE_VERSION, areaFree, canPlace, cloneVillage, countOf, fail, findBuilding,
  insideGrid, limitsFor, occupancy, storageCap,
} from './village-base.js';

export {
  canPlace, countOf, limitsFor, maxLevelFor, storageCap, highestLevelOf, findBuilding, occupancy, insideGrid,
  GRID_SIZE, VILLAGE_VERSION,
} from './village-base.js';
export { upgradeCost, upgrade, upgradeAllWalls, upgradePrice } from './village-upgrades.js';
export { buildingStats, percentBuildings } from './village-stats.js';
export { serializeVillage, deserializeVillage, validateVillage } from './village-io.js';

/** @typedef {import('./village-base.js').Village} Village */
/** @typedef {import('./village-base.js').Failure} Failure */

/**
 * Forschungsstufen 1 für alle ausbildbaren Truppen (Schlüssel sortiert).
 * @returns {Record<string, number>}
 */
function startResearch() {
  /** @type {Record<string, number>} */
  const research = {};
  for (const id of Object.keys(CONFIG.troops).sort()) {
    if (CONFIG.troops[id].trainable) research[id] = 1;
  }
  return research;
}

/**
 * Startdorf gemäss SPEC 5 (Positionen aus CONFIG.start.village).
 * @returns {Village}
 */
export function createStartVillage() {
  /** @type {Village} */
  const village = {
    version: VILLAGE_VERSION,
    townHallLevel: 1,
    gold: CONFIG.start.resources.gold,
    energy: CONFIG.start.resources.energy,
    buildings: [],
    research: startResearch(),
    nextBuildingId: 1,
  };
  for (const entry of CONFIG.start.village) {
    for (const [x, y] of entry.positions) {
      village.buildings.push({ id: village.nextBuildingId, type: entry.id, level: entry.level, x, y });
      village.nextBuildingId += 1;
    }
  }
  return village;
}

/**
 * Baut ein neues Gebäude für Gold (Baukosten). Mit x = null landet es im
 * Inventar und muss später mit move() oder autoPlace() platziert werden.
 * @param {Village} village
 * @param {string} type
 * @param {number | null} x
 * @param {number | null} y
 * @returns {{ok: true, village: Village, id: number} | Failure}
 */
export function placeNew(village, type, x, y) {
  const def = CONFIG.buildings[type];
  if (!def) return fail(`Unbekanntes Gebäude «${type}».`);
  if (x === null || y === null) {
    const check = canPlaceInventory(village, type);
    if (!check.ok) return check;
  } else {
    const check = canPlace(village, type, x, y);
    if (!check.ok) return check;
  }
  if (def.cost > village.gold) return fail('Nicht genug Gold.');
  const next = cloneVillage(village);
  const id = next.nextBuildingId;
  next.buildings.push({ id, type, level: 1, x: x ?? null, y: x === null ? null : y });
  next.nextBuildingId += 1;
  next.gold -= def.cost;
  return { ok: true, village: next, id };
}

/**
 * Limit-Prüfung ohne Position (für Gebäude ins Inventar).
 * @param {Village} village
 * @param {string} type
 * @returns {{ok: true} | Failure}
 */
function canPlaceInventory(village, type) {
  const allowed = limitsFor(village.townHallLevel).get(type) ?? 0;
  if (countOf(village, type) >= allowed) {
    return fail(`Limit erreicht: höchstens ${allowed}× ${CONFIG.buildings[type].name} bei Rathaus-Stufe ${village.townHallLevel}.`);
  }
  return { ok: true };
}

/**
 * Verschiebt (oder platziert aus dem Inventar) ein Gebäude, kostenlos.
 * @param {Village} village
 * @param {number} id
 * @param {number} x
 * @param {number} y
 * @returns {{ok: true, village: Village} | Failure}
 */
export function move(village, id, x, y) {
  const b = findBuilding(village, id);
  if (!b) return fail('Gebäude nicht gefunden.');
  const check = canPlace(village, b.type, x, y, id);
  if (!check.ok) return check;
  const next = cloneVillage(village);
  const target = /** @type {import('./village-base.js').Building} */ (findBuilding(next, id));
  target.x = x;
  target.y = y;
  return { ok: true, village: next };
}

/**
 * Stellt mehrere Gebäude auf einmal um (Layout speichern, Layout-KI).
 * Nicht genannte Gebäude bleiben, wo sie sind. Das Ergebnis muss als Ganzes
 * gültig sein: alles im Raster, keine Überlappung.
 * @param {Village} village
 * @param {Array<{id: number, x: number, y: number}>} positions
 * @returns {{ok: true, village: Village} | Failure}
 */
export function arrange(village, positions) {
  if (!Array.isArray(positions)) return fail('Ungültiges Layout.');
  const next = cloneVillage(village);
  const seen = new Set();
  for (const p of positions) {
    const b = findBuilding(next, p.id);
    if (!b) return fail('Gebäude nicht gefunden.');
    if (seen.has(p.id)) return fail('Gebäude doppelt im Layout.');
    seen.add(p.id);
    b.x = p.x;
    b.y = p.y;
  }
  const grid = new Array(GRID_SIZE * GRID_SIZE).fill(0);
  for (const b of next.buildings) {
    if (b.x === null || b.y === null) continue;
    const size = CONFIG.buildings[b.type].size;
    if (!insideGrid(b.x, b.y, size)) return fail(`${CONFIG.buildings[b.type].name} passt hier nicht aufs Feld.`);
    if (!areaFree(grid, b.x, b.y, size)) return fail('Im Layout überlappen sich Gebäude.');
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) grid[(b.y + dy) * GRID_SIZE + b.x + dx] = b.id;
    }
  }
  return { ok: true, village: next };
}

/**
 * Fügt Ressourcen hinzu und kappt an der Lagergrenze.
 * @param {Village} village
 * @param {number} gold
 * @param {number} energy
 * @returns {{ok: true, village: Village, lostGold: number, lostEnergy: number}}
 */
export function addResources(village, gold, energy) {
  const cap = storageCap(village);
  const next = cloneVillage(village);
  const rawGold = village.gold + gold;
  const rawEnergy = village.energy + energy;
  next.gold = Math.min(rawGold, cap.gold);
  next.energy = Math.min(rawEnergy, cap.energy);
  return {
    ok: true,
    village: next,
    lostGold: Math.max(0, rawGold - cap.gold),
    lostEnergy: Math.max(0, rawEnergy - cap.energy),
  };
}

/**
 * Sind alle Gebäude platziert? (UI-Regel «Bereit nur wenn alles platziert»;
 * Gebäude im Inventar haben x = null.)
 * @param {Village} village
 * @returns {boolean}
 */
export function allPlaced(village) {
  return village.buildings.every((b) => b.x !== null && b.y !== null);
}

/**
 * Setzt ein Gebäude deterministisch auf den ersten freien Platz,
 * spiralförmig (Ring für Ring, im Uhrzeigersinn ab oben links) um das
 * Rathaus. Gerechnet wird mit doppelten Koordinaten, damit Mittelpunkte
 * ganzzahlig bleiben.
 * @param {Village} village
 * @param {number} id
 * @returns {{ok: true, village: Village} | Failure}
 */
export function autoPlace(village, id) {
  const b = findBuilding(village, id);
  if (!b) return fail('Gebäude nicht gefunden.');
  const size = CONFIG.buildings[b.type].size;
  const hall = village.buildings.find((h) => h.type === 'rathaus' && h.x !== null && h.id !== id);
  const hallSize = CONFIG.buildings.rathaus.size;
  const cx2 = hall ? 2 * /** @type {number} */ (hall.x) + hallSize : GRID_SIZE;
  const cy2 = hall ? 2 * /** @type {number} */ (hall.y) + hallSize : GRID_SIZE;

  const grid = occupancy(village, id);
  /** @type {Array<{x: number, y: number, ring: number, pos: number}>} */
  const candidates = [];
  for (let y = 0; y + size <= GRID_SIZE; y++) {
    for (let x = 0; x + size <= GRID_SIZE; x++) {
      if (!insideGrid(x, y, size) || !areaFree(grid, x, y, size)) continue;
      const dx = 2 * x + size - cx2;
      const dy = 2 * y + size - cy2;
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      candidates.push({ x, y, ring, pos: perimeterPosition(dx, dy, ring) });
    }
  }
  if (candidates.length === 0) return fail('Kein freier Platz im Dorf.');
  candidates.sort((a, c) => a.ring - c.ring || a.pos - c.pos || a.y - c.y || a.x - c.x);
  const best = candidates[0];
  return move(village, id, best.x, best.y);
}

/**
 * Position auf dem Umfang eines Rings, im Uhrzeigersinn ab oben links.
 * @param {number} dx
 * @param {number} dy
 * @param {number} r Ring (max(|dx|, |dy|))
 * @returns {number}
 */
function perimeterPosition(dx, dy, r) {
  if (dy === -r) return dx + r; // oben, nach rechts
  if (dx === r) return 2 * r + (dy + r); // rechts, nach unten
  if (dy === r) return 4 * r + (r - dx); // unten, nach links
  return 6 * r + (r - dy); // links, nach oben
}
