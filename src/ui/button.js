/**
 * Einfacher Knopf für Canvas-Szenen. Löst beim Loslassen aus, wenn der
 * Finger auf dem Knopf gedrückt und losgelassen wurde (kein Hover nötig).
 */
import { drawPanel, THEME } from '../render/theme.js';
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
      if (this.contains(e.x, e.y)) { UI_EVENTS.press(); this.onPress(); }
      return true;
    }
    if (e.type === 'cancel') this.pressedBy = null;
    return true;
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    const pressed = this.pressedBy !== null;
    const offset = pressed ? 2 : 0;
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
  }
}
