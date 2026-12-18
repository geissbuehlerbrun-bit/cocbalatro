/**
 * Einfacher Knopf für Canvas-Szenen. Löst beim Loslassen aus, wenn der
 * Finger auf dem Knopf gedrückt und losgelassen wurde (kein Hover nötig).
 * Die Tippfläche ist immer mindestens Button.minHit Spieleinheiten gross
 * (44 pt, von main.js bei jeder Grössenänderung gesetzt), auch wenn der Knopf
 * kleiner gezeichnet wird (Prompt 25).
 */
import { drawPanel, THEME } from '../render/theme.js';
import { CONFIG } from '../config.js';
import { UI_EVENTS } from './ui-events.js';

export class Button {
  /**
   * @param {string} label
   * @param {() => void} onPress
   */
  constructor(label, onPress) {
    this.label = label;
    this.onPress = onPress;
    this.x = 0;
    this.y = 0;
    this.w = 120;
    this.h = 40;
    /** @type {number | null} Pointer, der den Knopf gerade drückt */
    this.pressedBy = null;
    /** ms des letzten Loslassens (Knopf federt zurück) */
    this.releasedAt = -1e9;
  }

  /**
   * Feder-Effekt: gedrückt etwas kleiner, nach dem Loslassen kurz grösser.
   * Verändert die Zeichen-Matrix um die Knopfmitte (vorher ctx.save()).
   * @param {CanvasRenderingContext2D} ctx
   */
  squash(ctx) {
    let k = 1;
    if (this.pressedBy !== null) k = 0.93;
    else {
      const t = (performance.now() - this.releasedAt) / CONFIG.juice.buttonSquashMs;
      if (t >= 0 && t < 1) k = 1 + 0.08 * Math.sin(t * Math.PI) * (1 - t);
    }
    if (k === 1) return;
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    ctx.translate(-cx, -cy);
  }

  /**
   * Position und Grösse setzen (Mittelpunkt).
   * @param {number} cx
   * @param {number} cy
   * @param {number} w
   * @param {number} h
   */
  place(cx, cy, w, h) {
    this.x = cx - w / 2;
    this.y = cy - h / 2;
    this.w = w;
    this.h = h;
  }

  /**
   * @param {number} px
   * @param {number} py
   */
  contains(px, py) {
    if (this.containsExact(px, py)) return true;
    const padX = Math.max(0, (Button.minHit - this.w) / 2);
    const padY = Math.max(0, (Button.minHit - this.h) / 2);
    if (padX === 0 && padY === 0) return false;
    const inPad = px >= this.x - padX && px <= this.x + this.w + padX && py >= this.y - padY && py <= this.y + this.h + padY;
    // Rand-Zugabe nie dort, wo ein anderer gezeichneter Knopf selbst liegt
    return inPad && !Button.drawn.some((o) => o !== this && o.containsExact(px, py));
  }

  /**
   * Nur die gezeichnete Fläche.
   * @param {number} px @param {number} py
   */
  containsExact(px, py) {
    return px >= this.x && px <= this.x + this.w && py >= this.y && py <= this.y + this.h;
  }

  /**
   * @param {import('./pointer.js').GamePointerEvent} e
   * @returns {boolean} true, wenn der Knopf das Ereignis verarbeitet hat
   */
  handle(e) {
    if (e.type === 'down' && this.contains(e.x, e.y)) {
      this.pressedBy = e.id;
      return true;
    }
    if (e.id !== this.pressedBy) return false;
    if (e.type === 'up') {
      this.pressedBy = null;
      this.releasedAt = performance.now();
      if (this.contains(e.x, e.y)) { UI_EVENTS.press(); this.onPress(); }
      return true;
    }
    if (e.type === 'cancel') this.pressedBy = null;
    return true;
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    Button.drawn.push(this);
    const pressed = this.pressedBy !== null;
    const offset = pressed ? 2 : 0;
    ctx.save();
    this.squash(ctx);
    drawPanel(ctx, this.x, this.y + offset, this.w, this.h, pressed ? THEME.buttonDown : THEME.button);
    ctx.fillStyle = THEME.text;
    // Schrift verkleinern, bis die Beschriftung in den Knopf passt
    let size = Math.round(this.h * 0.45);
    ctx.font = `bold ${size}px ${THEME.font}`;
    while (size > 8 && ctx.measureText(this.label).width > this.w - 8) {
      size -= 1;
      ctx.font = `bold ${size}px ${THEME.font}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.label, this.x + this.w / 2, this.y + this.h / 2 + offset);
    ctx.restore();
  }
}

/** Kleinste Tippfläche in Spieleinheiten (44 pt; 0 = keine Vergrösserung, z. B. in Tests). */
Button.minHit = 0;
/** @type {Button[]} im letzten Bild gezeichnete Knöpfe (main.js leert die Liste pro Bild) */
Button.drawn = [];
