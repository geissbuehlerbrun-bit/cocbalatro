/**
 * Szene «Galerie» (Prompt 13): alle Gebäude in allen Stufen nebeneinander,
 * darunter eine Mauer-Teststrecke mit allen 16 Formen und gemischten Stufen.
 * Zum Prüfen des Looks. Verschieben/Zoomen wie im Kampf-Test, langes Drücken
 * zeigt die Info-Blase. Drehbare Aufbauten drehen sich, Geschütze schiessen
 * zum Schein (Rückstoss, Rauch), Lager laufen durch alle Füllstände.
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';
import { CONFIG } from '../config.js';
import { buildingStats } from '../core/village-stats.js';
import { SceneRenderer } from '../render/scene-renderer.js';
import { depthKey, fieldToIso, sortByDepth } from '../render/iso.js';
import { ART } from '../render/buildings/index.js';
import { drawTrapFx } from '../render/buildings/traps.js';
import { wallArms, wallDamage } from '../render/scene-items.js';

const TOP = 30;
/** Spaltenabstand und Abstand links für die Zeilennamen (Welt-Pixel). */
const COL = 140;
const LEFT = 120;
const ROWS = Object.freeze([
  ['kanone', 'bogenturm', 'moerser', 'luftabwehr', 'flammenwerfer', 'blitzturm', 'ballista'],
  ['kaserne', 'armeelager', 'labor', 'rathaus'],
  ['goldmine', 'energiegenerator', 'goldlager', 'energiespeicher'],
  ['bombe', 'federfalle', 'luftmine'],
  ['kobold_rathaus', 'kobold_huette', 'kobold_goldlager', 'kobold_energiespeicher'],
].flat());
const DAMAGE = Object.freeze([
  { label: 'heil', frac: 1 }, { label: '40 % HP', frac: 0.4 }, { label: '20 % HP', frac: 0.2 },
  { label: 'zerstört', frac: 0 },
]);
const TEAMS = /** @type {const} */ (['blau', 'rot']);

/**
 * Feld-Ecke eines Gebäudes, dessen Grundflächen-Mitte bei Welt (sx, sy) liegt.
 * @param {number} sx @param {number} sy @param {number} size
 */
function fieldAt(sx, sy, size) {
  return { x: (sx / 16 + sy / 8) / 2 - size / 2, y: (sy / 8 - sx / 16) / 2 - size / 2 };
}

export class GalleryScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.damage = 0;
    this.team = 0;
    this.wallLevel = 5;
    this.buttons = [
      new Button('Zurück', () => scenes.go('sandbox')),
      new Button('', () => { this.damage = (this.damage + 1) % DAMAGE.length; }),
      new Button('', () => { this.team = (this.team + 1) % TEAMS.length; }),
      new Button('', () => { this.wallLevel = (this.wallLevel % 5) + 1; this.layout(); }),
    ];
    this.renderer = new SceneRenderer(3);
    const cam = this.renderer.camera;
    cam.onLongPress = (px, py) => this.renderer.showInfoAt(px, py);
    cam.onDoubleTap = () => {};
    this.cameraReady = false;
    this.layout();
  }

  /** Plätze aller Gebäude und Mauern berechnen. */
  layout() {
    /** @type {Array<{type: string, level: number, x: number, y: number, size: number, id: number}>} */
    this.slots = [];
    /** @type {Array<{text: string, x: number, y: number, big?: boolean}>} */
    this.labels = [];
    let y = 30;
    let id = 1;
    let maxX = 0;
    for (const type of ROWS) {
      const def = CONFIG.buildings[type];
      const top = ART[type]?.top ?? 40;
      const rowY = y + top;
      this.labels.push({ text: def.name, x: 10, y: rowY, big: true });
      const levels = def.category === 'trap' ? def.maxLevel + 1 : def.maxLevel;
      for (let L = 1; L <= levels; L++) {
        const sx = LEFT + (L - 1) * COL + COL / 2;
        const f = fieldAt(sx, rowY, def.size);
        this.slots.push({ type, level: Math.min(L, def.maxLevel), x: f.x, y: f.y, size: def.size, id: id++,
          ...(L > def.maxLevel ? { trigger: true } : {}) });
        this.labels.push({ text: L > def.maxLevel ? 'Auslösen' : `St. ${L}`, x: sx, y: rowY + def.size * 8 + 12 });
        maxX = Math.max(maxX, sx + COL / 2);
      }
      y = rowY + def.size * 8 + 26;
    }
    // Mauer-Teststrecke: Raster ab einem ganzzahligen Feld unterhalb der Gebäude
    const o = Math.ceil((y + 60) / 16);
    this.labels.push({ text: `Mauer: alle 16 Formen (Stufe ${this.wallLevel})`, x: 10, y: (2 * o) * 8 - 30, big: true });
    /** @type {Map<string, number>} */
    this.walls = new Map();
    const put = (/** @type {number} */ x, /** @type {number} */ y2, /** @type {number} */ L) => this.walls.set(`${x},${y2}`, L);
    for (let m = 0; m < 16; m++) {
      const row = Math.floor(m / 8);
      const j = m % 8;
      const cx = o + 2 + 3 * j + 4 * row;
      const cy = o + 2 - 3 * j + 4 * row;
      put(cx, cy, this.wallLevel);
      if (m & 1) put(cx, cy - 1, this.wallLevel);
      if (m & 2) put(cx + 1, cy, this.wallLevel);
      if (m & 4) put(cx, cy + 1, this.wallLevel);
      if (m & 8) put(cx - 1, cy, this.wallLevel);
      const p = fieldToIso(cx + 0.5, cy + 0.5);
      this.labels.push({ text: `${m}: ${['N', 'O', 'S', 'W'].filter((_, b) => m & (1 << b)).join('') || '–'}`, x: p.x, y: p.y + 26 });
    }
    // Gemischte Stufen: gerade Linie (je 3 Felder pro Stufe) und ein Ring mit T-Stücken
    const lx = o + 16;
    const ly = o + 8;
    const p0 = fieldToIso(lx, ly);
    this.labels.push({ text: 'Gemischte Stufen 1–5 (Übergang zur tieferen Stufe)', x: p0.x - 120, y: p0.y - 30, big: true });
    for (let i = 0; i < 15; i++) put(lx + i, ly, 1 + Math.floor(i / 3));
    const rx = lx + 2;
    const ry = ly + 4;
    let k = 0;
    for (let x = rx; x <= rx + 9; x++) { put(x, ry, 1 + (k++ % 5)); put(x, ry + 6, 5 - (k % 5)); }
    for (let y2 = ry + 1; y2 < ry + 6; y2++) { put(rx, y2, 1 + (y2 % 5)); put(rx + 9, y2, 5 - (y2 % 5)); put(rx + 4, y2, y2 % 2 ? 5 : 2); }
    for (let x = rx + 5; x < rx + 9; x++) put(x, ry + 3, x % 2 ? 4 : 3);
    const all = [...this.walls.keys()].map((key) => key.split(',').map(Number));
    const xs = all.map(([x, y2]) => fieldToIso(x, y2));
    this.bounds = {
      x0: Math.min(0, ...xs.map((p) => p.x - 40)), y0: 0,
      x1: Math.max(maxX, ...xs.map((p) => p.x + 40)),
      y1: Math.max(...xs.map((p) => p.y + 40)),
    };
    this.renderer.camera.bounds = this.bounds;
  }

  enter() {
    for (const b of this.buttons) b.pressedBy = null;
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
   */
  render(ctx) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    const r = this.renderer;
    const cam = r.camera;
    cam.setViewport(0, TOP, width, height - TOP);
    if (!this.cameraReady) {
      cam.zoom = 0.8;
      cam.x = cam.viewport.w / 2 / cam.zoom;
      cam.y = cam.viewport.h / 2 / cam.zoom;
      cam.clamp();
      this.cameraReady = true;
    }
    r.frame();
    const t = r.time;
    const dmg = DAMAGE[this.damage];
    const team = TEAMS[this.team];
    r.withWorld(ctx, (c) => {
      this.drawFloor(c);
      /** @type {any[]} */
      const items = [];
      /** @type {Array<{depth: number, layer: number, draw: () => void}>} */
      const list = [];
      for (const s of this.slots) {
        const def = CONFIG.buildings[s.type];
        const trap = def.category === 'trap';
        const max = trap ? 0 : buildingStats(s.type, s.level).hp100 / 100;
        if (/** @type {any} */ (s).trigger) {
          const g = fieldToIso(s.x + 0.5, s.y + 0.5);
          const cyc = (t + s.id * 200) % 1600;
          const phase = s.type === 'bombe' ? (cyc < 600 ? 'fuse' : 'explode') : s.type === 'federfalle' ? 'spring' : 'explode';
          list.push({ depth: 1e9, layer: 3, draw: () => drawTrapFx(c, /** @type {any} */ (s.type), phase, g.x, g.y,
            s.type === 'bombe' && cyc >= 600 ? cyc - 600 : cyc % 900, 24) });
          continue;
        }
        const item = {
          ...s, team: def.kobold ? 'kobold' : team, fill: Math.floor(t / 900 + s.id) % 5,
          dir: Math.floor(t / 650) % 8, shotMs: (t + s.id * 300) % 2200,
          hp: max * dmg.frac, maxHp: max, ruin: dmg.frac === 0 && !trap, alpha: trap ? 0.55 : undefined,
        };
        items.push(item);
        list.push({ depth: depthKey(s.x, s.y, s.size), layer: 1, draw: () => r.building(c, item) });
      }
      const levelAt = (/** @type {number} */ x, /** @type {number} */ y) => this.walls.get(`${x},${y}`) ?? 0;
      for (const [key, L] of this.walls) {
        const [x, y] = key.split(',').map(Number);
        const max = buildingStats('mauer', L).hp100 / 100;
        const item = { id: 10000 + x * 100 + y, type: 'mauer', level: L, x, y, size: 1, hp: max * dmg.frac, maxHp: max,
          arms: wallArms(levelAt, x, y, L), dmg: wallDamage(dmg.frac * 100, 100),
          ...(dmg.frac === 0 ? { rubbleMs: 0 } : {}) };
        items.push(item);
        list.push({ depth: depthKey(x, y, 1), layer: 1, draw: () => r.building(c, item) });
      }
      r.lastItems = items;
      for (const e of sortByDepth(list)) e.draw();
      this.drawLabels(c);
    }, false);
    this.drawTopBar(ctx, width, dmg.label, team);
  }

  /**
   * Heller Untergrund: Grasrauten unter jedem Platz.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawFloor(ctx) {
    ctx.fillStyle = '#2c3a1f';
    const b = this.bounds;
    ctx.fillRect(b.x0 - 2000, -2000, b.x1 - b.x0 + 4000, b.y1 + 4000);
    for (const s of this.slots) {
      const g = fieldToIso(s.x + s.size / 2, s.y + s.size / 2);
      const hw = s.size * 16 + 4;
      ctx.fillStyle = '#5d8433';
      ctx.beginPath();
      ctx.moveTo(g.x - hw, g.y);
      ctx.lineTo(g.x, g.y - hw / 2);
      ctx.lineTo(g.x + hw, g.y);
      ctx.lineTo(g.x, g.y + hw / 2);
      ctx.closePath();
      ctx.fill();
    }
    for (const key of this.walls.keys()) {
      const [x, y] = key.split(',').map(Number);
      const g = fieldToIso(x + 0.5, y + 0.5);
      ctx.fillStyle = '#4f7a2c';
      ctx.beginPath();
      ctx.moveTo(g.x - 17, g.y);
      ctx.lineTo(g.x, g.y - 8.5);
      ctx.lineTo(g.x + 17, g.y);
      ctx.lineTo(g.x, g.y + 8.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawLabels(ctx) {
    ctx.textBaseline = 'middle';
    for (const l of this.labels) {
      ctx.font = l.big ? 'bold 11px system-ui, sans-serif' : '9px system-ui, sans-serif';
      ctx.textAlign = l.big ? 'left' : 'center';
      ctx.fillStyle = 'rgba(10, 6, 2, 0.7)';
      ctx.fillText(l.text, l.x + 1, l.y + 1);
      ctx.fillStyle = l.big ? '#ffe9b8' : '#e8dcc0';
      ctx.fillText(l.text, l.x, l.y);
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {number} width
   * @param {string} dmgLabel @param {string} team
   */
  drawTopBar(ctx, width, dmgLabel, team) {
    ctx.fillStyle = THEME.backgroundLight;
    ctx.fillRect(0, 0, width, TOP);
    ctx.fillStyle = THEME.text;
    ctx.font = `bold 15px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Galerie', 10, TOP / 2);
    const labels = ['Zurück', `Schaden: ${dmgLabel}`, `Banner: ${team}`, `Mauer St. ${this.wallLevel}`];
    const w = [70, 130, 110, 100];
    let x = width - 8;
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      x -= w[i];
      this.buttons[i].label = labels[i];
      this.buttons[i].place(x + w[i] / 2, TOP / 2, w[i] - 6, TOP - 6);
      this.buttons[i].render(ctx);
    }
    ctx.font = `11px ${THEME.font}`;
    ctx.fillStyle = THEME.textDim;
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(this.renderer.fps)} FPS`, 80, TOP / 2);
  }
}
