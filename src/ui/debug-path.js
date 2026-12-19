/**
 * Debug-Szene «Pfad-Test»: Schlachtfeld 30 × 30 in der Iso-Ansicht
 * (verschieben mit einem Finger, zoomen mit zwei Fingern oder Mausrad).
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
import { SceneRenderer } from '../render/scene-renderer.js';
import { fieldToIso, screenToWorld, diamondPath } from '../render/iso.js';
import { wallArms } from '../render/scene-items.js';

const TARGET_ID = 1;
const FIRST_WALL_ID = 100;
const COLORS = Object.freeze({
  start: '#5fd38d',
  path: '#ffe066',
  breakWall: 'rgba(235, 60, 50, 0.7)',
});
/** Breite der Knopf-Spalte rechts. */
const PANEL_W = 176;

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
      new Button('Mitte', () => this.renderer.camera.centerOnVillage()),
    ];
    this.renderer = new SceneRenderer(3);
    this.cameraReady = false;
    const cam = this.renderer.camera;
    cam.onTap = (px, py) => this.onTapCell(this.cellAt(px, py));
    cam.onLongPress = (px, py) => {
      this.pendingTap = null;
      this.setTarget(this.cellAt(px, py));
    };
    cam.onDoubleTap = () => {}; // Doppeltipp = Start setzen (in onTapCell)
    this.reset();
  }

  reset() {
    /** @type {number[]} Mauer-Felder (Feldindex) */
    this.walls = [];
    /** Ziel: linke obere Ecke der Kanone in Feldkoordinaten */
    this.target = { cx: 14, cy: 14 };
    this.startCell = cellIndex(4, 15);
    this.rangeIndex = 0;
    /** @type {{cell: number, time: number} | null} */
    this.pendingTap = null;
    this.recompute();
  }

  enter() {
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

  /** Bildbereich der Iso-Ansicht links der Knöpfe. */
  updateViewport() {
    const { width, height } = this.scenes.view;
    this.renderer.camera.setViewport(0, 0, width - PANEL_W - 8, height);
    if (!this.cameraReady) {
      this.renderer.camera.reset();
      this.cameraReady = true;
    }
  }

  /**
   * Feld unter einem Bildschirmpunkt (über screenToWorld) oder -1.
   * @param {number} x
   * @param {number} y
   * @returns {number}
   */
  cellAt(x, y) {
    const f = screenToWorld(x, y, this.renderer.camera);
    const cx = Math.floor(f.x);
    const cy = Math.floor(f.y);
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
    if (this.pendingTap && performance.now() - this.pendingTap.time > CONFIG.input.doubleTapMs) {
      this.toggleWall(this.pendingTap.cell);
      this.pendingTap = null;
    }
  }

  /**
   * Tipp auf ein Feld: zweiter Tipp aufs selbe Feld = Start, sonst Mauer
   * (verzögert, damit ein Doppeltipp keine Mauer setzt).
   * @param {number} cell
   */
  onTapCell(cell) {
    if (cell < 0) return;
    const now = performance.now();
    if (this.pendingTap && this.pendingTap.cell === cell && now - this.pendingTap.time <= CONFIG.input.doubleTapMs) {
      this.pendingTap = null;
      this.setStart(cell);
    } else {
      if (this.pendingTap) this.toggleWall(this.pendingTap.cell);
      this.pendingTap = { cell, time: now };
    }
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) {
    if (this.renderer.camera.contains(e.x, e.y)) this.renderer.camera.onWheel(e);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.buttons) if (b.handle(e)) return;
    this.renderer.camera.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    this.updateViewport();
    this.renderer.frame();
    this.renderer.withWorld(ctx, (c) => this.drawWorld(c));
    this.drawPanel(ctx);
  }

  /**
   * Feld in Welt-Koordinaten: rote Zone, Pfad, Gebäude (nach Tiefe), Start.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawWorld(ctx) {
    const r = this.renderer;
    r.ground.drawRedZone(ctx, this.grid.deployMask(), r.time);
    const breakWall = this.result.breakWall;
    const items = this.grid.buildings.map((b) => ({ b, depth: b.x + b.y + 2 * (b.size - 1) + 1 }))
      .sort((a, b) => a.depth - b.depth);
    const path = this.result.path;
    if (path && path.length > 1) {
      ctx.strokeStyle = COLORS.path;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach((c, i) => {
        const { cx, cy } = cellCoords(c);
        const p = fieldToIso(cx + 0.5, cy + 0.5);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    if (breakWall !== null) {
      const w = this.grid.buildings.find((b) => b.id === breakWall);
      if (w) {
        ctx.fillStyle = COLORS.breakWall;
        ctx.beginPath();
        diamondPath(ctx, w.x - 0.3, w.y - 0.3, w.size + 0.6);
        ctx.fill();
      }
    }
    const { cx, cy } = cellCoords(this.startCell);
    const s = fieldToIso(cx + 0.5, cy + 0.5);
    ctx.fillStyle = 'rgba(20, 12, 4, 0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x + 1, s.y + 1, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Mauern verbinden sich mit ihren Nachbarn (Autotiling)
    const walls = new Set(items.filter(({ b }) => b.type === 'mauer').map(({ b }) => `${b.x},${b.y}`));
    const levelAt = (/** @type {number} */ x, /** @type {number} */ y) => (walls.has(`${x},${y}`) ? 1 : 0);
    for (const { b } of items) {
      r.building(ctx, { id: b.id, type: b.type, level: 1, x: b.x, y: b.y, size: b.size, team: 'rot',
        ...(b.type === 'mauer' ? { arms: wallArms(levelAt, b.x, b.y, 1) } : {}) });
    }
    ctx.fillStyle = COLORS.start;
    ctx.beginPath();
    ctx.arc(s.x, s.y - 5, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawPanel(ctx) {
    const { width } = this.scenes.view;
    const left = width - PANEL_W;
    const panelW = PANEL_W - 10;
    const cx = left + panelW / 2;
    this.buttons.forEach((b, i) => b.place(cx, 24 + i * 36, panelW, 30));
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
      'Rot schraffiert: kein Absetzen',
      '1 Finger ziehen: verschieben',
      '2 Finger / Mausrad: Zoom',
    ];
    ctx.fillStyle = THEME.text;
    ctx.font = `12px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => ctx.fillText(line, left, 24 + this.buttons.length * 36 + i * 17));
  }
}
