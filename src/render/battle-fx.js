/**
 * Zeichen-Ebenen und die Auslöse-Animationen der Fallen (Prompt 13).
 * Geschosse und alle übrigen Effekte stehen seit Prompt 14 in src/render/fx/.
 * Liest nur Zustand und Ereignisse.
 */
import { CONFIG } from '../config.js';
import { FP } from '../core/fixed.js';
import { depthKey, fieldToIso } from './iso.js';
import { TRAP_FX_MS, drawTrapFx } from './buildings/traps.js';
import { MS_PER_TICK } from './scene-items.js';

/** Ebenen bei gleicher Tiefe: Gebäude vor Truppe vor Geschoss. */
export const LAYER = Object.freeze({ building: 1, troop: 2, shot: 3 });

/** @typedef {{depth: number, layer: number, draw: () => void}} DrawEntry */

/**
 * Auslöse-Animationen der Fallen als Zeichen-Einträge (nach Tiefe sortiert).
 * @param {any} battle
 * @param {number} now Tick + alpha
 * @param {any[]} trapEvents aus scanRecent
 * @param {DrawEntry[]} list
 * @param {CanvasRenderingContext2D} ctx
 */
export function collectTrapFx(battle, now, trapEvents, list, ctx) {
  for (const e of trapEvents) {
    const b = battle.buildingById.get(e.id);
    if (!b) continue;
    const age = (now - e.tick) * MS_PER_TICK;
    if (e.phase === 'fuse') {
      const fuseMs = (e.explodeTick - e.tick) * MS_PER_TICK;
      if (age > fuseMs) continue;
    } else if (age > TRAP_FX_MS[/** @type {'bombe'} */ (e.type)]) continue;
    const g = fieldToIso(b.x + 0.5, b.y + 0.5);
    const r = e.r ? (e.r / FP) * (CONFIG.view.iso.tileWidth / 2) : 24;
    list.push({ depth: depthKey(b.x, b.y) + 0.4, layer: LAYER.shot,
      draw: () => drawTrapFx(ctx, e.type, e.phase, g.x, g.y, age, r) });
  }
}
