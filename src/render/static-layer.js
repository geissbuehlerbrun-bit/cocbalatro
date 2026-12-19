/**
 * Statische Ebene (Prompt 25): Boden, rote Zone und die festen Teile aller
 * Gebäude (Schatten + Grundbild, Ruinen, heile und beschädigte Mauern) in
 * EINEM Offscreen-Canvas pro Zoom-Stufe. Pro Bild wird davon nur der
 * sichtbare Ausschnitt kopiert.
 *
 * Neu gezeichnet wird nur, was sich ändert: Jedes Gebäude hat einen
 * Schlüssel (Typ, Stufe, Füllstand, Mauer-Arme, Schaden, Ruine). Ändert er
 * sich, wird nur das Rechteck dieses Gebäudes neu aufgebaut (Boden darunter,
 * rote Zone, alle festen Gebäude im Rechteck in Tiefen-Reihenfolge). Ganz neu
 * nur bei neuer Zoom-Stufe oder wenn die rote Zone an-/ausgeht.
 */
import { CONFIG } from '../config.js';
import { FIELD_SIZE, cellIndex } from '../core/grid.js';
import { depthKey, diamondPath, fieldToIso } from './iso.js';
import { makeCanvas } from './sprites.js';
import { artBox } from './buildings/index.js';
import { DRAW_STATS } from './draw-stats.js';
import { onArtResChange, smoothFor } from './art-res.js';

/** Hintergrund ausserhalb des Bodens (dunkler Wald). */
export const BACKGROUND = '#1f2a16';
/** Deckkraft der (nicht mehr pulsierenden) roten Zone. */
const RED_ALPHA = 0.82;

/**
 * @typedef {import('./building-renderer.js').ArtItem} ArtItem
 * @typedef {{x: number, y: number, w: number, h: number}} Rect
 * @typedef {{item: ArtItem, key: string, rect: Rect, depth: number}} StaticEntry
 */

/**
 * Gehört das Gebäude (mit seinen festen Teilen) in die statische Ebene?
 * @param {ArtItem} it
 * @returns {boolean}
 */
export function isStaticItem(it) {
  return it.alpha === undefined && it.rubbleMs === undefined && CONFIG.buildings[it.type].category !== 'trap';
}

/**
 * Schlüssel der festen Teile: ändert er sich, muss neu gezeichnet werden.
 * @param {ArtItem} it
 * @param {boolean} glow Leucht-Effekte an (Mauer-Runen)
 * @returns {string}
 */
function staticKey(it, glow) {
  if (it.ruin) return 'r';
  if (it.type === 'mauer') {
    const a = it.arms ?? { n: 0, e: 0, s: 0, w: 0 };
    return `${it.level}${a.n}${a.e}${a.s}${a.w}${it.dmg ?? 0}${glow ? 'g' : ''}`; // Runen nur mit Leuchten
  }
  return `${it.level}${it.team}${it.fill ?? 0}`;
}

/**
 * Welt-Rechteck, das Schatten und Grundbild eines Gebäudes abdeckt.
 * @param {ArtItem} it
 * @returns {Rect}
 */
export function itemRect(it) {
  const box = artBox(it.type);
  const g = fieldToIso(it.x + it.size / 2, it.y + it.size / 2);
  const sw = it.size * 30;
  const left = Math.min(g.x - box.gx, g.x - sw / 2 + 3);
  const right = Math.max(g.x - box.gx + box.w, g.x + sw / 2 + 3);
  const top = g.y - box.gy;
  const bottom = Math.max(top + box.h, g.y + it.size * 7.5 + 2);
  return { x: Math.floor(left) - 2, y: Math.floor(top) - 2, w: Math.ceil(right - left) + 4, h: Math.ceil(bottom - top) + 4 };
}

/**
 * Überschneiden sich zwei Rechtecke?
 * @param {Rect} a @param {Rect} b
 */
export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export class StaticLayer {
  /**
   * @param {import('./ground.js').GroundLayer} ground
   * @param {import('./building-renderer.js').BuildingArtist} artist
   */
  constructor(ground, artist) {
    this.ground = ground;
    this.artist = artist;
    /** @type {OffscreenCanvas | HTMLCanvasElement | null} */
    this.canvas = null;
    /** @type {CanvasRenderingContext2D | null} */
    this.ctx = null;
    /** @type {OffscreenCanvas | HTMLCanvasElement | null} Boden-Canvas, aus dem gebaut wurde */
    this.groundCanvas = null;
    /** @type {boolean[] | null} rote Zone (null = keine) */
    this.mask = null;
    /** @type {Map<number, StaticEntry>} */
    this.entries = new Map();
    /** @type {StaticEntry[]} nach Tiefe sortiert */
    this.sorted = [];
    /** @type {any} Muster der roten Zone (pro Canvas) */
    this.hatch = null;
    /** @type {Path2D | null} */
    this.redPath = null;
    /** @type {boolean[] | null} */
    this.redPathMask = null;
    /** Anzahl Neuaufbauten (ganz / Teilstücke), für Tests und Messung */
    this.fullBuilds = 0;
    this.partialBuilds = 0;
    // neue Grafik-Auflösung: beim nächsten Bild ganz neu aufbauen
    onArtResChange(() => { this.canvas = null; this.entries.clear(); this.sorted = []; });
  }

  /**
   * Auf den aktuellen Stand bringen.
   * @param {number} zoom Kamera-Zoom
   * @param {ArtItem[]} items alle Gebäude-Einträge dieses Bilds
   * @param {boolean[] | null} mask Absetz-Maske für die rote Zone, null = keine
   * @param {number} t ms
   */
  update(zoom, items, mask, t) {
    this.ground.ensure(zoom);
    const full = !this.canvas || this.groundCanvas !== this.ground.canvas || this.mask !== mask;
    /** @type {Rect[]} */
    const dirty = [];
    /** @type {Set<number>} */
    const present = new Set();
    let changedSet = false;
    for (const it of items) {
      if (!isStaticItem(it)) continue;
      present.add(it.id);
      const key = staticKey(it, this.artist.glow);
      const old = this.entries.get(it.id);
      if (old && old.key === key) {
        old.item = it;
        continue;
      }
      const rect = itemRect(it);
      if (old) {
        // im selben Objekt ändern: die sortierte Liste zeigt auf dieses Objekt
        // (ein neues Objekt liesse dort das alte Bild stehen → Ruine malte
        // wieder das heile Gebäude)
        dirty.push(old.rect, rect);
        old.item = it;
        old.key = key;
        old.rect = rect;
        continue;
      }
      const entry = { item: it, key, rect, depth: depthKey(it.x, it.y, it.size) };
      changedSet = true;
      dirty.push(rect);
      this.entries.set(it.id, entry);
    }
    for (const [id, e] of this.entries) {
      if (present.has(id)) continue;
      dirty.push(e.rect);
      this.entries.delete(id);
      changedSet = true;
    }
    if (changedSet || full) {
      this.sorted = [...this.entries.values()].sort((a, b) => a.depth - b.depth || a.item.id - b.item.id);
    }
    if (full) this.rebuild(mask, t);
    else if (dirty.length > 0) this.repaint(dirty, t);
  }

  /** @param {boolean[] | null} mask @param {number} t */
  rebuild(mask, t) {
    const g = this.ground;
    const stage = g.stage;
    if (!this.canvas || this.canvas.width !== g.canvas?.width || this.canvas.height !== g.canvas?.height) {
      const made = makeCanvas(g.w * stage, g.h * stage);
      this.canvas = made.canvas;
      this.ctx = made.ctx;
      this.hatch = null;
    }
    this.groundCanvas = g.canvas;
    this.mask = mask;
    this.fullBuilds += 1;
    DRAW_STATS.staticRebuilds += 1;
    this.paint(null, t);
  }

  /** @param {Rect[]} rects @param {number} t */
  repaint(rects, t) {
    this.partialBuilds += 1;
    DRAW_STATS.staticRebuilds += 1;
    this.paint(rects, t);
  }

  /**
   * Malt alles oder nur die Rechtecke neu.
   * @param {Rect[] | null} rects
   * @param {number} t
   */
  paint(rects, t) {
    const ctx = /** @type {CanvasRenderingContext2D} */ (this.ctx);
    const g = this.ground;
    const stage = g.stage;
    ctx.save();
    ctx.setTransform(stage, 0, 0, stage, g.ox * stage, g.oy * stage);
    smoothFor(ctx);
    if (rects) {
      ctx.beginPath();
      for (const r of rects) ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
    }
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(-g.ox, -g.oy, g.w, g.h);
    if (rects) {
      for (const r of rects) {
        // nur das Stück Boden unter dem Rechteck kopieren
        const sx = Math.max(0, Math.floor((r.x + g.ox) * stage));
        const sy = Math.max(0, Math.floor((r.y + g.oy) * stage));
        const sw = Math.min(g.w * stage - sx, Math.ceil(r.w * stage) + 2);
        const sh = Math.min(g.h * stage - sy, Math.ceil(r.h * stage) + 2);
        if (sw > 0 && sh > 0) ctx.drawImage(/** @type {any} */ (g.canvas), sx, sy, sw, sh, sx / stage - g.ox, sy / stage - g.oy, sw / stage, sh / stage);
      }
    } else {
      ctx.drawImage(/** @type {any} */ (g.canvas), -g.ox, -g.oy, g.w, g.h);
    }
    if (this.mask) this.paintRedZone(ctx, this.mask);
    for (const e of this.sorted) {
      if (rects && !rects.some((r) => overlaps(r, e.rect))) continue;
      this.artist.draw(ctx, e.item, t, 'static');
    }
    ctx.restore();
  }

  /**
   * Rote Zone (schraffiert) in die Ebene malen.
   * @param {CanvasRenderingContext2D} ctx @param {boolean[]} mask
   */
  paintRedZone(ctx, mask) {
    if (this.redPathMask !== mask) {
      const path = new Path2D();
      for (let cy = 0; cy < FIELD_SIZE; cy++) {
        for (let cx = 0; cx < FIELD_SIZE; cx++) if (!mask[cellIndex(cx, cy)]) diamondPath(path, cx, cy);
      }
      this.redPath = path;
      this.redPathMask = mask;
    }
    if (!this.hatch) this.hatch = this.ground.hatchPattern(ctx);
    ctx.save();
    ctx.globalAlpha = RED_ALPHA;
    ctx.fillStyle = this.hatch;
    ctx.fill(/** @type {Path2D} */ (this.redPath));
    ctx.restore();
  }

  /**
   * Deckt die Ebene das ganze Welt-Rechteck (dann braucht es keinen Hintergrund)?
   * @param {Rect} view
   * @returns {boolean}
   */
  covers(view) {
    const g = this.ground;
    return Boolean(this.canvas) && view.x >= -g.ox && view.y >= -g.oy
      && view.x + view.w <= g.w - g.ox && view.y + view.h <= g.h - g.oy;
  }

  /**
   * Sichtbaren Ausschnitt in die Szene kopieren (ctx mit Kamera-Transform).
   * @param {CanvasRenderingContext2D} ctx
   * @param {Rect} view sichtbares Welt-Rechteck
   */
  draw(ctx, view) {
    if (!this.canvas) return;
    const g = this.ground;
    const s = g.stage;
    const x0 = Math.max(-g.ox, Math.floor(view.x) - 1);
    const y0 = Math.max(-g.oy, Math.floor(view.y) - 1);
    const x1 = Math.min(g.w - g.ox, Math.ceil(view.x + view.w) + 1);
    const y1 = Math.min(g.h - g.oy, Math.ceil(view.y + view.h) + 1);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.drawImage(/** @type {any} */ (this.canvas), (x0 + g.ox) * s, (y0 + g.oy) * s, (x1 - x0) * s, (y1 - y0) * s,
      x0, y0, x1 - x0, y1 - y0);
  }
}
