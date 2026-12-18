/**
 * Leistungs-Messung (Prompt 25): Die Spielschleife meldet pro Bild die Zeit
 * für Logik und Zeichnen. Im Entwicklermodus steht oben rechts eine kleine
 * Anzeige: FPS, Bildzeit aufgeteilt in Logik / Zeichnen, Sprites, Partikel
 * und A*-Suchen pro Sekunde. Für Messreihen (Stresstest, Playwright)
 * sammelt beginRun()/endRun() Mittelwerte und Spitzen.
 */
import { DRAW_STATS } from '../render/draw-stats.js';
import { defaultStore, devMode } from './match-save.js';
import { pixelText } from './pixel-font.js';

const HISTORY = 120;

/**
 * @typedef {object} RunSummary
 * @property {number} seconds @property {number} frames @property {number} fps
 * @property {number} frameMsAvg @property {number} frameMsP95 @property {number} frameMsMax
 * @property {number} logicMsAvg @property {number} drawMsAvg @property {number} drawMsP95
 * @property {number} spritesMax @property {number} particlesMax
 * @property {number} pathSearches @property {number} pathPerSecMax
 */

export class PerfMeter {
  constructor() {
    /** Bildabstände (ms) der letzten Bilder */
    this.intervals = new Float32Array(HISTORY);
    this.logic = new Float32Array(HISTORY);
    this.draw = new Float32Array(HISTORY);
    this.index = 0;
    this.filled = 0;
    this.lastFrame = 0;
    /** Werte des letzten Bilds */
    this.sprites = 0;
    this.particles = 0;
    /** A*-Suchen pro Sekunde (jede Sekunde neu berechnet) */
    this.pathPerSec = 0;
    this.secondStart = 0;
    /** @type {{pathSearches: number} | null} */
    this.secondGrid = null;
    this.secondBase = 0;
    this.visible = false;
    /** Anzeige auch ohne Entwicklermodus (Stresstest-Szene) */
    this.forceVisible = false;
    /** Messmodus: nach dem Zeichnen ein Pixel lesen, damit die GPU-/Raster-Arbeit
     *  in der gemessenen Zeichenzeit steckt (nur für Messreihen, kostet selbst Zeit) */
    this.syncDraw = false;
    this.visibleCheckedAt = -1e9;
    /** @type {null | {start: number, intervals: number[], logic: number[], draw: number[],
     *   spritesMax: number, particlesMax: number, pathSearches: number, pathPerSecMax: number}} */
    this.run = null;
  }

  /**
   * Ein gezeichnetes Bild melden.
   * @param {number} now ms @param {number} logicMs Zeit der Logik-Ticks seit dem letzten Bild
   * @param {number} drawMs Zeit fürs Zeichnen
   */
  record(now, logicMs, drawMs) {
    const interval = this.lastFrame ? now - this.lastFrame : 16.7;
    this.lastFrame = now;
    const i = this.index;
    this.intervals[i] = interval;
    this.logic[i] = logicMs;
    this.draw[i] = drawMs;
    this.index = (i + 1) % HISTORY;
    this.filled = Math.min(HISTORY, this.filled + 1);
    this.sprites = DRAW_STATS.sprites;
    this.particles = DRAW_STATS.particles;
    DRAW_STATS.sprites = 0;
    this.countPaths(now);
    if (this.run) {
      this.run.intervals.push(interval);
      this.run.logic.push(logicMs);
      this.run.draw.push(drawMs);
      this.run.spritesMax = Math.max(this.run.spritesMax, this.sprites);
      this.run.particlesMax = Math.max(this.run.particlesMax, this.particles);
    }
  }

  /** A*-Suchen der letzten Sekunde (der gezeigte Kampf kann wechseln). @param {number} now */
  countPaths(now) {
    const grid = DRAW_STATS.grid;
    if (now - this.secondStart < 1000) return;
    const n = grid && grid === this.secondGrid ? grid.pathSearches - this.secondBase : (grid?.pathSearches ?? 0);
    this.pathPerSec = Math.round((n * 1000) / Math.max(1000, now - this.secondStart));
    if (this.run) {
      this.run.pathSearches += n;
      this.run.pathPerSecMax = Math.max(this.run.pathPerSecMax, this.pathPerSec);
    }
    this.secondStart = now;
    this.secondGrid = grid;
    this.secondBase = grid?.pathSearches ?? 0;
  }

  /** Mittelwert der letzten Bilder. @param {Float32Array} a */
  mean(a) {
    let s = 0;
    for (let i = 0; i < this.filled; i++) s += a[i];
    return this.filled ? s / this.filled : 0;
  }

  /** Messreihe beginnen. */
  beginRun() {
    this.run = { start: performance.now(), intervals: [], logic: [], draw: [], spritesMax: 0, particlesMax: 0,
      pathSearches: 0, pathPerSecMax: 0 };
  }

  /** Messreihe beenden. @returns {RunSummary | null} */
  endRun() {
    const r = this.run;
    this.run = null;
    if (!r || r.intervals.length < 2) return null;
    const avg = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0) / a.length;
    const pct = (/** @type {number[]} */ a, /** @type {number} */ p) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
    const seconds = (performance.now() - r.start) / 1000;
    const round = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    return {
      seconds: round(seconds), frames: r.intervals.length, fps: round(r.intervals.length / seconds),
      frameMsAvg: round(avg(r.intervals)), frameMsP95: round(pct(r.intervals, 0.95)), frameMsMax: round(Math.max(...r.intervals)),
      logicMsAvg: round(avg(r.logic)), drawMsAvg: round(avg(r.draw)), drawMsP95: round(pct(r.draw, 0.95)),
      spritesMax: r.spritesMax, particlesMax: r.particlesMax, pathSearches: r.pathSearches, pathPerSecMax: r.pathPerSecMax,
    };
  }

  /**
   * Anzeige oben rechts (nur im Entwicklermodus).
   * @param {CanvasRenderingContext2D} ctx @param {{width: number}} view
   */
  render(ctx, view) {
    const now = performance.now();
    if (now - this.visibleCheckedAt > 1000) {
      this.visibleCheckedAt = now;
      this.visible = devMode(defaultStore());
    }
    if ((!this.visible && !this.forceVisible) || this.filled === 0) return;
    const fps = 1000 / Math.max(1, this.mean(this.intervals));
    const lines = [
      `${fps.toFixed(0)} FPS`,
      `Logik ${this.mean(this.logic).toFixed(1)} ms`,
      `Zeichnen ${this.mean(this.draw).toFixed(1)} ms`,
      `Sprites ${this.sprites}`,
      `Partikel ${this.particles}`,
      `A* ${this.pathPerSec}/s`,
    ];
    const w = 92;
    const x = view.width - w - 4;
    ctx.fillStyle = 'rgba(10, 8, 6, 0.72)';
    ctx.fillRect(x, 40, w, lines.length * 9 + 6);
    lines.forEach((l, k) => pixelText(ctx, l, x + 4, 48 + k * 9, {
      size: 6, color: k === 0 ? (fps >= 55 ? '#8fe39a' : fps >= 28 ? '#ffd23f' : '#ff6b6b') : '#e8d6b0',
    }));
  }
}

/** Gemeinsame Messung (Spielschleife, Stresstest, Tests im Browser). */
export const PERF = new PerfMeter();
