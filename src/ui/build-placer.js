/**
 * Platzieren und Verschieben in der Bauphase:
 *   Neues Gebäude: hängt am Finger, Raster grün/rot, Reichweite als Kreis,
 *     nach dem Loslassen Häkchen/Kreuz; erst das Häkchen zahlt (placeNew).
 *   Mauern: nach der ersten Mauer bleibt das Werkzeug aktiv; Ziehen setzt
 *     eine gerade Linie (so viele wie Limit und Gold erlauben).
 *   Verschieben: ein Gebäude oder eine Mauer-Reihe ziehen, gratis (move bzw.
 *     arrange), mit Rückgängig-Liste.
 * Alles geht über den actionSink; hier wird nur gerechnet und gezeichnet.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { countOf, insideGrid, limitsFor, occupancy, GRID_SIZE } from '../core/village-base.js';
import { diamondPath, fieldToIso, screenToWorld } from '../render/iso.js';

const UNDO_MAX = 20;

/**
 * @typedef {object} PlacerHost
 * @property {import('../render/camera.js').Camera} camera
 * @property {() => import('../core/village-base.js').Village} village
 * @property {import('./action-sink.js').ActionSink} sink
 * @property {(text: string, error?: boolean) => void} toast
 * @property {(ids: number[]) => void} [onPlaced] nach erfolgreichem Bauen/Verschieben
 */

/**
 * @typedef {object} Held
 * @property {'new' | 'move'} kind
 * @property {string} type    Typ des Ankers
 * @property {number} level
 * @property {number} x       Anker, Dorf-Koordinaten (linke obere Ecke)
 * @property {number} y
 * @property {Array<{id: number, type: string, level: number, dx: number, dy: number}>} parts  (move)
 * @property {boolean} released  Finger losgelassen (neues Gebäude: Häkchen zeigen)
 * @property {number} [inventoryId] Gebäude aus dem Inventar (Häkchen = gratis platzieren)
 * @property {boolean} [tutorial] Gratis-Kanone des Tutorials (Häkchen = tutorialPlaceCannon)
 */

export class BuildPlacer {
  /** @param {PlacerHost} host */
  constructor(host) {
    this.host = host;
    /** @type {Held | null} */
    this.held = null;
    /** Mauer-Werkzeug aktiv (nach der ersten Mauer) */
    this.wallTool = false;
    /** @type {{x: number, y: number}[]} Vorschau der Mauer-Linie */
    this.line = [];
    /** @type {{id: number, cellX: number, cellY: number, ax: number, ay: number, lineStart?: {x: number, y: number}} | null} */
    this.drag = null;
    /** @type {Array<Array<{id: number, x: number, y: number}>>} */
    this.undoStack = [];
  }

  get active() {
    return this.held !== null || this.wallTool;
  }

  /**
   * Dorf-Feld unter einem Bildschirmpunkt.
   * @param {number} px @param {number} py
   */
  cellAt(px, py) {
    const f = screenToWorld(px, py, this.host.camera);
    return { x: Math.floor(f.x) - BORDER, y: Math.floor(f.y) - BORDER };
  }

  /**
   * Neues Gebäude aus dem Shop an den Finger hängen (oder in die Bildmitte).
   * @param {string} type
   * @param {{x: number, y: number} | null} at Bildschirmpunkt oder null
   */
  startNew(type, at) {
    const size = CONFIG.buildings[type].size;
    const v = this.host.camera.viewport;
    const c = at ? this.cellAt(at.x, at.y) : this.cellAt(v.x + v.w / 2, v.y + v.h / 2);
    const spot = this.freeSpotNear(type, c.x - Math.floor(size / 2), c.y - Math.floor(size / 2));
    this.wallTool = false;
    this.held = { kind: 'new', type, level: 1, x: spot.x, y: spot.y, parts: [], released: !at };
    if (at) this.drag = { id: -1, cellX: c.x, cellY: c.y, ax: spot.x, ay: spot.y };
  }

  /**
   * Gebäude aus dem Inventar (x = null) an die Bildmitte hängen.
   * @param {number} id
   */
  startInventory(id) {
    const b = this.host.village().buildings.find((x) => x.id === id);
    if (!b) return;
    this.startNew(b.type, null);
    if (this.held) { this.held.inventoryId = id; this.held.level = b.level; }
  }

  /**
   * Bestehende Gebäude aufnehmen (eines oder eine Mauer-Reihe).
   * @param {number[]} ids  ids[0] ist der Anker (unter dem Finger)
   * @param {{x: number, y: number}} finger Bildschirmpunkt
   */
  startMove(ids, finger) {
    const vil = this.host.village();
    const list = ids.map((id) => vil.buildings.find((b) => b.id === id)).filter((b) => b && b.x !== null);
    if (list.length === 0) return;
    const a = /** @type {any} */ (list[0]);
    this.held = {
      kind: 'move', type: a.type, level: a.level, x: a.x, y: a.y, released: false,
      parts: list.map((b) => ({ id: b.id, type: b.type, level: b.level, dx: b.x - a.x, dy: b.y - a.y })),
    };
    const c = this.cellAt(finger.x, finger.y);
    this.drag = { id: a.id, cellX: c.x, cellY: c.y, ax: a.x, ay: a.y };
  }

  /** Nächster freier Platz (spiralförmig) für ein neues Gebäude. */
  freeSpotNear(type, x, y) {
    const size = CONFIG.buildings[type].size;
    const grid = occupancy(this.host.village());
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = x + dx;
          const cy = y + dy;
          if (insideGrid(cx, cy, size) && fits(grid, cx, cy, size, new Set())) return { x: cx, y: cy };
        }
      }
    }
    return { x: Math.max(0, Math.min(GRID_SIZE - size, x)), y: Math.max(0, Math.min(GRID_SIZE - size, y)) };
  }

  /** Darf das Gehaltene am aktuellen Platz stehen? */
  heldOk() {
    const h = this.held;
    if (!h) return false;
    const vil = this.host.village();
    if (h.kind === 'new') {
      const size = CONFIG.buildings[h.type].size;
      return insideGrid(h.x, h.y, size) && fits(occupancy(vil), h.x, h.y, size, new Set());
    }
    const ignore = new Set(h.parts.map((p) => p.id));
    const grid = occupancy(vil);
    return h.parts.every((p) => {
      const size = CONFIG.buildings[p.type].size;
      return insideGrid(h.x + p.dx, h.y + p.dy, size) && fits(grid, h.x + p.dx, h.y + p.dy, size, ignore);
    });
  }

  /**
   * Finger-Ereignis, solange etwas gehalten wird oder das Mauer-Werkzeug aktiv ist.
   * @param {import('./pointer.js').GamePointerEvent} e
   * @returns {boolean}
   */
  handle(e) {
    const c = this.cellAt(e.x, e.y);
    if (e.type === 'down') {
      if (this.wallTool && !this.held) {
        this.drag = { id: -1, cellX: c.x, cellY: c.y, ax: c.x, ay: c.y, lineStart: c };
        this.line = this.wallLine(c, c);
        return true;
      }
      if (!this.held) return false;
      this.drag = { id: -1, cellX: c.x, cellY: c.y, ax: this.held.x, ay: this.held.y };
      this.held.released = false;
      return true;
    }
    const d = this.drag;
    if (!d) return false;
    if (e.type === 'move') {
      if (d.lineStart) this.line = this.wallLine(d.lineStart, c);
      else if (this.held) {
        this.held.x = d.ax + (c.x - d.cellX);
        this.held.y = d.ay + (c.y - d.cellY);
      }
      return true;
    }
    this.drag = null;
    if (e.type === 'cancel') { this.cancelDrag(); return true; }
    if (d.lineStart) { this.buildLine(); return true; }
    if (this.held?.kind === 'move') { this.finishMove(); return true; }
    if (this.held) this.held.released = true;
    return true;
  }

  /** Zweiter Finger / Abbruch während des Ziehens. */
  cancelDrag() {
    this.drag = null;
    this.line = [];
    if (this.held?.kind === 'move') this.held = null;
  }

  /** Häkchen: neues Gebäude kaufen. */
  confirm() {
    const h = this.held;
    if (!h || h.kind !== 'new') return;
    if (!this.heldOk()) { this.host.toast('Der Platz ist besetzt.'); return; }
    let action = { type: 'placeNew', building: h.type, x: h.x, y: h.y };
    if (h.inventoryId !== undefined) action = { type: 'move', id: h.inventoryId, x: h.x, y: h.y };
    if (h.tutorial) action = { type: 'tutorialPlaceCannon', x: h.x, y: h.y };
    const r = this.host.sink.apply(action);
    if (!r.ok) { this.host.toast(r.reason ?? 'Geht nicht.'); return; }
    this.host.onPlaced?.(h.inventoryId !== undefined ? [h.inventoryId] : []);
    if (h.type === 'mauer' && h.inventoryId === undefined && !h.tutorial) {
      this.wallTool = true;
      this.held = null;
      this.host.toast('Ziehe mit dem Finger eine Mauer-Linie', false);
    } else {
      this.held = null;
    }
  }

  /** Kreuz bzw. «Fertig»: Werkzeug beenden, nichts kaufen. */
  cancel() {
    this.held = null;
    this.wallTool = false;
    this.line = [];
    this.drag = null;
  }

  /** Verschieben abschliessen (gratis). */
  finishMove() {
    const h = /** @type {Held} */ (this.held);
    this.held = null;
    if (h.parts.every((p) => p.dx + h.x === this.posOf(p.id).x && p.dy + h.y === this.posOf(p.id).y)) return;
    const before = h.parts.map((p) => ({ id: p.id, ...this.posOf(p.id) }));
    const after = h.parts.map((p) => ({ id: p.id, x: h.x + p.dx, y: h.y + p.dy }));
    const r = after.length === 1
      ? this.host.sink.apply({ type: 'move', id: after[0].id, x: after[0].x, y: after[0].y })
      : this.host.sink.apply({ type: 'arrange', positions: after });
    if (!r.ok) { this.host.toast(r.reason ?? 'Geht nicht.'); return; }
    this.pushUndo(before);
    this.host.onPlaced?.(after.map((p) => p.id));
  }

  /** @param {number} id */
  posOf(id) {
    const b = this.host.village().buildings.find((x) => x.id === id);
    return { x: /** @type {number} */ (b?.x), y: /** @type {number} */ (b?.y) };
  }

  /** @param {Array<{id: number, x: number, y: number}>} positions */
  pushUndo(positions) {
    this.undoStack.push(positions);
    if (this.undoStack.length > UNDO_MAX) this.undoStack.shift();
  }

  /** Letztes Verschieben (oder Layout-Laden) zurücknehmen. Käufe nie. */
  undo() {
    const last = this.undoStack.pop();
    if (!last) return;
    const r = this.host.sink.apply({ type: 'arrange', positions: last });
    if (!r.ok) this.host.toast(`Rückgängig geht nicht: ${r.reason}`);
  }

  /**
   * Gerade Mauer-Linie (längere Achse), gekürzt auf Limit und Gold.
   * @param {{x: number, y: number}} a @param {{x: number, y: number}} b
   */
  wallLine(a, b) {
    const vil = this.host.village();
    const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    const n = horizontal ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y);
    const step = horizontal ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y);
    const allowed = (limitsFor(vil.townHallLevel).get('mauer') ?? 0) - countOf(vil, 'mauer');
    const budget = Math.min(allowed, Math.floor(vil.gold / CONFIG.buildings.mauer.cost));
    const grid = occupancy(vil);
    /** @type {{x: number, y: number}[]} */
    const out = [];
    for (let i = 0; i <= n && out.length < budget; i++) {
      const x = horizontal ? a.x + i * step : a.x;
      const y = horizontal ? a.y : a.y + i * step;
      if (insideGrid(x, y, 1) && grid[y * GRID_SIZE + x] === 0) out.push({ x, y });
    }
    return out;
  }

  /** Mauer-Linie kaufen: eine Aktion pro Mauer, Abbruch beim ersten Fehler. */
  buildLine() {
    const cells = this.line;
    this.line = [];
    let built = 0;
    for (const c of cells) {
      const r = this.host.sink.apply({ type: 'placeNew', building: 'mauer', x: c.x, y: c.y });
      if (!r.ok) { this.host.toast(r.reason ?? 'Geht nicht.'); break; }
      built += 1;
    }
    if (built > 0) this.host.onPlaced?.([]);
    if (cells.length === 0) {
      const vil = this.host.village();
      const left = (limitsFor(vil.townHallLevel).get('mauer') ?? 0) - countOf(vil, 'mauer');
      this.host.toast(left <= 0 ? 'Mauer-Limit erreicht.' : vil.gold < CONFIG.buildings.mauer.cost ? 'Nicht genug Gold.' : 'Der Platz ist besetzt.');
    }
  }

  /** Halbtransparente Vorschau für den Renderer. */
  ghosts() {
    const h = this.held;
    const alpha = CONFIG.buildUi.ghostAlpha;
    if (h) return h.parts.length ? h.parts.map((p) => ({ type: p.type, level: p.level, x: h.x + p.dx, y: h.y + p.dy, alpha }))
      : [{ type: h.type, level: h.level, x: h.x, y: h.y, alpha }];
    return this.line.map((c) => ({ type: 'mauer', level: 1, x: c.x, y: c.y, alpha }));
  }

  /** IDs, die gerade am Finger hängen (am alten Platz nicht zeichnen). */
  hidden() {
    return new Set(this.held?.parts.map((p) => p.id) ?? []);
  }

  /**
   * Felder grün/rot und Reichweite (Welt-Koordinaten).
   * @param {CanvasRenderingContext2D} ctx
   */
  drawOverlay(ctx) {
    const h = this.held;
    if (h) {
      const ok = this.heldOk();
      const parts = h.parts.length ? h.parts : [{ id: -1, type: h.type, level: 1, dx: 0, dy: 0 }];
      for (const p of parts) tiles(ctx, h.x + p.dx, h.y + p.dy, CONFIG.buildings[p.type].size, ok);
      drawRange(ctx, h.type, h.x, h.y);
    }
    for (const c of this.line) tiles(ctx, c.x, c.y, 1, true);
  }
}

/**
 * Fläche frei (ohne die Gebäude in ignore)?
 * @param {number[]} grid @param {number} x @param {number} y @param {number} size @param {Set<number>} ignore
 */
function fits(grid, x, y, size, ignore) {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const id = grid[(y + dy) * GRID_SIZE + x + dx];
      if (id !== 0 && !ignore.has(id)) return false;
    }
  }
  return true;
}

/**
 * Felder eines Gebäudes einfärben.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} size @param {boolean} ok
 */
export function tiles(ctx, x, y, size, ok) {
  const path = new Path2D();
  diamondPath(path, x + BORDER, y + BORDER, size, size);
  ctx.fillStyle = ok ? 'rgba(90, 220, 110, 0.45)' : 'rgba(235, 70, 55, 0.55)';
  ctx.fill(path);
}

/**
 * Reichweite einer Verteidigung als Kreis (im Iso-Raster eine Ellipse).
 * @param {CanvasRenderingContext2D} ctx @param {string} type @param {number} x @param {number} y
 */
export function drawRange(ctx, type, x, y) {
  const d = CONFIG.buildings[type];
  if (d.category !== 'defense' || !d.range) return;
  const c = fieldToIso(x + BORDER + d.size / 2, y + BORDER + d.size / 2);
  const k = CONFIG.view.iso.tileWidth / 2 * Math.SQRT2;
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.2;
  for (const [r, color] of [[d.range, 'rgba(255, 240, 200, 0.85)'], [d.minRange ?? 0, 'rgba(255, 120, 90, 0.8)']]) {
    if (!r) continue;
    ctx.strokeStyle = /** @type {string} */ (color);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, /** @type {number} */ (r) * k, /** @type {number} */ (r) * k / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 240, 200, 0.08)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, d.range * k, d.range * k / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
