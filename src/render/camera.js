/**
 * Kamera für die Iso-Ansicht (Prompt 12): Verschieben mit einem Finger (mit
 * Trägheit), Pinch-Zoom mit zwei Fingern um ihren Mittelpunkt, Mausrad-Zoom,
 * Doppeltipp = auf das Dorf zentrieren. Das Dorf kann nie ganz aus dem Bild
 * geschoben werden: die Bildmitte bleibt immer über dem Dorf.
 *
 * Gesten, die keine Kamerabewegung sind, meldet die Kamera als Rückruf:
 * onTap(px, py), onDoubleTap(px, py), onLongPress(px, py).
 */
import { CONFIG } from '../config.js';
import { BORDER, FIELD_SIZE } from '../core/grid.js';
import { TILE_H, TILE_W, fieldToIso, isoToField } from './iso.js';

const CAM = CONFIG.view.camera;
/** Unterhalb dieser Geschwindigkeit (Welt-Einheiten/ms) endet die Trägheit. */
const MIN_SPEED = 0.005;

/** @typedef {import('../ui/pointer.js').GamePointerEvent} GamePointerEvent */

export class Camera {
  constructor() {
    /** Welt-Punkt in der Bildmitte */
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
    /** @type {{x: number, y: number, w: number, h: number}} */
    this.viewport = { x: 0, y: 0, w: 1, h: 1 };
    /** Trägheit in Welt-Einheiten pro ms */
    this.vx = 0;
    this.vy = 0;
    /** @type {Map<number, {x: number, y: number}>} aktive Finger (Bildschirm) */
    this.fingers = new Map();
    /** @type {{id: number, x: number, y: number, time: number, moved: boolean, long: boolean} | null} */
    this.press = null;
    /** @type {{startDist: number, startZoom: number, anchorX: number, anchorY: number} | null} */
    this.pinch = null;
    /** Während einer Zwei-Finger-Geste kein Tipp mehr bis alle Finger weg sind */
    this.gesture = false;
    /** @type {{x: number, y: number, time: number} | null} */
    this.lastTap = null;
    /** @type {{fromX: number, fromY: number, toX: number, toY: number, t: number} | null} */
    this.flight = null;
    /** Bewegungs-Stichproben für die Trägheit */
    /** @type {Array<{x: number, y: number, time: number}>} */
    this.samples = [];
    /** @type {(px: number, py: number) => void} */
    this.onTap = () => {};
    /** @type {(px: number, py: number) => void} */
    this.onDoubleTap = () => this.centerOnVillage();
    /** @type {(px: number, py: number) => void} */
    this.onLongPress = () => {};
    /** Optionaler Bereich der Bildmitte in Welt-Koordinaten (sonst das Dorf). */
    /** @type {{x0: number, y0: number, x1: number, y1: number} | null} */
    this.bounds = null;
  }

  /**
   * Bildschirmbereich der Ansicht setzen (Spielkoordinaten).
   * @param {number} x @param {number} y @param {number} w @param {number} h
   */
  setViewport(x, y, w, h) {
    this.viewport = { x, y, w: Math.max(1, w), h: Math.max(1, h) };
  }

  /** Zoom, bei dem das ganze Kampffeld in die Ansicht passt (begrenzt). */
  fitZoom() {
    const w = FIELD_SIZE * TILE_W;
    const h = FIELD_SIZE * TILE_H;
    return this.clampZoom(Math.min(this.viewport.w / w, this.viewport.h / h));
  }

  /** Startansicht: Feldmitte, ganzes Feld sichtbar. */
  reset() {
    const c = fieldToIso(FIELD_SIZE / 2, FIELD_SIZE / 2);
    this.x = c.x;
    this.y = c.y;
    this.zoom = this.fitZoom();
    this.vx = 0;
    this.vy = 0;
    this.flight = null;
  }

  /** @param {number} z */
  clampZoom(z) {
    return Math.min(CAM.zoomMax, Math.max(CAM.zoomMin, z));
  }

  /**
   * Bildmitte auf das Dorf (26 × 26) begrenzen – oder, wenn bounds gesetzt
   * ist (Galerie), auf dieses Rechteck in Welt-Koordinaten.
   */
  clamp() {
    if (this.bounds) {
      const b = this.bounds;
      const x = Math.min(b.x1, Math.max(b.x0, this.x));
      const y = Math.min(b.y1, Math.max(b.y0, this.y));
      if (x !== this.x || y !== this.y) {
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
      }
      return;
    }
    const f = isoToField(this.x, this.y);
    const lo = BORDER;
    const hi = FIELD_SIZE - BORDER;
    const fx = Math.min(hi, Math.max(lo, f.x));
    const fy = Math.min(hi, Math.max(lo, f.y));
    if (fx !== f.x || fy !== f.y) {
      const p = fieldToIso(fx, fy);
      this.x = p.x;
      this.y = p.y;
      this.vx = 0;
      this.vy = 0;
    }
  }

  /** Weiche Fahrt zur Dorfmitte. */
  centerOnVillage() {
    const c = fieldToIso(FIELD_SIZE / 2, FIELD_SIZE / 2);
    this.flight = { fromX: this.x, fromY: this.y, toX: c.x, toY: c.y, t: 0 };
    this.vx = 0;
    this.vy = 0;
  }

  /**
   * Zoomt um einen Bildschirmpunkt: der Welt-Punkt darunter bleibt stehen.
   * @param {number} newZoom @param {number} px @param {number} py
   */
  zoomAt(newZoom, px, py) {
    const v = this.viewport;
    const z = this.clampZoom(newZoom);
    const dx = px - v.x - v.w / 2;
    const dy = py - v.y - v.h / 2;
    const wx = dx / this.zoom + this.x;
    const wy = dy / this.zoom + this.y;
    this.zoom = z;
    this.x = wx - dx / z;
    this.y = wy - dy / z;
    this.clamp();
  }

  /**
   * Mausrad (Desktop).
   * @param {{x: number, y: number, deltaY: number}} e
   */
  onWheel(e) {
    this.flight = null;
    this.zoomAt(this.zoom * Math.exp(-e.deltaY * CAM.wheelZoomStep), e.x, e.y);
  }

  /** @param {number} px @param {number} py */
  contains(px, py) {
    const v = this.viewport;
    return px >= v.x && py >= v.y && px <= v.x + v.w && py <= v.y + v.h;
  }

  /** Abstand und Mittelpunkt der ersten zwei Finger. */
  twoFingers() {
    const [a, b] = [...this.fingers.values()];
    return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  /** Pinch beginnen (Anker = Welt-Punkt unter dem Mittelpunkt). */
  startPinch() {
    const t = this.twoFingers();
    const v = this.viewport;
    this.pinch = {
      startDist: t.dist, startZoom: this.zoom,
      anchorX: (t.mx - v.x - v.w / 2) / this.zoom + this.x,
      anchorY: (t.my - v.y - v.h / 2) / this.zoom + this.y,
    };
  }

  /**
   * Pointer-Ereignis verarbeiten. Gibt true zurück, wenn die Kamera es
   * übernommen hat (Finger begann in der Ansicht).
   * @param {GamePointerEvent} e
   * @returns {boolean}
   */
  /** Alle Finger vergessen (Szene betreten/verlassen). */
  resetInput() {
    this.fingers.clear();
    this.gesture = false;
    this.pinch = null;
    this.press = null;
  }

  handle(e) {
    const now = performance.now();
    if (e.type === 'down') {
      // gemerkte Finger, die laut System nicht mehr liegen, sind Geister
      if (e.pointers?.length) for (const id of [...this.fingers.keys()]) if (!e.pointers.some((p) => p.id === id)) this.fingers.delete(id);
      if (this.fingers.size === 0) { this.gesture = false; this.pinch = null; }
      if (!this.contains(e.x, e.y) && this.fingers.size === 0) return false;
      this.fingers.set(e.id, { x: e.x, y: e.y });
      this.flight = null;
      this.vx = 0;
      this.vy = 0;
      if (this.fingers.size === 1) {
        this.press = { id: e.id, x: e.x, y: e.y, time: now, moved: false, long: false };
        this.samples = [{ x: e.x, y: e.y, time: now }];
      } else if (this.fingers.size === 2) {
        this.gesture = true;
        this.press = null;
        this.startPinch();
      }
      return true;
    }
    const finger = this.fingers.get(e.id);
    if (!finger) return false;
    if (e.type === 'move') {
      const dx = e.x - finger.x;
      const dy = e.y - finger.y;
      finger.x = e.x;
      finger.y = e.y;
      if (this.fingers.size >= 2 && this.pinch) {
        const t = this.twoFingers();
        const v = this.viewport;
        this.zoom = this.clampZoom(this.pinch.startZoom * (t.dist / this.pinch.startDist));
        this.x = this.pinch.anchorX - (t.mx - v.x - v.w / 2) / this.zoom;
        this.y = this.pinch.anchorY - (t.my - v.y - v.h / 2) / this.zoom;
        this.clamp();
      } else if (this.fingers.size === 1 && !this.gesture) {
        const p = this.press;
        const tol = CONFIG.input.tapMoveTolerance;
        if (p && !p.moved && Math.hypot(e.x - p.x, e.y - p.y) > tol) p.moved = true;
        if (!p || p.moved) {
          this.x -= dx / this.zoom;
          this.y -= dy / this.zoom;
          this.clamp();
        }
        this.samples.push({ x: e.x, y: e.y, time: now });
        while (this.samples.length > 2 && now - this.samples[0].time > 80) this.samples.shift();
      }
      return true;
    }
    // up / cancel
    this.fingers.delete(e.id);
    if (this.fingers.size === 1 && this.gesture) {
      // vom Pinch zurück zu einem Finger: weiter verschieben ohne Sprung
      this.pinch = null;
    }
    if (this.fingers.size === 0) {
      const p = this.press;
      const wasGesture = this.gesture;
      this.gesture = false;
      this.pinch = null;
      this.press = null;
      if (e.type === 'cancel' || wasGesture || !p) return true;
      if (p.moved) {
        this.startInertia(now);
      } else if (!p.long) {
        this.tap(p.x, p.y, now);
      }
    }
    return true;
  }

  /** @param {number} now */
  startInertia(now) {
    if (this.samples.length < 2) return;
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const dt = last.time - first.time;
    if (dt <= 0 || now - last.time > 60) return;
    this.vx = -(last.x - first.x) / dt / this.zoom;
    this.vy = -(last.y - first.y) / dt / this.zoom;
  }

  /** @param {number} px @param {number} py @param {number} now */
  tap(px, py, now) {
    const last = this.lastTap;
    const tol = CONFIG.input.tapMoveTolerance * 2;
    if (last && now - last.time <= CONFIG.input.doubleTapMs && Math.hypot(px - last.x, py - last.y) <= tol) {
      this.lastTap = null;
      this.onTap(px, py);
      this.onDoubleTap(px, py);
      return;
    }
    this.lastTap = { x: px, y: py, time: now };
    this.onTap(px, py);
  }

  /** @returns {boolean} Kamera bewegt sich noch (Finger, Fahrt, Trägheit) */
  get moving() {
    return this.fingers.size > 0 || this.flight !== null || this.vx !== 0 || this.vy !== 0;
  }

  /**
   * Pro Bild: Trägheit, Zentrier-Fahrt, langes Drücken.
   * @param {number} dtMs
   */
  update(dtMs) {
    const now = performance.now();
    const p = this.press;
    if (p && !p.moved && !p.long && this.fingers.size === 1 && now - p.time >= CONFIG.input.longPressMs) {
      p.long = true;
      this.onLongPress(p.x, p.y);
    }
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dtMs / CAM.centerMs);
      const e = 1 - (1 - f.t) ** 3;
      this.x = f.fromX + (f.toX - f.fromX) * e;
      this.y = f.fromY + (f.toY - f.fromY) * e;
      if (f.t >= 1) this.flight = null;
      return;
    }
    if (this.fingers.size === 0 && (this.vx !== 0 || this.vy !== 0)) {
      this.x += this.vx * dtMs;
      this.y += this.vy * dtMs;
      const decay = CAM.frictionPerFrame ** (dtMs / 16);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < MIN_SPEED) {
        this.vx = 0;
        this.vy = 0;
      }
      this.clamp();
    }
  }
}
