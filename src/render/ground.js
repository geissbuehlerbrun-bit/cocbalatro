/**
 * Boden der Iso-Ansicht (Prompt 12): Gras mit 4 Varianten (aus dem Seed),
 * etwas Erde und Steine, dunklerer Rand um das 26 × 26-Dorf, dahinter Wald
 * und Felsen als Deko. Alles wird einmal pro Zoom-Stufe in ein grosses
 * Canvas gezeichnet und danach nur noch kopiert.
 *
 * Dazu die Überlagerungen: rote Zone (Felder ausserhalb der Absetz-Maske,
 * schraffiert, pulsierend) und das Bau-Raster mit grün/roter Vorschau.
 */
import { CONFIG } from '../config.js';
import { BORDER, FIELD_SIZE, cellIndex } from '../core/grid.js';
import { TILE_H, TILE_W, diamondPath, fieldToIso } from './iso.js';
import { makeCanvas, zoomStage } from './sprites.js';

const DECOR = CONFIG.view.groundDecorTiles;
/** Platz über dem obersten Feld für Baumkronen (Kunst-Pixel). */
const TOP_MARGIN = 48;
/** Warme Palette (HD-2D): sattes Gras, Erde, Stein, Wald. */
const PAL = Object.freeze({
  grass: ['#6f9a3c', '#76a141', '#6a9439', '#7aa446'],
  grassLight: '#93bb57',
  grassDark: '#577d2d',
  rim: ['#566f2f', '#5b7533', '#52692c', '#5d7735'],
  forest: ['#3f5a2a', '#435f2c', '#3b5527', '#466330'],
  dirt: '#8b6a3e',
  dirtDark: '#6e5230',
  stone: '#a59d8c',
  stoneDark: '#77705f',
  trunk: '#5a3b22',
  leaf: ['#2f5a2c', '#37672f', '#2a5028'],
  leafLight: '#4f8a3d',
  rock: '#8a8376',
  rockLight: '#b3ab98',
  hatch: 'rgba(240, 70, 50, 0.9)',
});

/**
 * Ganzzahliger Hash für Varianten (deterministisch aus Seed und Feld).
 * @param {number} x @param {number} y @param {number} seed
 */
function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** @param {number} fx @param {number} fy */
function inVillage(fx, fy) {
  return fx >= BORDER && fy >= BORDER && fx < FIELD_SIZE - BORDER && fy < FIELD_SIZE - BORDER;
}

/** @param {number} fx @param {number} fy */
function inField(fx, fy) {
  return fx >= 0 && fy >= 0 && fx < FIELD_SIZE && fy < FIELD_SIZE;
}

export class GroundLayer {
  /** @param {number} seed */
  constructor(seed = 1) {
    this.seed = seed;
    this.stage = 0;
    /** @type {OffscreenCanvas | HTMLCanvasElement | null} */
    this.canvas = null;
    const span = FIELD_SIZE + 2 * DECOR;
    /** Grösse und Ursprung in Kunst-Pixeln (Welt bei Zoom 1) */
    this.w = span * TILE_W;
    this.h = span * TILE_H + TOP_MARGIN;
    // Feld (−DECOR, FIELD + DECOR) liegt ganz links: x = −(FIELD + 2·DECOR)·16
    this.ox = span * (TILE_W / 2);
    this.oy = 2 * DECOR * (TILE_H / 2) + TOP_MARGIN;
    /** @type {Path2D | null} */
    this.redZone = null;
    /** @type {boolean[] | null} */
    this.redMask = null;
    /** @type {CanvasPattern | null} */
    this.hatch = null;
    this.rebuilds = 0;
  }

  /**
   * Neu zeichnen, falls sich die Zoom-Stufe geändert hat.
   * @param {number} zoom
   */
  ensure(zoom) {
    const stage = zoomStage(zoom);
    if (this.canvas && stage === this.stage) return;
    this.stage = stage;
    const { canvas, ctx } = makeCanvas(this.w * stage, this.h * stage);
    ctx.scale(stage, stage);
    ctx.translate(this.ox, this.oy);
    this.paint(ctx);
    this.canvas = canvas;
    this.rebuilds += 1;
  }

  /**
   * Boden zeichnen (ctx in Welt-Koordinaten mit Kamera).
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} zoom
   */
  draw(ctx, zoom) {
    this.ensure(zoom);
    if (this.canvas) ctx.drawImage(this.canvas, -this.ox, -this.oy, this.w, this.h);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  paint(ctx) {
    const lo = -DECOR;
    const hi = FIELD_SIZE + DECOR;
    // Kacheln von hinten nach vorne
    for (let s = 2 * lo; s <= 2 * hi; s++) {
      for (let fx = lo; fx < hi; fx++) {
        const fy = s - fx;
        if (fy < lo || fy >= hi) continue;
        this.tile(ctx, fx, fy);
      }
    }
    // Weicher Schatten des Waldrands aufs Feld
    ctx.save();
    ctx.beginPath();
    diamondPath(ctx, 0, 0, FIELD_SIZE);
    ctx.clip();
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(30, 24, 10, 0.18)';
    ctx.beginPath();
    diamondPath(ctx, 0, 0, FIELD_SIZE);
    ctx.stroke();
    ctx.restore();
    // Deko (Bäume, Felsen) von hinten nach vorne
    for (let s = 2 * lo; s <= 2 * hi; s++) {
      for (let fx = lo; fx < hi; fx++) {
        const fy = s - fx;
        if (fy < lo || fy >= hi || inField(fx, fy)) continue;
        this.decor(ctx, fx, fy);
      }
    }
  }

  /**
   * Eine Bodenkachel mit Details.
   * @param {CanvasRenderingContext2D} ctx @param {number} fx @param {number} fy
   */
  tile(ctx, fx, fy) {
    const h = hash(fx, fy, this.seed);
    const v = h & 3;
    const field = inField(fx, fy);
    const color = !field ? PAL.forest[v] : inVillage(fx, fy) ? PAL.grass[v] : PAL.rim[v];
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    diamondPath(ctx, fx, fy);
    ctx.fill();
    ctx.stroke();
    const c = fieldToIso(fx + 0.5, fy + 0.5);
    // Grashalme als einzelne Pixel
    const blades = 3 + ((h >>> 4) & 3);
    for (let i = 0; i < blades; i++) {
      const r = hash(fx * 7 + i, fy * 13 - i, this.seed);
      const px = Math.round(c.x + ((r & 15) - 7.5) * 1.3);
      const py = Math.round(c.y + (((r >>> 4) & 7) - 3.5) * 1.1);
      ctx.fillStyle = (r >>> 8) & 1 ? PAL.grassLight : PAL.grassDark;
      ctx.fillRect(px, py, 1, (r >>> 9) & 1 ? 2 : 1);
    }
    if (!field) return;
    const roll = (h >>> 8) % 100;
    if (roll < 7) {
      // Erdfleck
      ctx.fillStyle = PAL.dirt;
      ctx.beginPath();
      ctx.ellipse(Math.round(c.x), Math.round(c.y), 6, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.dirtDark;
      ctx.fillRect(Math.round(c.x) - 2, Math.round(c.y), 2, 1);
      ctx.fillRect(Math.round(c.x) + 2, Math.round(c.y) - 1, 1, 1);
    } else if (roll < 11) {
      // Steinchen
      const sx = Math.round(c.x + ((h >>> 16) & 7) - 4);
      const sy = Math.round(c.y + ((h >>> 20) & 3) - 2);
      ctx.fillStyle = PAL.stoneDark;
      ctx.fillRect(sx, sy + 1, 4, 2);
      ctx.fillStyle = PAL.stone;
      ctx.fillRect(sx, sy, 3, 2);
    }
  }

  /**
   * Deko ausserhalb des Felds: hinten hohe Bäume, vorne niedrige Büsche und
   * Felsen (sonst verdecken sie das Feld).
   * @param {CanvasRenderingContext2D} ctx @param {number} fx @param {number} fy
   */
  decor(ctx, fx, fy) {
    const h = hash(fx + 101, fy - 77, this.seed);
    const front = fx >= FIELD_SIZE || fy >= FIELD_SIZE;
    const roll = h % 100;
    const c = fieldToIso(fx + 0.5, fy + 0.5);
    const x = Math.round(c.x + ((h >>> 8) & 7) - 3.5);
    const y = Math.round(c.y + ((h >>> 12) & 3) - 1.5);
    if (!front && roll < 70) this.tree(ctx, x, y, 14 + ((h >>> 16) & 7), h);
    else if (roll < (front ? 30 : 85)) this.rock(ctx, x, y, 4 + ((h >>> 18) & 3));
    else if (roll < (front ? 60 : 100)) this.bush(ctx, x, y);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x @param {number} y Fusspunkt
   * @param {number} height Kronenhöhe
   * @param {number} h Hash
   */
  tree(ctx, x, y, height, h) {
    ctx.fillStyle = 'rgba(20, 18, 8, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.trunk;
    ctx.fillRect(x - 1, y - 6, 3, 6);
    const leaf = PAL.leaf[h % PAL.leaf.length];
    for (let i = 0; i < 3; i++) {
      const w = 9 - i * 2.5;
      const top = y - 6 - (i + 1) * (height / 3);
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.moveTo(x - w, y - 6 - i * (height / 3));
      ctx.lineTo(x + 0.5, top);
      ctx.lineTo(x + w + 1, y - 6 - i * (height / 3));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PAL.leafLight;
      ctx.fillRect(Math.round(x - w / 2), Math.round(top + height / 6), 2, 1);
    }
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r */
  rock(ctx, x, y, r) {
    ctx.fillStyle = 'rgba(20, 18, 8, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 1, r + 2, r / 2 + 1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.rock;
    ctx.fillRect(x - r, y - r, 2 * r, r + 1);
    ctx.fillStyle = PAL.rockLight;
    ctx.fillRect(x - r, y - r, r, 2);
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y */
  bush(ctx, x, y) {
    ctx.fillStyle = PAL.leaf[1];
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.leafLight;
    ctx.fillRect(x - 2, y - 4, 2, 1);
  }

  /**
   * Rote Zone: Felder ausserhalb der Absetz-Maske (schraffiert, pulsierend).
   * Der Pfad wird nur neu gebaut, wenn sich die Maske ändert.
   * @param {CanvasRenderingContext2D} ctx in Welt-Koordinaten
   * @param {boolean[]} mask
   * @param {number} timeMs
   * @param {number} [flash] 0..1 rotes Aufblinken (Tipp in die Zone)
   */
  drawRedZone(ctx, mask, timeMs, flash = 0) {
    if (mask !== this.redMask) {
      const path = new Path2D();
      for (let cy = 0; cy < FIELD_SIZE; cy++) {
        for (let cx = 0; cx < FIELD_SIZE; cx++) if (!mask[cellIndex(cx, cy)]) diamondPath(path, cx, cy);
      }
      this.redZone = path;
      this.redMask = mask;
    }
    if (!this.hatch) this.hatch = this.hatchPattern(ctx);
    if (!this.redZone || !this.hatch) return;
    ctx.save();
    ctx.globalAlpha = 0.7 + 0.25 * Math.sin(timeMs / 380);
    ctx.fillStyle = this.hatch;
    ctx.fill(this.redZone);
    if (flash > 0) {
      ctx.globalAlpha = 0.55 * flash;
      ctx.fillStyle = '#ff2a1a';
      ctx.fill(this.redZone);
    }
    ctx.restore();
  }

  /**
   * Schraffur-Muster der roten Zone für einen Zeichen-Kontext.
   * @param {CanvasRenderingContext2D} ctx
   * @returns {CanvasPattern | null}
   */
  hatchPattern(ctx) {
    const { canvas, ctx: p } = makeCanvas(12, 12);
    p.fillStyle = 'rgba(210, 45, 30, 0.35)';
    p.fillRect(0, 0, 12, 12);
    p.fillStyle = PAL.hatch;
    for (let i = 0; i < 12; i++) p.fillRect(i, 11 - i, 2, 2);
    return ctx.createPattern(/** @type {any} */ (canvas), 'repeat');
  }

  /**
   * Nur das rote Aufblinken der Zone (Tipp in die Zone), über allem.
   * @param {CanvasRenderingContext2D} ctx @param {boolean[]} mask @param {number} flash 0..1
   */
  drawRedFlash(ctx, mask, flash) {
    if (flash <= 0) return;
    if (mask !== this.redMask || !this.redZone) {
      const path = new Path2D();
      for (let cy = 0; cy < FIELD_SIZE; cy++) {
        for (let cx = 0; cx < FIELD_SIZE; cx++) if (!mask[cellIndex(cx, cy)]) diamondPath(path, cx, cy);
      }
      this.redZone = path;
      this.redMask = mask;
    }
    ctx.save();
    ctx.globalAlpha = 0.55 * flash;
    ctx.fillStyle = '#ff2a1a';
    ctx.fill(this.redZone);
    ctx.restore();
  }

  /**
   * Bau-Raster über dem Dorf; held = Gebäude, das gerade gehalten wird
   * (Feld-Koordinaten), grün wenn es dort stehen darf, sonst rot.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} zoom
   * @param {{x: number, y: number, size: number, ok: boolean} | null} held
   */
  drawBuildGrid(ctx, zoom, held) {
    ctx.save();
    ctx.lineWidth = 1 / zoom;
    ctx.strokeStyle = 'rgba(255, 245, 210, 0.16)';
    ctx.beginPath();
    for (let i = BORDER; i <= FIELD_SIZE - BORDER; i++) {
      const a = fieldToIso(i, BORDER);
      const b = fieldToIso(i, FIELD_SIZE - BORDER);
      const c = fieldToIso(BORDER, i);
      const d = fieldToIso(FIELD_SIZE - BORDER, i);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
    }
    ctx.stroke();
    if (held) {
      ctx.fillStyle = held.ok ? 'rgba(90, 220, 110, 0.45)' : 'rgba(235, 70, 55, 0.5)';
      ctx.beginPath();
      diamondPath(ctx, held.x, held.y, held.size);
      ctx.fill();
    }
    ctx.restore();
  }
}
