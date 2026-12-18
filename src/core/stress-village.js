/**
 * Testdorf für Messungen und den Stresstest (Prompt 25): Rathaus 5, alle
 * Limits ausgeschöpft (75 Mauern), alle Gebäude auf ihrer Maximalstufe
 * (höchstens 6), angeordnet mit dem KI-Layout «kern». Deterministisch.
 */
import { CONFIG } from '../config.js';
import { planLayout } from './ai/layout.js';
import { Rng } from './rng.js';
import { arrange, autoPlace, createStartVillage, placeNew } from './village.js';

/**
 * Volles Dorf auf Rathaus-Stufe 5 (ohne Layout, wie früher in tools/lib).
 * @returns {import('./village-base.js').Village}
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

/**
 * Stresstest-Dorf: voll ausgebaut und mit dem KI-Layout angeordnet
 * (Mauerringe statt Einzelmauern); fällt auf das einfache Dorf zurück,
 * falls das Layout nicht passt.
 * @returns {import('./village-base.js').Village}
 */
export function stressVillage() {
  const v = fullTownHall5Village();
  const r = arrange(v, planLayout(v, 'kern', new Rng(25)));
  return r.ok ? r.village : v;
}

/** Stresstest-Armee (Prompt 25): 70 Krieger, ein Golem, sechs Heiler. */
export const STRESS_ARMY = Object.freeze({ troops: Object.freeze({ krieger: 70, steingolem: 1, heiler: 6 }) });

/**
 * Kampf-Parameter des Stresstests (PvP-Länge, feste Saat).
 * @returns {import('./battle.js').BattleParams}
 */
export function stressParams() {
  return {
    defenderVillage: stressVillage(), attackerArmy: { troops: { ...STRESS_ARMY.troops } },
    // volle Forschung: die Armee hält länger durch (mehr gleichzeitige Truppen)
    attackerResearch: Object.fromEntries(Object.keys(STRESS_ARMY.troops).map((t) => [t, CONFIG.research.maxLevel])),
    seed: 25, mode: 'pvp', durationSeconds: CONFIG.timers.pvp,
  };
}

/**
 * Absetz-Plan: Krieger reihum an allen vier Rändern (je ein Feld pro Tick
 * und Rand), der Golem vorne links, die Heiler hinter den Kriegern.
 * @param {{deployMask: () => boolean[]}} grid
 * @param {number} fieldSize Feldbreite in Zellen
 * @returns {Array<{tick: number, type: string, cellX: number, cellY: number}>}
 */
export function stressDeployPlan(grid, fieldSize) {
  const mask = grid.deployMask();
  const free = (/** @type {number} */ x, /** @type {number} */ y) => mask[y * fieldSize + x];
  /** @type {Array<Array<[number, number]>>} je Rand die freien Felder der äussersten Reihe */
  const sides = [[], [], [], []];
  for (let i = 0; i < fieldSize; i++) {
    for (const [side, x, y] of /** @type {Array<[number, number, number]>} */ ([[0, i, 1], [1, fieldSize - 2, i], [2, i, fieldSize - 2], [3, 1, i]])) {
      if (free(x, y)) sides[side].push([x, y]);
    }
  }
  /** @type {Array<{tick: number, type: string, cellX: number, cellY: number}>} */
  const plan = [];
  const at = (/** @type {number} */ side, /** @type {number} */ k) => {
    const list = sides[side];
    return list[Math.floor((k * list.length) / 18 + list.length / 36) % list.length];
  };
  plan.push({ tick: 0, type: 'steingolem', cellX: at(0, 9)[0], cellY: at(0, 9)[1] });
  for (let n = 0; n < STRESS_ARMY.troops.krieger; n++) {
    const [x, y] = at(n % 4, Math.floor(n / 4));
    plan.push({ tick: Math.floor(n / 4), type: 'krieger', cellX: x, cellY: y });
  }
  for (let n = 0; n < STRESS_ARMY.troops.heiler; n++) {
    const [x, y] = at(n % 4, 4 + n * 2);
    plan.push({ tick: 25 + n, type: 'heiler', cellX: x, cellY: y });
  }
  return plan;
}
