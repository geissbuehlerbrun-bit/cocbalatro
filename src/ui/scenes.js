/**
 * Einfacher Szenen-Manager.
 *
 * Eine Szene ist ein Objekt mit (alle optional):
 *   enter(params), exit(), tick(), render(ctx, alpha), onPointer(event)
 * Szenen bekommen beim Registrieren den Manager als `scenes` und die
 * aktuelle Ansicht über `scenes.view`.
 * Jeder Wechsel zeigt ein kurzes Pixel-Wischen (transition.js, Prompt 24).
 */
import { PixelWipe } from './transition.js';

/**
 * @typedef {object} Scene
 * @property {(params?: object) => void} [enter]
 * @property {() => void} [exit]
 * @property {() => void} [tick]
 * @property {(ctx: CanvasRenderingContext2D, alpha: number) => void} [render]
 * @property {(event: import('./pointer.js').GamePointerEvent) => void} [onPointer]
 * @property {(event: {x: number, y: number, deltaY: number}) => void} [onWheel] Mausrad (Desktop)
 */

export class SceneManager {
  constructor() {
    /** @type {Map<string, Scene>} */
    this.registry = new Map();
    /** @type {Scene | null} */
    this.current = null;
    /** @type {string} */
    this.currentName = '';
    /** @type {import('../render/canvas.js').View} */
    this.view = { width: 0, height: 0, scale: 1, pixelRatio: 1 };
    /** @type {{tick: () => void} | null} läuft unabhängig von der Szene mit (Match-Controller) */
    this.ticker = null;
    /** @type {import('./tutorial.js').TutorialOverlay | null} liegt über jeder Szene */
    this.overlay = null;
    /** @type {{render: (ctx: CanvasRenderingContext2D, view: any) => void, pointer: (e: any) => boolean} | null}
     *  Netz-Match: Verbindungs-Banner und Netz-Test (Prompt 22) */
    this.net = null;
    /** @type {{render: (ctx: CanvasRenderingContext2D, view: any) => void, pointer: (e: any) => boolean} | null}
     *  Leiste ganz oben (Update verfügbar, Prompt 25) */
    this.banner = null;
    this.wipe = new PixelWipe();
    /** @type {Map<number, {id: number, x: number, y: number}>} gerade gedrückte Finger */
    this.down = new Map();
    /** @type {HTMLCanvasElement | null} zuletzt bemaltes Canvas (für das Wischen) */
    this.canvas = null;
  }

  /**
   * Meldet eine Szene unter einem Namen an.
   * @param {string} name
   * @param {Scene} scene
   */
  add(name, scene) {
    this.registry.set(name, scene);
  }

  /**
   * Wechselt zur Szene `name`.
   * @param {string} name
   * @param {object} [params]
   */
  go(name, params = {}) {
    const next = this.registry.get(name);
    if (!next) throw new Error(`Unbekannte Szene: ${name}`);
    // Finger, die noch liegen, für die alte Szene beenden – sonst merkt sie
    // sie sich bis zum nächsten Betreten (Geister-Finger, nur noch Zoom)
    for (const p of this.down.values()) this.current?.onPointer?.({ type: 'cancel', id: p.id, x: p.x, y: p.y, isPrimary: false, pointers: [] });
    this.down.clear();
    this.current?.exit?.();
    if (this.current) this.wipe.begin(this.canvas);
    this.current = next;
    this.currentName = name;
    next.enter?.(params);
  }

  /** Ein Logik-Tick der aktiven Szene. */
  tick() {
    this.ticker?.tick();
    this.current?.tick?.();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha Interpolationsfaktor 0..1 zwischen zwei Ticks
   */
  render(ctx, alpha) {
    this.canvas = /** @type {HTMLCanvasElement} */ (ctx.canvas ?? null);
    this.current?.render?.(ctx, alpha);
    this.wipe.render(ctx, this.view);
    this.overlay?.render(ctx, this.view);
    this.net?.render(ctx, this.view);
    this.banner?.render(ctx, this.view);
  }

  /**
   * Ereignis für das Tutorial-Overlay (z. B. 'troopDeployed').
   * @param {string} name
   */
  emit(name) {
    this.overlay?.emit(name);
  }

  /** @param {import('./pointer.js').GamePointerEvent} event */
  pointer(event) {
    if (event.type === 'down' || (event.type === 'move' && this.down.has(event.id))) this.down.set(event.id, { id: event.id, x: event.x, y: event.y });
    else if (event.type === 'up' || event.type === 'cancel') this.down.delete(event.id);
    if (this.banner?.pointer(event)) return;
    if (this.net?.pointer(event)) return;
    if (this.overlay?.pointer(event)) return;
    this.current?.onPointer?.(event);
  }

  /** @param {{x: number, y: number, deltaY: number}} event */
  wheel(event) {
    this.current?.onWheel?.(event);
  }
}
