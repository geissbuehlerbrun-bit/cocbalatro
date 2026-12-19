/**
 * Tutorial-Overlay (SPEC 8): liegt über jeder Szene.
 *   - abgedunkelter Hintergrund mit «Loch» (Spotlight) über dem Ziel; alles
 *     andere ist in diesem Schritt gesperrt
 *   - Sprechblase des Kobold-Erzählers «Knirps» (max. 2 kurze Sätze)
 *   - hüpfender Pfeil aufs Ziel
 * Schritte sind Daten: { scene, highlight, text, waitFor, count?, action?, arrow? }.
 * Die Szene liefert Ziele über tutorialTarget(name) (Rechteck oder Liste,
 * Spielkoordinaten) und führt Aktionen über tutorialAction(name) aus.
 * Ereignisse kommen über scenes.emit(name) herein (z. B. 'troopDeployed').
 * Nur Bedienung: die Gratis-Schritte selbst laufen als Aktionen über den
 * actionSink und werden in match.js geprüft.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { UI, drawBitmap, pixelPanel } from './pixel-ui.js';
import { wrapText } from './panels/sheet.js';
import { worldToScreen } from '../render/iso.js';

const TU = CONFIG.tutorialUi;
const HINTS_KEY = 'koboldRaid.hints';

/** @typedef {{x: number, y: number, w: number, h: number}} Rect */

/**
 * @typedef {object} TutorialStep
 * @property {string} [scene]      Szene, in der der Schritt gilt (leer = jede)
 * @property {string} [highlight]  Ziel-Name für das Spotlight (leer = keines)
 * @property {string} text         Sprechblase (max. 2 kurze Sätze)
 * @property {string} waitFor      'tap' = Tippen geht weiter, sonst Ereignisname
 * @property {number} [count]      so oft muss das Ereignis kommen (Standard 1)
 * @property {string} [action]     beim Start: scene.tutorialAction(action)
 * @property {string} [arrow]      Ziel für den Pfeil (Standard: highlight, 'none' = keiner)
 * @property {'top' | 'bottom'} [bubble] Platz der Sprechblase (Standard: weg vom Ziel)
 */

/** Knirps, 14×15 Pixel: grüner Kobold mit Spitzohren und Grinsen. */
const KNIRPS = [
  '.o..........o.',
  'oGo........oGo',
  'oGGo.oooo.oGGo',
  '.oGGoGGGGoGGo.',
  '..oGGGGGGGGo..',
  '..oGYkGGYkGo..',
  '..oGGGGGGGGo..',
  '..oGwkkkkwGo..',
  '...oGGGGGGo...',
  '....oBBBBo....',
  '...oBBbBBBo...',
  '..oGoBBBBoGo..',
  '..oo.BBBB.oo..',
  '....oBo.oBo...',
  '....oo...oo...',
];
const KNIRPS_COLORS = { o: UI.ink, G: '#6fbf4a', Y: '#ffd23f', k: '#120c08', w: '#f3e2c0', B: '#8a5a2b', b: UI.gold };
const ARROW_DOWN = ['..ooo..', '..o#o..', '..o#o..', 'ooo#ooo', 'o#####o', '.o###o.', '..o#o..', '...o...'];
const ARROW_UP = [...ARROW_DOWN].reverse();

/** @param {Rect} r @param {number} x @param {number} y */
function inside(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * Knirps zeichnen (für Overlay und Zwischenkarten).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x linke obere Ecke
 * @param {number} y
 * @param {number} s Pixelgrösse
 * @param {number} now ms (Blinzeln)
 */
export function drawKnirps(ctx, x, y, s, now) {
  const blink = now % 3200 < 140;
  drawBitmap(ctx, KNIRPS, Math.round(x), Math.round(y), s,
    blink ? { ...KNIRPS_COLORS, Y: KNIRPS_COLORS.G, k: KNIRPS_COLORS.G } : KNIRPS_COLORS);
}

export class TutorialOverlay {
  /**
   * @param {import('./scenes.js').SceneManager} scenes
   * @param {Storage | null} store für einmalige Hinweise
   */
  constructor(scenes, store) {
    this.scenes = scenes;
    this.store = store;
    /** @type {Array<{id: string, steps: TutorialStep[], onDone?: () => void}>} */
    this.queue = [];
    this.index = 0;
    this.counted = 0;
    this.shownAt = 0;
    this.entered = false;
    this.nudgeAt = -1e9;
    /** Finger, die im Loch begonnen haben (gehen an die Szene durch) */
    this.pass = new Set();
  }

  /** Aktueller Schritt (auch wenn noch in der falschen Szene). @returns {TutorialStep | null} */
  get step() {
    const seq = this.queue[0];
    return seq ? seq.steps[this.index] ?? null : null;
  }

  /** Schritt sichtbar? (richtige Szene) */
  get active() {
    const st = this.step;
    return Boolean(st && (!st.scene || st.scene === this.scenes.currentName));
  }

  /** Läuft eine Folge mit dieser ID (oder irgendeine)? @param {string} [id] */
  running(id) {
    return id ? this.queue.some((q) => q.id === id) : this.queue.length > 0;
  }

  /**
   * Folge von Schritten abspielen (hinten anstellen; gleiche ID nie doppelt).
   * @param {string} id @param {TutorialStep[]} steps @param {() => void} [onDone]
   */
  play(id, steps, onDone) {
    if (steps.length === 0 || this.running(id)) return;
    this.queue.push({ id, steps, onDone });
    if (this.queue.length === 1) this.restartStep();
  }

  /**
   * Einmaliger Hinweis pro Gerät (in localStorage gemerkt).
   * @param {string} key @param {TutorialStep} step
   */
  hintOnce(key, step) {
    const seen = this.seenHints();
    if (seen.includes(key) || this.running(`hint:${key}`)) return false;
    try {
      this.store?.setItem(HINTS_KEY, JSON.stringify([...seen, key]));
    } catch {
      // ohne Speicher: Hinweis kommt dann jedes Mal
    }
    this.play(`hint:${key}`, [step]);
    return true;
  }

  /** @returns {string[]} */
  seenHints() {
    try {
      const raw = this.store?.getItem(HINTS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  /** Einstellungen: alle einmaligen Hinweise wieder zeigen. */
  resetHints() {
    try {
      this.store?.removeItem(HINTS_KEY);
    } catch {
      // ignorieren
    }
  }

  /** Abbrechen (z. B. zurück ins Menü). @param {string} [prefix] nur Folgen mit diesem ID-Anfang */
  clear(prefix) {
    const first = this.queue[0];
    this.queue = prefix ? this.queue.filter((q) => !q.id.startsWith(prefix)) : [];
    if (this.queue[0] !== first) {
      this.index = 0;
      this.restartStep();
    }
    this.pass.clear();
  }

  restartStep() {
    this.counted = 0;
    this.entered = false;
    this.shownAt = 0;
  }

  next() {
    this.index += 1;
    this.restartStep();
    const seq = this.queue[0];
    if (seq && this.index >= seq.steps.length) {
      this.queue.shift();
      this.index = 0;
      seq.onDone?.();
    }
    // Finger, die noch unten sind, laufen weiter an die Szene (ihr «up» darf nicht verloren gehen)
  }

  /**
   * Ereignis aus einer Szene. @param {string} name
   */
  emit(name) {
    const st = this.step;
    if (!st || !this.active || st.waitFor !== name) return;
    this.counted += 1;
    if (this.counted >= (st.count ?? 1)) this.next();
  }

  /** Beim Zeichnen: Schritt betreten (Aktion einmal ausführen). */
  enterIfNeeded() {
    const st = this.step;
    if (!st || !this.active || this.entered) return;
    this.entered = true;
    this.shownAt = performance.now();
    const scene = /** @type {any} */ (this.scenes.current);
    if (st.action) scene?.tutorialAction?.(st.action);
  }

  /** Ist ein Dialog offen, der nicht Teil des aktuellen Schritts ist? @returns {boolean} */
  foreignDialog() {
    const scene = /** @type {any} */ (this.scenes.current);
    return Boolean(scene?.dialog?.open) && !this.step?.inDialog;
  }

  /** @param {string | undefined} name @returns {Rect[]} */
  target(name) {
    if (!name) return [];
    const r = /** @type {any} */ (this.scenes.current)?.tutorialTarget?.(name);
    if (!r) return [];
    return (Array.isArray(r) ? r : [r]).filter(Boolean);
  }

  /** Spotlight-Rechtecke mit Rand. @returns {Rect[]} */
  holes() {
    const p = TU.holePad;
    return this.target(this.step?.highlight).map((r) => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p }));
  }

  /**
   * Finger zuerst hier: true = verbraucht (Szene bekommt ihn nicht).
   * @param {import('./pointer.js').GamePointerEvent} e
   */
  pointer(e) {
    if (this.pass.has(e.id)) {
      if (e.type === 'up' || e.type === 'cancel') this.pass.delete(e.id);
      return false;
    }
    if (!this.active) return false;
    this.enterIfNeeded();
    const st = /** @type {TutorialStep} */ (this.step);
    // Ein Dialog, den das Tutorial nicht verlangt hat (z. B. «i» oder «Entlassen»
    // im Armee-Panel), bekommt die Finger – sonst liesse er sich nicht schliessen.
    if (this.foreignDialog()) {
      if (e.type === 'down') this.pass.add(e.id);
      return false;
    }
    const holes = this.holes();
    if (st.waitFor !== 'tap') {
      // Ziel nicht sichtbar → nichts sperren (sonst klemmt das Spiel)
      if (holes.length === 0) return false;
      if (e.type === 'down' && holes.some((h) => inside(h, e.x, e.y))) {
        this.pass.add(e.id);
        return false;
      }
      if (e.type === 'up') this.nudgeAt = performance.now();
      return true;
    }
    if (e.type === 'up' && performance.now() - this.shownAt >= TU.minShowMs) this.next();
    return true;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    if (!this.active) return;
    this.enterIfNeeded();
    if (this.foreignDialog()) return; // Dialog zuerst schliessen, dann geht es weiter
    const st = /** @type {TutorialStep} */ (this.step);
    const now = performance.now();
    const fade = Math.min(1, (now - this.shownAt) / TU.fadeMs);
    const holes = this.holes();
    ctx.save();
    ctx.globalAlpha = fade;
    if (holes.length > 0) {
      ctx.fillStyle = `rgba(8,4,2,${TU.dim})`;
      ctx.beginPath();
      ctx.rect(0, 0, view.width, view.height);
      for (const h of holes) {
        // Gegenrichtung → Loch (Nonzero-Regel)
        ctx.moveTo(h.x, h.y);
        ctx.lineTo(h.x, h.y + h.h);
        ctx.lineTo(h.x + h.w, h.y + h.h);
        ctx.lineTo(h.x + h.w, h.y);
        ctx.closePath();
      }
      ctx.fill();
      const pulse = 0.55 + 0.45 * Math.sin(now / 180);
      ctx.strokeStyle = `rgba(255,210,63,${pulse})`;
      ctx.lineWidth = 2;
      for (const h of holes) ctx.strokeRect(Math.round(h.x) + 0.5, Math.round(h.y) + 0.5, Math.round(h.w), Math.round(h.h));
    } else if (st.waitFor === 'tap') {
      ctx.fillStyle = `rgba(8,4,2,${TU.dim * 0.5})`;
      ctx.fillRect(0, 0, view.width, view.height);
    }
    const arrowTo = st.arrow === 'none' ? null : this.target(st.arrow ?? st.highlight)[0];
    if (arrowTo) this.drawArrow(ctx, arrowTo, now);
    const focusY = arrowTo ? arrowTo.y + arrowTo.h / 2 : view.height;
    this.drawBubble(ctx, view, st, st.bubble ?? (focusY < view.height * 0.5 ? 'bottom' : 'top'), now);
    ctx.restore();
  }

  /**
   * Hüpfender Pfeil über (oder unter) dem Ziel.
   * @param {CanvasRenderingContext2D} ctx @param {Rect} r @param {number} now
   */
  drawArrow(ctx, r, now) {
    const s = TU.arrowPixel;
    const bob = Math.round(Math.abs(Math.sin(now / 220)) * 6);
    const cx = r.x + r.w / 2 - 3.5 * s;
    const up = r.y < 8 * s + 24;
    const y = up ? r.y + r.h + 6 + bob : r.y - 8 * s - 6 - bob;
    drawBitmap(ctx, up ? ARROW_UP : ARROW_DOWN, Math.round(cx), Math.round(y), s, { o: UI.ink, '#': UI.gold });
  }

  /**
   * Knirps mit Sprechblase am unteren oder oberen Rand.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number}} view
   * @param {TutorialStep} st @param {'top' | 'bottom'} where @param {number} now
   */
  drawBubble(ctx, view, st, where, now) {
    const s = TU.knirpsPixel;
    const kw = 14 * s;
    const kh = 15 * s;
    const bw = Math.min(view.width - kw - 40, TU.bubbleWidth);
    const lines = wrapText(ctx, st.text, bw - 20, 8);
    const hint = st.waitFor === 'tap' ? 'Tippen = weiter' : '';
    const bh = 14 + lines.length * 13 + (hint ? 12 : 0);
    const shake = now - this.nudgeAt < 300 ? Math.round(Math.sin((now - this.nudgeAt) / 25) * 3) : 0;
    const x0 = Math.round((view.width - (kw + 10 + bw)) / 2) + shake;
    const yBase = where === 'bottom' ? view.height - Math.max(kh, bh) - 10 : 56;
    const bob = Math.round(Math.sin(now / 400) * 2);
    drawKnirps(ctx, x0, yBase + Math.max(0, bh - kh) + bob, s, now);
    const bx = x0 + kw + 10;
    const by = yBase;
    pixelPanel(ctx, bx, by, bw, bh, '#f3e2c0', '#fff6e0');
    // Spitze zu Knirps
    ctx.fillStyle = '#f3e2c0';
    const ty = by + bh - 14;
    for (let i = 0; i < 6; i++) ctx.fillRect(bx - 1 - i, ty + i, 1, 6 - i);
    lines.forEach((line, i) => {
      pixelText(ctx, line, bx + 10, by + 12 + i * 13, { size: 8, color: '#2a2018', outline: '#f3e2c0' });
    });
    if (hint) pixelText(ctx, hint, bx + bw - 8, by + bh - 8, { size: 5, align: 'right', color: '#8a6a4a', outline: '#f3e2c0' });
  }
}

/**
 * Bildschirm-Rechteck eines Gebäudes (Iso-Raute plus Bildhöhe).
 * @param {any} cam Kamera (viewport, x, y, zoom)
 * @param {number} fx Feld-X inkl. Rand
 * @param {number} fy
 * @param {number} size Felder
 * @param {number} height Bildhöhe in Welt-Pixeln
 * @returns {Rect}
 */
export function buildingScreenRect(cam, fx, fy, size, height) {
  const pts = [[fx, fy], [fx + size, fy], [fx, fy + size], [fx + size, fy + size]].map(([x, y]) => worldToScreen(x, y, 0, cam));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const top = Math.min(...ys) - height * cam.zoom;
  return { x: Math.min(...xs), y: top, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - top };
}
