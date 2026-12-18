/**
 * Testdörfer und -armeen für Node-Tests und Messungen.
 */

export { fullTownHall5Village } from '../../src/core/stress-village.js';

/** Armee mit genau 70 Plätzen, gemischt. */
export const ARMY_70 = Object.freeze({
  troops: Object.freeze({
    krieger: 20, bogenschuetze: 14, magier: 4, steingolem: 1, heiler: 1, pluenderer: 3,
  }),
});
