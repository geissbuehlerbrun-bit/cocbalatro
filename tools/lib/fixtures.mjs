/**
 * Testdörfer und -armeen für Node-Tests und Messungen.
 */
import { CONFIG } from '../../src/config.js';
import { autoPlace, createStartVillage, placeNew } from '../../src/core/village.js';

/**
 * Volles Dorf auf Rathaus-Stufe 5: alle Limits ausgeschöpft, alle Gebäude
 * auf ihrer Maximalstufe, deterministisch um das Rathaus platziert.
 * @returns {import('../../src/core/village-base.js').Village}
 */
export function fullTownHall5Village() {
  let v = createStartVillage();
  v = {
    ...v,
    townHallLevel: 5,
    gold: 1e9,
    buildings: v.buildings.map((b) => ({ ...b, level: b.type === 'rathaus' ? 5 : b.level })),
  };
  for (const type of Object.keys(CONFIG.limits).sort()) {
    const allowed = CONFIG.limits[type][4];
    let count = v.buildings.filter((b) => b.type === type).length;
    while (count < allowed) {
      const placed = placeNew(v, type, null, null);
      if (!placed.ok) throw new Error(placed.reason);
      const auto = autoPlace(placed.village, placed.id);
      if (!auto.ok) throw new Error(`${type}: ${auto.reason}`);
      v = auto.village;
      count += 1;
    }
  }
  const maxFor = (/** @type {string} */ type) => Math.min(6, CONFIG.buildings[type].maxLevel);
  return { ...v, gold: 0, buildings: v.buildings.map((b) => ({ ...b, level: maxFor(b.type) })) };
}

/** Armee mit genau 70 Plätzen, gemischt. */
export const ARMY_70 = Object.freeze({
  troops: Object.freeze({
    krieger: 20, bogenschuetze: 14, magier: 4, steingolem: 1, heiler: 1, pluenderer: 3,
  }),
});
