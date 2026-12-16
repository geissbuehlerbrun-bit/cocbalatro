/**
 * Absetzen mit dem Finger (SPEC 9):
 *   kurz tippen          = 1 Truppe
 *   halten               = 5 Truppen pro Sekunde an der Fingerposition
 *   halten und ziehen    = Truppen verteilt entlang der Linie
 *   Tipp in die rote Zone: Zone blinkt kurz rot, Vibration, nichts passiert
 *   zwei Finger          = Kamera (Zoom/Pan) statt Absetzen
 * Befehle gehen nur über den InputSink, nie direkt an battle.js.
 */
import { CONFIG } from '../config.js';
import { FIELD_SIZE } from '../core/grid.js';
import { screenToWorld } from '../render/iso.js';

const UIC = CONFIG.battleUi;

/**
 * @typedef {object} DeployHost
 * @property {import('../render/camera.js').Camera} camera
 * @property {() => string | null} selectedType  gewählt und noch vorrätig
 * @property {(cx: number, cy: number) => boolean} canDeploy
 * @property {(cmd: import('./input-sink.js').DeployCommand) => boolean} send
 * @property {(px: number, py: number) => boolean} [onHoldBlocked]  Halten, wo nicht abgesetzt werden kann (2vs2: Ping)
 */

export class DeployController {
  /** @param {DeployHost} host */
  constructor(host) {
    this.host = host;
    /** @type {{id: number, x: number, y: number, lastX: number, lastY: number, start: number,
     *   holding: boolean, nextDrop: number, downEvent: import('./pointer.js').GamePointerEvent} | null} */
    this.press = null;
    /** ms, bis wann die rote Zone rot aufblinkt */
    this.flashUntil = 0;
    this.lastVibrate = -Infinity;
    /** Anzahl abgesetzter Truppen (für Tests) */
    this.sent = 0;
  }

  /** Ist ein Finger gerade zum Absetzen auf dem Feld? */
  get fingerOnField() {
    return this.press !== null;
  }

  /** Abbrechen (z. B. Szenenwechsel). */
  cancel() {
    this.press = null;
  }

  /**
   * Pointer-Ereignis im Spielfeld. Gibt true zurück, wenn es verarbeitet wurde.
   * @param {import('./pointer.js').GamePointerEvent} e
   * @param {number} now ms
   * @returns {boolean}
   */
  handle(e, now) {
    const cam = this.host.camera;
    if (e.type === 'down') {
      // Kamera hat schon einen Finger, oder zweiter Finger kommt dazu → Kamera
      if (cam.fingers.size > 0) return cam.handle(e);
      if (this.press) {
        const first = this.press;
        this.press = null;
        cam.handle({ ...first.downEvent, x: first.x, y: first.y });
        return cam.handle(e);
      }
      if (!this.host.selectedType() || !cam.contains(e.x, e.y)) return cam.handle(e);
      this.press = { id: e.id, x: e.x, y: e.y, lastX: e.x, lastY: e.y, start: now, holding: false, nextDrop: 0, downEvent: e };
      return true;
    }
    const p = this.press;
    if (!p || e.id !== p.id) return cam.handle(e);
    if (e.type === 'move') {
      p.x = e.x;
      p.y = e.y;
      return true;
    }
    this.press = null;
    if (e.type === 'up' && !p.holding) this.drop(e.x, e.y, true);
    return true;
  }

  /**
   * Pro Bild: Halten erkennen und im Takt absetzen (entlang der Fingerspur).
   * @param {number} now ms
   */
  update(now) {
    const p = this.press;
    if (!p) return;
    const interval = 1000 / CONFIG.battle.deployHoldPerSecond;
    if (!p.holding) {
      if (now - p.start < UIC.holdMs) return;
      const c = this.cellOf(p.x, p.y);
      if (this.host.onHoldBlocked && !this.host.canDeploy(c.x, c.y) && Math.hypot(p.x - p.downEvent.x, p.y - p.downEvent.y) < 8
        && this.host.onHoldBlocked(p.x, p.y)) {
        this.press = null;
        return;
      }
      p.holding = true;
      p.nextDrop = now;
    }
    // Mehrere fällige Absetzungen in einem Bild: gleichmässig zwischen
    // letzter und aktueller Fingerposition verteilen.
    let due = 0;
    while (p.nextDrop + due * interval <= now) due += 1;
    for (let i = 1; i <= due; i++) {
      const k = i / due;
      this.drop(p.lastX + (p.x - p.lastX) * k, p.y === p.lastY ? p.y : p.lastY + (p.y - p.lastY) * k, false);
    }
    if (due > 0) {
      p.nextDrop += due * interval;
      p.lastX = p.x;
      p.lastY = p.y;
    }
  }

  /**
   * Eine Truppe an einem Bildschirmpunkt absetzen.
   * @param {number} px @param {number} py
   * @param {boolean} tap
   */
  drop(px, py, tap) {
    const type = this.host.selectedType();
    if (!type) return;
    const { x: cx, y: cy } = this.cellOf(px, py);
    const inside = cx >= 0 && cy >= 0 && cx < FIELD_SIZE && cy < FIELD_SIZE;
    if (!inside || !this.host.canDeploy(cx, cy)) {
      if (inside) this.reject(tap);
      return;
    }
    if (this.host.send({ type, cellX: cx, cellY: cy })) this.sent += 1;
  }

  /** Kampffeld-Feld unter einem Bildschirmpunkt. @param {number} px @param {number} py */
  cellOf(px, py) {
    const f = screenToWorld(px, py, this.host.camera);
    return { x: Math.floor(f.x), y: Math.floor(f.y) };
  }

  /**
   * Rote Zone: Aufblinken und (bei einem Tipp) kurze Vibration.
   * @param {boolean} tap
   */
  reject(tap) {
    const now = performance.now();
    this.flashUntil = now + UIC.redFlashMs;
    if (tap && now - this.lastVibrate > UIC.redFlashMs && typeof navigator !== 'undefined' && navigator.vibrate) {
      this.lastVibrate = now;
      navigator.vibrate(UIC.vibrateMs);
    }
  }

  /** @param {number} now @returns {number} 0..1 Stärke des roten Aufblinkens */
  flash(now) {
    return Math.max(0, (this.flashUntil - now) / UIC.redFlashMs);
  }
}
