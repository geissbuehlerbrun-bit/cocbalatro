/**
 * Tasten-Kacheln für die Lobby (Prompt 19): Name und Raum-Code eintippen,
 * ohne dass sich die System-Tastatur öffnet. Grosse Kacheln, Tippen löst
 * beim Loslassen aus. Auf dem Desktop geht zusätzlich die echte Tastatur.
 * Anordnung wie eine Schweizer Tastatur (QWERTZ); nicht erlaubte Buchstaben
 * fallen weg (Raum-Code ohne I und O).
 */
import { pixelText } from './pixel-font.js';
import { UI, pixelPanel } from './pixel-ui.js';

const DEL = 'DEL';
const SPACE = 'SPACE';
const OK = 'OK';

/** Schweizer QWERTZ-Reihen (nur Buchstaben). */
export const QWERTZ = Object.freeze(['QWERTZUIOPÜ', 'ASDFGHJKLÖÄ', 'YXCVBNM']);
/** Breite einer Sondertaste in Buchstaben-Breiten. */
const WIDTH = { [DEL]: 1.6, [SPACE]: 5, [OK]: 2.4 };

/**
 * @typedef {object} KeypadOptions
 * @property {string[]} letters erlaubte Buchstaben (gross)
 * @property {number} maxLen
 * @property {boolean} [words] Name: Leertaste, «OK», erster Buchstabe gross, Rest klein
 * @property {(value: string) => void} [onChange]
 * @property {(value: string) => void} onDone «OK» bzw. alle Zeichen eingegeben (Code)
 */

export class TileKeypad {
  /** @param {KeypadOptions} o */
  constructor(o) {
    this.o = o;
    this.value = '';
    /** @type {string[][]} Tastenreihen */
    this.rows = QWERTZ.map((r) => [...r].filter((k) => o.letters.includes(k))).filter((r) => r.length > 0);
    // Buchstaben, die in keiner Reihe stehen, kommen in die letzte Reihe
    const rest = o.letters.filter((k) => !this.rows.some((r) => r.includes(k)));
    this.rows[this.rows.length - 1].push(...rest, DEL);
    if (o.words) this.rows.push([SPACE, OK]);
    this.keys = this.rows.flat();
    /** @type {{key: string, x: number, y: number, w: number, h: number}[]} */
    this.tiles = [];
    /** @type {number | null} gedrückte Kachel */
    this.down = null;
    /** @type {number | null} */
    this.pointer = null;
  }

  /** @param {string} v */
  reset(v = '') {
    this.value = v.slice(0, this.o.maxLen);
    this.o.onChange?.(this.value);
  }

  /**
   * Eine Taste auslösen (Kachel oder echte Tastatur).
   * @param {string} key Buchstabe, DEL, SPACE oder OK
   */
  press(key) {
    const o = this.o;
    if (key === DEL) this.value = this.value.slice(0, -1);
    else if (key === OK) { if (this.value.trim()) o.onDone(this.value.trim()); return; }
    else if (key === SPACE) { if (this.value && !this.value.endsWith(' ') && this.value.length < o.maxLen) this.value += ' '; }
    else if (o.letters.includes(key) && this.value.length < o.maxLen) {
      const upper = !o.words || this.value === '' || this.value.endsWith(' ');
      this.value += upper ? key : key.toLowerCase();
    } else return;
    o.onChange?.(this.value);
    if (!o.words && this.value.length === o.maxLen) o.onDone(this.value);
  }

  /**
   * Echte Tastatur (Desktop). @param {string} key KeyboardEvent.key
   * @returns {boolean} verarbeitet
   */
  key(key) {
    if (key === 'Backspace') this.press(DEL);
    else if (key === 'Enter') this.press(this.o.words ? OK : '');
    else if (key === ' ' && this.o.words) this.press(SPACE);
    else if (key.length === 1 && this.o.letters.includes(key.toUpperCase())) this.press(key.toUpperCase());
    else return false;
    return true;
  }

  /**
   * Kacheln in ein Rechteck legen.
   * @param {number} x @param {number} y @param {number} w @param {number} h
   * @param {number} touch kleinste Tippfläche
   */
  layout(x, y, w, h, touch) {
    const units = this.rows.map((r) => r.reduce((sum, k) => sum + (WIDTH[k] ?? 1), 0));
    const maxUnits = Math.max(...units);
    const th = Math.max(Math.min(h / this.rows.length, w / maxUnits * 1.25), Math.min(touch, h / this.rows.length));
    const u = Math.min(w / maxUnits, th * 1.3);
    const top = y + (h - th * this.rows.length) / 2;
    this.tiles = [];
    this.rows.forEach((row, r) => {
      let left = x + (w - units[r] * u) / 2;
      for (const key of row) {
        const tw = (WIDTH[key] ?? 1) * u;
        this.tiles.push({ key, x: left, y: top + r * th, w: tw, h: th });
        left += tw;
      }
    });
  }

  /** @param {number} px @param {number} py */
  hit(px, py) {
    return this.tiles.findIndex((t) => px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h);
  }

  /**
   * @param {import('./pointer.js').GamePointerEvent} e
   * @returns {boolean} verarbeitet
   */
  handle(e) {
    if (e.type === 'down') {
      const i = this.hit(e.x, e.y);
      if (i < 0) return false;
      this.down = i;
      this.pointer = e.id;
      return true;
    }
    if (e.id !== this.pointer) return false;
    if (e.type === 'up' && this.down !== null && this.hit(e.x, e.y) === this.down) this.press(this.tiles[this.down].key);
    if (e.type === 'up' || e.type === 'cancel') { this.down = null; this.pointer = null; }
    return true;
  }

  /** @param {CanvasRenderingContext2D} ctx */
  render(ctx) {
    this.tiles.forEach((t, i) => {
      const pressed = i === this.down;
      const o = pressed ? 2 : 0;
      const ok = t.key === OK;
      const del = t.key === DEL;
      const fill = pressed ? UI.greenDark : ok ? UI.green : del ? UI.redDark : UI.panelLight;
      pixelPanel(ctx, t.x + 2, t.y + 2 + o, t.w - 4, t.h - 4, fill, ok ? '#8fe39a' : del ? '#e88' : '#7a6a5a');
      const cx = t.x + t.w / 2;
      const cy = t.y + t.h / 2 + o + 1;
      if (del) drawDelete(ctx, cx, cy - 1, Math.min(t.w, t.h) * 0.18);
      else {
        const label = t.key === SPACE ? 'Leer' : t.key;
        pixelText(ctx, label, cx, cy, { size: ok ? 8 : label.length > 1 ? 6 : 12, align: 'center' });
      }
    });
  }
}

/**
 * Lösch-Symbol (Pfeil nach links mit Kreuz).
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} cy @param {number} s
 */
function drawDelete(ctx, cx, cy, s) {
  ctx.save();
  ctx.fillStyle = UI.text;
  ctx.beginPath();
  ctx.moveTo(cx - s * 2, cy);
  ctx.lineTo(cx - s, cy - s);
  ctx.lineTo(cx + s * 1.6, cy - s);
  ctx.lineTo(cx + s * 1.6, cy + s);
  ctx.lineTo(cx - s, cy + s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = UI.redDark;
  ctx.lineWidth = Math.max(1, s * 0.35);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy - s * 0.5);
  ctx.lineTo(cx + s * 0.8, cy + s * 0.5);
  ctx.moveTo(cx + s * 0.8, cy - s * 0.5);
  ctx.lineTo(cx - s * 0.3, cy + s * 0.5);
  ctx.stroke();
  ctx.restore();
}
