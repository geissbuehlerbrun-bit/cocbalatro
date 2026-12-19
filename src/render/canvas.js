/**
 * Canvas-Grösse und Umrechnung in Spielkoordinaten.
 *
 * Spielkoordinaten: Die Höhe ist immer CONFIG.view.designHeight Einheiten,
 * die Breite ergibt sich aus dem Seitenverhältnis des Bildschirms.
 */
import { CONFIG } from '../config.js';

/**
 * @typedef {object} View
 * @property {number} width   Breite in Spielkoordinaten
 * @property {number} height  Höhe in Spielkoordinaten
 * @property {number} scale   CSS-Pixel pro Spieleinheit
 * @property {number} pixelRatio verwendetes devicePixelRatio (max. 2)
 */

/**
 * Verwaltet die Canvas-Auflösung.
 */
export class CanvasView {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    /** @type {View} */
    this.view = { width: 0, height: 0, scale: 1, pixelRatio: 1 };
    /** @type {Array<(view: View) => void>} */
    this.resizeListeners = [];
    /** Obergrenze des Pixelverhältnisses (Grafik «Sparsam» = 1, Prompt 25) */
    this.ratioCap = () => CONFIG.view.maxPixelRatio;

    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 100));
    this.resize();
  }

  /** Passt die Pufferauflösung an die aktuelle Grösse an. */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const pixelRatio = this.wantedRatio();

    this.canvas.width = Math.round(cssWidth * pixelRatio);
    this.canvas.height = Math.round(cssHeight * pixelRatio);

    const scale = cssHeight / CONFIG.view.designHeight;
    this.view = {
      width: cssWidth / scale,
      height: CONFIG.view.designHeight,
      scale,
      pixelRatio,
    };
    for (const listener of this.resizeListeners) listener(this.view);
  }

  /** @returns {number} gewünschtes Pixelverhältnis (Gerät, gedeckelt) */
  wantedRatio() {
    return Math.min(window.devicePixelRatio || 1, CONFIG.view.maxPixelRatio, this.ratioCap());
  }

  /** Neue Auflösung, falls sich Gerät oder Grafikqualität geändert haben. */
  checkRatio() {
    if (this.wantedRatio() !== this.view.pixelRatio) this.resize();
  }

  /**
   * Setzt die Transformation so, dass in Spielkoordinaten gezeichnet wird.
   */
  beginFrame() {
    const { scale, pixelRatio } = this.view;
    const k = scale * pixelRatio;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
    this.ctx.imageSmoothingEnabled = false; // Pixel-Look
  }

  /**
   * Rechnet Bildschirmkoordinaten (clientX/Y) in Spielkoordinaten um.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{x: number, y: number}}
   */
  toGame(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / this.view.scale,
      y: (clientY - rect.top) / this.view.scale,
    };
  }
}
