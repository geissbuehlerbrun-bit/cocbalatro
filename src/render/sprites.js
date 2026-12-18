/**
 * Sprite-Cache (Prompt 12): Alles wird per Code gezeichnet, aber nur einmal
 * pro Schlüssel und Zoom-Stufe in ein eigenes Canvas; danach wird nur noch
 * das fertige Bild kopiert. Ohne Glättung (imageSmoothingEnabled = false),
 * damit die Pixel scharf bleiben.
 *
 * Schlüssel z. B. 'kanone_3_dir5'. Die Stufe (1, 1.5, 2) hängt automatisch
 * dran; gezeichnet wird in «Kunst-Pixeln» (Spieleinheiten bei Zoom 1).
 */
import { CONFIG } from '../config.js';
import { DRAW_STATS } from './draw-stats.js';
import { ART_RES, onArtResChange } from './art-res.js';

const STAGES = CONFIG.view.spriteZoomStages;
/** Höchstens so viele Bilder im Cache; danach fliegen die ältesten raus. */
const MAX_ENTRIES = 4000;

/**
 * Feste Auflösungsstufe für einen Kamera-Zoom: die kleinste Stufe, die
 * mindestens so gross ist (sonst die grösste).
 * @param {number} zoom
 * @returns {number}
 */
export function zoomStage(zoom) {
  for (const s of STAGES) if (zoom <= s + 0.25) return s;
  return STAGES[STAGES.length - 1];
}

/**
 * Neues Zeichen-Canvas (OffscreenCanvas, sonst normales Canvas).
 * @param {number} w Pixel
 * @param {number} h Pixel
 * @returns {{canvas: OffscreenCanvas | HTMLCanvasElement, ctx: CanvasRenderingContext2D}}
 */
export function makeCanvas(w, h) {
  const width = Math.max(1, Math.ceil(w));
  const height = Math.max(1, Math.ceil(h));
  /** @type {any} */
  let canvas;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(width, height);
  } else {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/**
 * @typedef {object} Sprite
 * @property {OffscreenCanvas | HTMLCanvasElement} canvas
 * @property {number} w      Breite in Kunst-Pixeln
 * @property {number} h      Höhe in Kunst-Pixeln
 * @property {number} stage
 */

export class SpriteCache {
  constructor() {
    /** @type {Map<string, Sprite>} */
    this.entries = new Map();
    this.created = 0;
  }

  /**
   * Holt ein Sprite oder zeichnet es einmal.
   * @param {string} key
   * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} drawFn zeichnet in Kunst-Pixeln
   * @param {number} w Breite in Kunst-Pixeln
   * @param {number} h Höhe in Kunst-Pixeln
   * @param {number} stage Auflösungsstufe (zoomStage)
   * @returns {Sprite}
   */
  get(key, drawFn, w, h, stage) {
    const full = `${key}@${stage}`;
    const hit = this.entries.get(full);
    if (hit) return hit;
    const { canvas, ctx } = makeCanvas(w * stage, h * stage);
    ctx.scale(stage, stage);
    drawFn(ctx, w, h);
    const sprite = { canvas, w, h, stage };
    this.entries.set(full, sprite);
    this.created += 1;
    if (this.entries.size > MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    return sprite;
  }

  /**
   * Zeichnet ein Sprite (aus dem Cache) mit Ankerpunkt in Welt-Koordinaten.
   * ctx muss schon die Kamera-Transformation haben.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} key
   * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} drawFn
   * @param {number} w
   * @param {number} h
   * @param {number} x Welt-x des Ankers
   * @param {number} y Welt-y des Ankers
   * @param {number} zoom aktueller Kamera-Zoom (bestimmt die Stufe)
   * @param {number} [ax] Anker im Sprite (Kunst-Pixel von links)
   * @param {number} [ay] Anker im Sprite (Kunst-Pixel von oben)
   */
  drawSprite(ctx, key, drawFn, w, h, x, y, zoom, ax = w / 2, ay = h) {
    const sprite = this.get(key, drawFn, w, h, zoomStage(zoom));
    DRAW_STATS.sprites += 1;
    ctx.drawImage(sprite.canvas, x - ax, y - ay, w, h);
  }

  /**
   * Pixel-Art-Sprite: einmal in Kunst-Pixeln (1×) gezeichnet; beim Zeichnen
   * vergrössert der Haupt-Canvas ohne Glättung (Nächster Nachbar), so bleiben
   * die Kunst-Pixel bei jedem Zoom scharf und gleich gross.
   * @param {string} key
   * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} drawFn
   * @param {number} w @param {number} h
   * @returns {Sprite}
   */
  art(key, drawFn, w, h) {
    // HD: feineres Canvas (ART_RES Pixel pro Kunst-Pixel), gleiche Zeichenbefehle
    return this.get(`px:${key}`, drawFn, w, h, ART_RES.value);
  }

  /**
   * Pixel-Art-Sprite mit Anker zeichnen (ctx mit Kamera-Transformation).
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} key
   * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} drawFn
   * @param {number} w @param {number} h
   * @param {number} x @param {number} y Welt-Anker
   * @param {number} ax @param {number} ay Anker im Sprite
   */
  drawArt(ctx, key, drawFn, w, h, x, y, ax, ay) {
    const sprite = this.art(key, drawFn, w, h);
    DRAW_STATS.sprites += 1;
    if (sprite.stage > 1) ctx.drawImage(sprite.canvas, x - ax, y - ay, w, h);
    else ctx.drawImage(sprite.canvas, Math.round(x - ax), Math.round(y - ay), w, h);
  }

  clear() {
    this.entries.clear();
  }
}

/** Gemeinsamer Sprite-Cache aller Szenen (Prompt 25: einmal zeichnen, überall nutzen). */
export const SHARED_SPRITES = new SpriteCache();
onArtResChange(() => SHARED_SPRITES.clear());
