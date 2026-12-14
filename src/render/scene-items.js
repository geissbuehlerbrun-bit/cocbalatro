/**
 * Baut aus Kampf- bzw. Dorf-Zustand die Zeichen-Einträge für die Gebäude
 * (Prompt 13): Teamfarbe, Füllstand, Richtung des Aufbaus, Zeit seit dem
 * letzten Schuss, Mauer-Nachbarn (Autotiling), Schaden und Trümmer.
 * Liest nur, verändert nie die Logik.
 */
import { CONFIG } from '../config.js';
import { FP } from '../core/fixed.js';
import { BORDER } from '../core/grid.js';
import { ART } from './buildings/index.js';
import { armLevels } from './buildings/walls.js';
import { dirOf } from './buildings/common.js';
import { WALL_RUBBLE_MS } from './building-renderer.js';

/** Millisekunden pro Logik-Tick. */
export const MS_PER_TICK = 1000 / CONFIG.battle.ticksPerSecond;

/**
 * Arm-Stufen einer Mauer aus ihren Nachbarn.
 * @param {(x: number, y: number) => number} levelAt Stufe der Mauer auf dem Feld, 0 = keine
 * @param {number} x @param {number} y @param {number} level
 */
export function wallArms(levelAt, x, y, level) {
  return armLevels(level, { n: levelAt(x, y - 1), e: levelAt(x + 1, y), s: levelAt(x, y + 1), w: levelAt(x - 1, y) });
}

/**
 * Mauer-Schadensstufe: 0 heil, 1 Risse (< 50 %), 2 fehlende Steine (< 25 %).
 * @param {number} hp @param {number} max
 */
export function wallDamage(hp, max) {
  return hp * 4 < max ? 2 : hp * 2 < max ? 1 : 0;
}

/**
 * Richtung (0..7) vom Gebäude zum Ziel, im Bild gemessen.
 * @param {{x: number, y: number, size: number}} b @param {{x: number, y: number}} t Feld
 */
export function dirToward(b, t) {
  const dx = t.x - (b.x + b.size / 2);
  const dy = t.y - (b.y + b.size / 2);
  return dirOf((dx - dy) * 16, (dx + dy) * 8);
}

/**
 * Ereignisse der letzten Zeit: letzter Schuss je Gebäude, zerstörte Mauern, Fallen.
 * @param {any} battle
 * @param {number} windowTicks
 */
export function scanRecent(battle, windowTicks) {
  /** @type {Map<number, number>} */
  const shots = new Map();
  /** @type {Map<number, number>} */
  const destroyed = new Map();
  /** @type {any[]} */
  const traps = [];
  for (let i = battle.events.length - 1; i >= 0; i--) {
    const e = battle.events[i];
    if (e.tick < battle.tick - windowTicks) break;
    if ((e.t === 'shoot' || e.t === 'flame') && !shots.has(e.from)) shots.set(e.from, e.tick);
    else if (e.t === 'destroyed') destroyed.set(e.id, e.tick);
    else if (e.t === 'trap') traps.push(e);
  }
  return { shots, destroyed, traps };
}

/**
 * Zeichen-Einträge für alle sichtbaren Gebäude eines Kampfs.
 * @param {any} battle
 * @param {number} now Tick + alpha
 * @param {ReturnType<typeof scanRecent>} recent
 * @param {Map<number, {x: number, y: number}>} pos Truppen-Positionen (Feld)
 * @param {Map<number, number>} dirs letzte Richtung je Gebäude (wird fortgeschrieben)
 * @param {number} t ms
 * @param {import('./palette.js').TeamColor} [team] Bannerfarbe des Verteidigers
 * @returns {import('./building-renderer.js').ArtItem[]}
 */
export function battleItems(battle, now, recent, pos, dirs, t, team) {
  /** @type {Map<string, number>} */
  const walls = new Map();
  for (const b of battle.buildings) if (b.isWall && b.alive) walls.set(`${b.x},${b.y}`, b.level);
  const levelAt = (/** @type {number} */ x, /** @type {number} */ y) => walls.get(`${x},${y}`) ?? 0;
  /** @type {import('./building-renderer.js').ArtItem[]} */
  const items = [];
  for (const b of battle.buildings) {
    if (b.isTrap) continue; // Fallen: nur als Auslöse-Animation
    if (b.hidden && !b.revealed) continue; // Blitzturm: für den Angreifer unsichtbar
    const def = CONFIG.buildings[b.type];
    const base = { id: b.id, type: b.type, level: b.level, x: b.x, y: b.y, size: b.size };
    if (b.isWall) {
      if (b.alive) {
        items.push({ ...base, arms: wallArms(levelAt, b.x, b.y, b.level), dmg: wallDamage(b.hp100, b.maxHp100) });
      } else {
        const at = recent.destroyed.get(b.id);
        const ms = at === undefined ? Infinity : (now - at) * MS_PER_TICK;
        if (ms < WALL_RUBBLE_MS) items.push({ ...base, rubbleMs: ms });
      }
      continue;
    }
    if (!b.alive) {
      items.push({ ...base, ruin: true });
      continue;
    }
    const art = ART[b.type];
    let dir = dirs.get(b.id) ?? 1;
    if (art?.turret) {
      const target = b.targetId !== null ? pos.get(b.targetId) : undefined;
      if (target) dir = dirToward(b, target);
      else if (b.type === 'luftabwehr') dir = Math.floor(t / 700 + b.id) % 8;
      dirs.set(b.id, dir);
    }
    const shot = recent.shots.get(b.id);
    items.push({
      ...base,
      team: def.kobold ? 'kobold' : team ?? 'rot',
      // Beute geht mit dem Schaden verloren: Füllstand folgt den HP
      fill: art?.fill ? Math.round((4 * b.hp100) / b.maxHp100) : 0,
      dir,
      shotMs: shot === undefined ? Infinity : (now - shot) * MS_PER_TICK,
    });
  }
  return items;
}

/**
 * Zeichen-Einträge für ein Dorf in der Bauphase (Besitzer-Ansicht: Fallen und
 * versteckter Blitzturm halbtransparent).
 * @param {{buildings: Array<{id: number, type: string, level: number, x: number | null, y: number | null}>}} village
 * @param {{team?: import('./palette.js').TeamColor, fill?: (b: any) => number, t?: number}} [opts]
 * @returns {import('./building-renderer.js').ArtItem[]}
 */
export function villageItems(village, opts = {}) {
  const placed = village.buildings.filter((b) => b.x !== null && b.y !== null);
  /** @type {Map<string, number>} */
  const walls = new Map();
  for (const b of placed) if (b.type === 'mauer') walls.set(`${b.x},${b.y}`, b.level);
  const levelAt = (/** @type {number} */ x, /** @type {number} */ y) => walls.get(`${x},${y}`) ?? 0;
  return placed.map((b) => {
    const def = CONFIG.buildings[b.type];
    const x = /** @type {number} */ (b.x);
    const y = /** @type {number} */ (b.y);
    /** @type {import('./building-renderer.js').ArtItem} */
    const item = { id: b.id, type: b.type, level: b.level, x: x + BORDER, y: y + BORDER, size: def.size,
      team: def.kobold ? 'kobold' : opts.team ?? 'blau', fill: opts.fill ? opts.fill(b) : 3,
      dir: b.type === 'luftabwehr' ? Math.floor((opts.t ?? 0) / 700 + b.id) % 8 : 1 };
    if (b.type === 'mauer') item.arms = wallArms(levelAt, x, y, b.level);
    if (def.category === 'trap') item.alpha = 0.55;
    if (def.hidden) item.alpha = 0.5;
    return item;
  });
}

/** Feld-Koordinaten (FP) eines Ereignisses in Feldern. @param {{x: number, y: number}} e */
export function eventField(e) {
  return { x: e.x / FP, y: e.y / FP };
}
