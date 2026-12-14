/**
 * Geschosse und kurze Kampf-Effekte (Prompt 12/13): Kanonenkugeln, Pfeile,
 * Mörser- und Katapult-Bögen, Blitz, Flammen, Einschläge und die
 * Auslöse-Animationen der Fallen. Liest nur Zustand und Ereignisse.
 */
import { CONFIG } from '../config.js';
import { FP } from '../core/fixed.js';
import { depthKey, fieldToIso } from './iso.js';
import { artHeight } from './buildings/index.js';
import { TRAP_FX_MS, drawTrapFx } from './buildings/traps.js';
import { AIR_HEIGHT } from './placeholders.js';
import { MS_PER_TICK } from './scene-items.js';

/** Ebenen bei gleicher Tiefe: Gebäude vor Truppe vor Geschoss. */
export const LAYER = Object.freeze({ building: 1, troop: 2, shot: 3 });

/** @typedef {{depth: number, layer: number, draw: () => void}} DrawEntry */

/**
 * Geschosse der Verteidigung und der Truppen (Katapult) als Zeichen-Einträge,
 * interpoliert zwischen Abschuss und Einschlag.
 * @param {any} battle
 * @param {number} alpha
 * @param {Map<number, {x: number, y: number, air: boolean}>} pos
 * @param {DrawEntry[]} list
 * @param {CanvasRenderingContext2D} ctx
 */
export function collectShots(battle, alpha, pos, list, ctx) {
  const now = battle.tick + alpha;
  for (const p of battle.defenseProjectiles) {
    const b = battle.buildingById.get(p.from);
    if (!b) continue;
    const flight = Math.max(1, CONFIG.buildings[p.type].projectileTicks);
    const k = Math.min(1, Math.max(0, (now - (p.impactTick - flight)) / flight));
    const target = p.targetId !== null ? pos.get(p.targetId) : null;
    const tx = target ? target.x : p.x / FP;
    const ty = target ? target.y : p.y / FP;
    const th = target?.air ? AIR_HEIGHT : 4;
    const sx = b.x + b.size / 2;
    const sy = b.y + b.size / 2;
    const arc = p.type === 'moerser' ? 50 : 0;
    pushShot(list, ctx, sx, sy, artHeight(b.type, b.level), tx, ty, th, k, arc, p.type === 'moerser' ? 3 : 2);
  }
  const catapult = CONFIG.troops.katapult.projectileTicks;
  for (const p of battle.projectiles) {
    const from = pos.get(p.from);
    if (!from) continue;
    const k = Math.min(1, Math.max(0, (now - (p.impactTick - catapult)) / catapult));
    pushShot(list, ctx, from.x, from.y, 6, p.x / FP, p.y / FP, 4, k, 40, 3);
  }
}

/**
 * @param {DrawEntry[]} list
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} sx @param {number} sy @param {number} sh Start (Feld + Höhe)
 * @param {number} tx @param {number} ty @param {number} th Ziel
 * @param {number} k Fortschritt 0..1
 * @param {number} arc Bogenhöhe
 * @param {number} size Kunst-Pixel
 */
function pushShot(list, ctx, sx, sy, sh, tx, ty, th, k, arc, size) {
  const fx = sx + (tx - sx) * k;
  const fy = sy + (ty - sy) * k;
  const h = sh + (th - sh) * k + Math.sin(Math.PI * k) * arc;
  list.push({ depth: depthKey(fx, fy), layer: LAYER.shot, draw: () => {
    const p = fieldToIso(fx, fy, h);
    ctx.fillStyle = 'rgba(255, 200, 90, 0.35)';
    ctx.fillRect(Math.round(p.x - size), Math.round(p.y - size), size * 2, size * 2);
    ctx.fillStyle = '#2a2420';
    ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
    ctx.fillStyle = '#fff1b8';
    ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), 1, 1);
  } });
}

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

/**
 * Kurze Effekte aus den Ereignissen (Blitz, Flammen, Einschläge), über allem.
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} battle
 */
export function drawEffects(ctx, battle) {
  // Ereignisse sind nach Tick geordnet: nur das Ende der Liste ansehen
  for (let i = battle.events.length - 1; i >= 0; i--) {
    const e = battle.events[i];
    if (e.tick < battle.tick - 2) break;
    if (e.t === 'shoot' && e.flightTicks === 0) {
      const b = battle.buildingById.get(e.from);
      if (!b) continue;
      const a = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, artHeight(b.type, b.level));
      const t = fieldToIso(e.x / FP, e.y / FP, 6);
      ctx.strokeStyle = 'rgba(200, 190, 255, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo((a.x + t.x) / 2 + 3, (a.y + t.y) / 2 - 2);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    } else if (e.t === 'impact' && e.r > 0) {
      const p = fieldToIso(e.x / FP, e.y / FP);
      const r = (e.r / FP) * (CONFIG.view.iso.tileWidth / 2);
      ctx.fillStyle = 'rgba(255, 160, 60, 0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.t === 'flame') {
      const b = battle.buildingById.get(e.from);
      if (!b) continue;
      const c = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, 8);
      ctx.fillStyle = 'rgba(255, 120, 40, 0.45)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
