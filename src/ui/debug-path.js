/**
 * Debug-Szene «Pfad-Test»: Schlachtfeld 30 × 30 von oben.
 * - Tippen: Mauer setzen / entfernen
 * - Lange drücken: Ziel (Kanone 3×3) setzen
 * - Doppeltipp: Start setzen
 * Der Pfad wird als Linie gezeigt, eine zu brechende Mauer rot; die rote
 * Zone (kein Absetzen) ist leicht eingefärbt.
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';
import { CONFIG } from '../config.js';
import { BattleGrid, BORDER, FIELD_SIZE, cellCoords, cellIndex } from '../core/grid.js';
import { computePath, pathCost } from '../core/pathfinding.js';
import { toFP } from '../core/fixed.js';

const TARGET_ID = 1;
const FIRST_WALL_ID = 100;
const COLORS = Object.freeze({
  village: '#3d4a2c',
  border: '#2b2a22',
  gridLine: 'rgba(0, 0, 0, 0.25)',
  noDeploy: 'rgba(200, 60, 40, 0.18)',
  wall: '#9a9384',
  target: '#e8a33d',
  start: '#5fd38d',
  path: '#ffe066',
  breakWall: '#e0403a',
});

/** Reichweiten zum Umschalten (aus CONFIG). */
const RANGES = Object.freeze([
  { label: 'Krieger', rangeFP: toFP(CONFIG.troops.krieger.range) },
  { label: 'Bogenschütze', rangeFP: toFP(CONFIG.troops.bogenschuetze.range) },
  { label: 'Katapult', rangeFP: toFP(CONFIG.troops.katapult.range) },
]);

export class DebugPathScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.buttons = [
      new Button('Zurück', () => scenes.go('sandbox')),
      new Button('Reichweite', () => {
        this.rangeIndex = (this.rangeIndex + 1) % RANGES.length;
        this.recompute();
      }),
      new Button('Leeren', () => {
        this.walls = [];
        this.recompute();
      }),
    ];
    this.reset();
  }

  reset() {
    /** @type {number[]} Mauer-Felder (Feldindex) */
    this.walls = [];
    /** Ziel: linke obere Ecke der Kanone in Feldkoordinaten */
    this.target = { cx: 14, cy: 14 };
    this.startCell = cellIndex(4, 15);
    this.rangeIndex = 0;
    /** @type {{id: number, x: number, y: number, time: number, moved: boolean, longFired: boolean} | null} */
    this.press = null;
    /** @type {{cell: number, time: number} | null} */
    this.pendingTap = null;
    this.recompute();
  }

  enter() {
    this.press = null;
    this.pendingTap = null;
    for (const b of this.buttons) b.pressedBy = null;
  }

  /** Raster neu bauen und Pfad berechnen. */
  recompute() {
    const buildings = [{ id: TARGET_ID, type: 'kanone', x: this.target.cx - BORDER, y: this.target.cy - BORDER }];
    this.walls.forEach((cell, i) => {
      const { cx, cy } = cellCoords(cell);
      buildings.push({ id: FIRST_WALL_ID + i, type: 'mauer', x: cx - BORDER, y: cy - BORDER });
    });
    this.grid = new BattleGrid(buildings);
    this.result = computePath(this.grid, this.startCell, TARGET_ID, RANGES[this.rangeIndex].rangeFP);
  }

  /** @returns {{ox: number, oy: number, cell: number}} Lage des Rasters */
  layout() {
    const { height } = this.scenes.view;
    const cell = Math.floor((height - 16) / FIELD_SIZE);
    return { ox: 8, oy: Math.floor((height - cell * FIELD_SIZE) / 2), cell };
  }

  /**
   * Feld unter einem Punkt oder -1.
   * @param {number} x
   * @param {number} y
   * @returns {number}
   */
  cellAt(x, y) {
    const { ox, oy, cell } = this.layout();
    const cx = Math.floor((x - ox) / cell);
    const cy = Math.floor((y - oy) / cell);
    if (cx < 0 || cy < 0 || cx >= FIELD_SIZE || cy >= FIELD_SIZE) return -1;
    return cellIndex(cx, cy);
  }

  /** @param {number} cell */
  isTargetCell(cell) {
    const { cx, cy } = cellCoords(cell);
    const size = CONFIG.buildings.kanone.size;
    return cx >= this.target.cx && cx < this.target.cx + size && cy >= this.target.cy && cy < this.target.cy + size;
  }

  /** @param {number} cell */
  inVillage(cell) {
    const { cx, cy } = cellCoords(cell);
    return cx >= BORDER && cy >= BORDER && cx < FIELD_SIZE - BORDER && cy < FIELD_SIZE - BORDER;
  }

  /** Tippen: Mauer setzen oder entfernen. @param {number} cell */
  toggleWall(cell) {
    if (cell < 0 || !this.inVillage(cell) || this.isTargetCell(cell) || cell === this.startCell) return;
    const i = this.walls.indexOf(cell);
    if (i >= 0) this.walls.splice(i, 1);
    else this.walls.push(cell);
    this.recompute();
  }

  /** Langes Drücken: Ziel setzen. @param {number} cell */
  setTarget(cell) {
    if (cell < 0) return;
    const size = CONFIG.buildings.kanone.size;
    const { cx, cy } = cellCoords(cell);
    const max = FIELD_SIZE - BORDER - size;
    this.target = { cx: Math.min(Math.max(cx, BORDER), max), cy: Math.min(Math.max(cy, BORDER), max) };
    this.walls = this.walls.filter((w) => !this.isTargetCell(w));
    if (this.isTargetCell(this.startCell)) this.startCell = cellIndex(0, 0);
    this.recompute();
  }

  /** Doppeltipp: Start setzen. @param {number} cell */
  setStart(cell) {
    if (cell < 0 || this.isTargetCell(cell)) return;
    this.walls = this.walls.filter((w) => w !== cell);
    this.startCell = cell;
    this.recompute();
  }

  tick() {
    const now = performance.now();
    const { longPressMs, doubleTapMs } = CONFIG.input;
    if (this.press && !this.press.moved && !this.press.longFired && now - this.press.time >= longPressMs) {
      this.press.longFired = true;
      this.pendingTap = null;
      this.setTarget(this.cellAt(this.press.x, this.press.y));
    }
    if (this.pendingTap && now - this.pendingTap.time > doubleTapMs) {
      this.toggleWall(this.pendingTap.cell);
      this.pendingTap = null;
    }
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.buttons) if (b.handle(e)) return;
    const now = performance.now();
    if (e.type === 'down' && !this.press) {
      this.press = { id: e.id, x: e.x, y: e.y, time: now, moved: false, longFired: false };
      return;
    }
    if (!this.press || e.id !== this.press.id) return;
    if (e.type === 'move') {
      const tol = CONFIG.input.tapMoveTolerance;
      if (Math.abs(e.x - this.press.x) > tol || Math.abs(e.y - this.press.y) > tol) this.press.moved = true;
      return;
    }
    const press = this.press;
    this.press = null;
    if (e.type !== 'up' || press.moved || press.longFired) return;
    const cell = this.cellAt(press.x, press.y);
    if (cell < 0) return;
    if (this.pendingTap && this.pendingTap.cell === cell && now - this.pendingTap.time <= CONFIG.input.doubleTapMs) {
      this.pendingTap = null;
      this.setStart(cell);
    } else {
      if (this.pendingTap) this.toggleWall(this.pendingTap.cell);
      this.pendingTap = { cell, time: now };
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    this.drawGrid(ctx);
    this.drawPath(ctx);
    this.drawPanel(ctx);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawGrid(ctx) {
    const { ox, oy, cell } = this.layout();
    const mask = this.grid.deployMask();
    const breakWall = this.result.breakWall;
    for (let i = 0; i < FIELD_SIZE * FIELD_SIZE; i++) {
      const { cx, cy } = cellCoords(i);
      const x = ox + cx * cell;
      const y = oy + cy * cell;
      ctx.fillStyle = this.inVillage(i) ? COLORS.village : COLORS.border;
      ctx.fillRect(x, y, cell, cell);
      if (!mask[i]) {
        ctx.fillStyle = COLORS.noDeploy;
        ctx.fillRect(x, y, cell, cell);
      }
      const id = this.grid.occupancy[i];
      if (id === TARGET_ID) {
        ctx.fillStyle = COLORS.target;
        ctx.fillRect(x, y, cell, cell);
      } else if (id !== 0) {
        ctx.fillStyle = id === breakWall ? COLORS.breakWall : COLORS.wall;
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      }
      ctx.strokeStyle = COLORS.gridLine;
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x, y, cell, cell);
    }
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawPath(ctx) {
    const { ox, oy, cell } = this.layout();
    const center = (/** @type {number} */ c) => {
      const { cx, cy } = cellCoords(c);
      return [ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell];
    };
    const path = this.result.path;
    if (path && path.length > 1) {
      ctx.strokeStyle = COLORS.path;
      ctx.lineWidth = 2;
      ctx.beginPath();
      path.forEach((c, i) => {
        const [x, y] = center(c);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    const [sx, sy] = center(this.startCell);
    ctx.fillStyle = COLORS.start;
    ctx.beginPath();
    ctx.arc(sx, sy, cell * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawPanel(ctx) {
    const { width } = this.scenes.view;
    const { ox, cell } = this.layout();
    const left = ox + FIELD_SIZE * cell + 14;
    const panelW = Math.max(120, width - left - 10);
    const cx = left + panelW / 2;
    this.buttons[0].place(cx, 28, Math.min(150, panelW), 32);
    this.buttons[1].place(cx, 68, Math.min(150, panelW), 32);
    this.buttons[2].place(cx, 108, Math.min(150, panelW), 32);
    this.buttons[1].label = RANGES[this.rangeIndex].label;
    for (const b of this.buttons) b.render(ctx);

    const r = this.result;
    const lines = [
      r.path
        ? `Weg: ${r.path.length - 1} Schritte (${(pathCost(r.path) / 10).toFixed(1)} Felder)`
        : r.breakWall !== null
          ? 'Kein Weg – rote Mauer angreifen'
          : 'Kein Weg',
      `Mauern: ${this.walls.length}`,
      '',
      'Tippen: Mauer',
      'Lang drücken: Ziel',
      'Doppeltipp: Start',
      'Rot getönt: kein Absetzen',
    ];
    ctx.fillStyle = THEME.text;
    ctx.font = `12px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => ctx.fillText(line, left, 140 + i * 17));
  }
}
