/**
 * Szenen-Renderer (Prompt 12): zeichnet ein Dorf (Bauphase) oder einen
 * Kampf in der Iso-Ansicht. Bewegungen werden mit alpha zwischen zwei Ticks
 * interpoliert. Liest nur Zustand und Ereignisse, verändert nie die Logik.
 *
 * Ablauf pro Bild: Ansicht beschneiden → Boden (aus dem Cache) → Boden-
 * Überlagerungen (rote Zone, Bau-Raster) → Gebäude, Truppen und Geschosse
 * in EINEM nach Tiefe sortierten Durchlauf → Lebensbalken/Namen →
 * Atmosphäre (Vignette und Dunst am Bildrand).
 */
import { CONFIG } from '../config.js';
import { FP } from '../core/fixed.js';
import { BORDER } from '../core/grid.js';
import { Camera } from './camera.js';
import { GroundLayer } from './ground.js';
import { applyCamera, depthKey, fieldToIso, sortByDepth } from './iso.js';
import { SpriteCache, makeCanvas } from './sprites.js';
import {
  AIR_HEIGHT, buildingHeight, buildingSpriteSize, drawBuildingFn, drawTroopFn, troopRadius,
} from './placeholders.js';

/** Ebenen bei gleicher Tiefe: Gebäude vor Truppe vor Geschoss. */
const LAYER = Object.freeze({ building: 1, troop: 2, shot: 3 });
const BACKGROUND = '#1f2a16';

/**
 * @typedef {object} DrawBuilding
 * @property {number} id
 * @property {string} type
 * @property {number} level
 * @property {number} x Feld-Koordinate (mit Rand)
 * @property {number} y
 * @property {number} size
 * @property {boolean} [ruin]
 * @property {number} [hpFrac] 0..1, nur wenn beschädigt
 * @property {boolean} [highlight]
 */

export class SceneRenderer {
  /** @param {number} [seed] Boden-Varianten */
  constructor(seed = 1) {
    this.camera = new Camera();
    this.ground = new GroundLayer(seed);
    this.sprites = new SpriteCache();
    /** @type {{key: string, canvas: any} | null} */
    this.atmosphere = null;
    this.lastFrame = performance.now();
    this.time = 0;
    /** Bilder pro Sekunde (gleitender Mittelwert, für die Anzeige) */
    this.fps = 60;
    this.showLabels = true;
  }

  /** Kamera-Update einmal pro Bild (Trägheit, Fahrten). */
  frame() {
    const now = performance.now();
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    this.time = now;
    if (dt > 0) this.fps += (1000 / dt - this.fps) * 0.05;
    this.camera.update(dt);
  }

  /**
   * Gemeinsamer Rahmen: Ausschnitt, Kamera, Boden, dann draw(ctx), dann Atmosphäre.
   * @param {CanvasRenderingContext2D} ctx
   * @param {(ctx: CanvasRenderingContext2D) => void} drawWorld
   */
  withWorld(ctx, drawWorld) {
    const cam = this.camera;
    const v = cam.viewport;
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x, v.y, v.w, v.h);
    ctx.clip();
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(v.x, v.y, v.w, v.h);
    ctx.save();
    applyCamera(ctx, cam);
    ctx.imageSmoothingEnabled = false;
    this.ground.draw(ctx, cam.zoom);
    drawWorld(ctx);
    ctx.restore();
    this.drawAtmosphere(ctx);
    ctx.restore();
  }

  /**
   * Kampf zeichnen.
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} battle aus core/battle.js
   * @param {Map<number, {x: number, y: number}>} prev Truppen-Positionen vor dem letzten Tick
   * @param {number} alpha 0..1
   * @param {{redZone?: boolean, extra?: (ctx: CanvasRenderingContext2D) => void}} [opts]
   */
  renderBattle(ctx, battle, prev, alpha, opts = {}) {
    this.withWorld(ctx, (c) => {
      if (opts.redZone !== false && !battle.ended) this.ground.drawRedZone(c, battle.grid.deployMask(), this.time);
      opts.extra?.(c);
      /** @type {Array<{depth: number, layer: number, draw: () => void}>} */
      const list = [];
      for (const b of battle.buildings) {
        if (b.isTrap && !b.triggered) continue; // für den Angreifer unsichtbar
        if (b.hidden && !b.revealed) continue;
        if (b.isTrap && !b.alive) continue;
        const item = /** @type {DrawBuilding} */ ({
          id: b.id, type: b.type, level: b.level, x: b.x, y: b.y, size: b.size, ruin: !b.alive && !b.isWall,
          hpFrac: b.alive && b.hp100 < b.maxHp100 ? b.hp100 / b.maxHp100 : undefined,
        });
        if (!b.alive && b.isWall) continue;
        list.push({ depth: depthKey(b.x, b.y, b.size), layer: LAYER.building, draw: () => this.building(c, item) });
      }
      /** @type {Map<number, {x: number, y: number, air: boolean}>} */
      const pos = new Map();
      for (const t of battle.troops) {
        if (t.state === 'removed' || t.state === 'dead') continue;
        const p = prev.get(t.id) ?? t;
        const fx = (p.x + (t.x - p.x) * alpha) / FP;
        const fy = (p.y + (t.y - p.y) * alpha) / FP;
        pos.set(t.id, { x: fx, y: fy, air: t.air });
        const hp = t.hp100 < t.maxHp100 ? t.hp100 / t.maxHp100 : undefined;
        list.push({ depth: depthKey(fx, fy) + (t.air ? 0.5 : 0), layer: LAYER.troop,
          draw: () => this.troop(c, t.type, fx, fy, t.air, hp, t.state === 'spawning') });
      }
      this.collectShots(battle, alpha, pos, list, c);
      for (const item of sortByDepth(list)) item.draw();
      this.drawEffects(c, battle);
    });
  }

  /**
   * Dorf in der Bauphase zeichnen (Dorf-Koordinaten → Feld + BORDER).
   * @param {CanvasRenderingContext2D} ctx
   * @param {{buildings: Array<{id: number, type: string, level: number, x: number | null, y: number | null}>}} village
   * @param {{grid?: boolean, held?: {x: number, y: number, size: number, ok: boolean} | null}} [opts]
   *   held in Dorf-Koordinaten
   */
  renderVillage(ctx, village, opts = {}) {
    this.withWorld(ctx, (c) => {
      if (opts.grid) {
        const h = opts.held ? { ...opts.held, x: opts.held.x + BORDER, y: opts.held.y + BORDER } : null;
        this.ground.drawBuildGrid(c, this.camera.zoom, h);
      }
      const list = village.buildings.filter((b) => b.x !== null && b.y !== null).map((b) => {
        const size = CONFIG.buildings[b.type].size;
        const item = { id: b.id, type: b.type, level: b.level, x: /** @type {number} */ (b.x) + BORDER,
          y: /** @type {number} */ (b.y) + BORDER, size };
        return { depth: depthKey(item.x, item.y, size), layer: LAYER.building, draw: () => this.building(c, item) };
      });
      for (const item of sortByDepth(list)) item.draw();
    });
  }

  /**
   * Gebäude (Sprite aus dem Cache) plus Lebensbalken und Name.
   * @param {CanvasRenderingContext2D} ctx
   * @param {DrawBuilding} b
   */
  building(ctx, b) {
    const { w, h, ax, ay } = buildingSpriteSize(b.type);
    const anchor = fieldToIso(b.x, b.y);
    const key = `${b.type}_${b.level}${b.ruin ? '_ruine' : ''}`;
    this.sprites.drawSprite(ctx, key, drawBuildingFn(b.type, b.level, Boolean(b.ruin)), w, h,
      anchor.x, anchor.y, this.camera.zoom, ax, ay);
    if (b.ruin) return;
    const top = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, buildingHeight(b.type));
    if (b.hpFrac !== undefined) this.hpBar(ctx, top.x, top.y - 6, Math.max(10, b.size * 7), b.hpFrac);
    const cat = CONFIG.buildings[b.type].category;
    if (this.showLabels && cat !== 'wall' && cat !== 'trap' && this.camera.zoom >= 0.75) {
      const size = 7 / Math.max(1, this.camera.zoom * 0.9);
      ctx.font = `bold ${size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(30, 18, 8, 0.75)';
      ctx.fillText(CONFIG.buildings[b.type].name, top.x + 0.6, top.y + b.size * 4 + 0.6);
      ctx.fillStyle = '#fff4dc';
      ctx.fillText(CONFIG.buildings[b.type].name, top.x, top.y + b.size * 4);
    }
  }

  /**
   * Truppe: Schatten am Boden, Kugel (Sprite), Lebensbalken.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} type @param {number} fx @param {number} fy @param {boolean} air
   * @param {number | undefined} hpFrac
   * @param {boolean} spawning
   */
  troop(ctx, type, fx, fy, air, hpFrac, spawning) {
    const r = troopRadius(type);
    const ground = fieldToIso(fx, fy);
    ctx.fillStyle = air ? 'rgba(20, 12, 4, 0.22)' : 'rgba(20, 12, 4, 0.35)';
    ctx.beginPath();
    ctx.ellipse(ground.x + 1, ground.y + 1, r + 1, (r + 1) / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    const lift = air ? AIR_HEIGHT : r;
    const size = 2 * r + 2;
    if (spawning) ctx.globalAlpha = 0.5;
    this.sprites.drawSprite(ctx, `truppe_${type}`, drawTroopFn(type), size, size,
      ground.x, ground.y - lift, this.camera.zoom, size / 2, size / 2);
    ctx.globalAlpha = 1;
    if (hpFrac !== undefined) this.hpBar(ctx, ground.x, ground.y - lift - r - 3, 2 * r + 2, hpFrac);
  }

  /**
   * Geschosse der Verteidigung und der Truppen (Katapult) als Zeichenobjekte,
   * interpoliert zwischen Abschuss und Einschlag.
   * @param {any} battle
   * @param {number} alpha
   * @param {Map<number, {x: number, y: number, air: boolean}>} pos
   * @param {Array<{depth: number, layer: number, draw: () => void}>} list
   * @param {CanvasRenderingContext2D} ctx
   */
  collectShots(battle, alpha, pos, list, ctx) {
    const now = battle.tick + alpha;
    for (const p of battle.defenseProjectiles) {
      const b = battle.buildingById.get(p.from);
      if (!b) continue;
      const flight = Math.max(1, CONFIG.buildings[p.type].projectileTicks);
      const k = Math.min(1, Math.max(0, (now - (p.impactTick - flight)) / flight));
      const target = p.targetId !== null ? pos.get(p.targetId) : null;
      const tx = target ? target.x : p.x / FP;
      const ty = target ? target.y : p.y / FP;
      const th = target?.air ? AIR_HEIGHT : 4;
      const sx = b.x + b.size / 2;
      const sy = b.y + b.size / 2;
      const arc = p.type === 'moerser' ? 50 : 0;
      this.pushShot(list, ctx, sx, sy, buildingHeight(b.type), tx, ty, th, k, arc, p.type === 'moerser' ? 3 : 2);
    }
    const catapult = CONFIG.troops.katapult.projectileTicks;
    for (const p of battle.projectiles) {
      const from = pos.get(p.from);
      if (!from) continue;
      const k = Math.min(1, Math.max(0, (now - (p.impactTick - catapult)) / catapult));
      this.pushShot(list, ctx, from.x, from.y, 6, p.x / FP, p.y / FP, 4, k, 40, 3);
    }
  }

  /**
   * @param {Array<{depth: number, layer: number, draw: () => void}>} list
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} sx @param {number} sy @param {number} sh Start (Feld + Höhe)
   * @param {number} tx @param {number} ty @param {number} th Ziel
   * @param {number} k Fortschritt 0..1
   * @param {number} arc Bogenhöhe
   * @param {number} size Kunst-Pixel
   */
  pushShot(list, ctx, sx, sy, sh, tx, ty, th, k, arc, size) {
    const fx = sx + (tx - sx) * k;
    const fy = sy + (ty - sy) * k;
    const h = sh + (th - sh) * k + Math.sin(Math.PI * k) * arc;
    list.push({ depth: depthKey(fx, fy), layer: LAYER.shot, draw: () => {
      const p = fieldToIso(fx, fy, h);
      ctx.fillStyle = 'rgba(255, 200, 90, 0.35)';
      ctx.fillRect(p.x - size, p.y - size, size * 2, size * 2);
      ctx.fillStyle = '#fff1b8';
      ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
    } });
  }

  /**
   * Kurze Effekte aus den Ereignissen (Blitz, Flammen, Einschläge).
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} battle
   */
  drawEffects(ctx, battle) {
    // Ereignisse sind nach Tick geordnet: nur das Ende der Liste ansehen
    for (let i = battle.events.length - 1; i >= 0; i--) {
      const e = battle.events[i];
      if (e.tick < battle.tick - 2) break;
      if (e.t === 'shoot' && e.flightTicks === 0) {
        const b = battle.buildingById.get(e.from);
        if (!b) continue;
        const a = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, buildingHeight(b.type));
        const t = fieldToIso(e.x / FP, e.y / FP, 6);
        ctx.strokeStyle = 'rgba(200, 190, 255, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo((a.x + t.x) / 2 + 3, (a.y + t.y) / 2 - 2);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      } else if (e.t === 'impact' && e.r > 0) {
        const p = fieldToIso(e.x / FP, e.y / FP);
        const r = (e.r / FP) * (CONFIG.view.iso.tileWidth / 2);
        ctx.fillStyle = 'rgba(255, 160, 60, 0.35)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.t === 'flame') {
        const b = battle.buildingById.get(e.from);
        if (!b) continue;
        const c = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, 8);
        ctx.fillStyle = 'rgba(255, 120, 40, 0.45)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} cx Mitte @param {number} y @param {number} w @param {number} f 0..1
   */
  hpBar(ctx, cx, y, w, f) {
    const x = Math.round(cx - w / 2);
    ctx.fillStyle = 'rgba(20, 12, 6, 0.8)';
    ctx.fillRect(x - 1, Math.round(y) - 1, w + 2, 4);
    ctx.fillStyle = f > 0.5 ? '#7bd35a' : f > 0.25 ? '#e8c046' : '#e0553a';
    ctx.fillRect(x, Math.round(y), Math.max(1, Math.round(w * f)), 2);
  }

  /**
   * Vignette und warmer Dunst am Bildrand (Tiefenunschärfe-Eindruck), einmal
   * pro Ansichtsgrösse vorgezeichnet.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawAtmosphere(ctx) {
    const v = this.camera.viewport;
    const key = `${Math.round(v.w)}x${Math.round(v.h)}`;
    if (!this.atmosphere || this.atmosphere.key !== key) {
      const scale = 0.5; // weich genug, spart Speicher
      const { canvas, ctx: a } = makeCanvas(v.w * scale, v.h * scale);
      a.scale(scale, scale);
      const g = a.createRadialGradient(v.w / 2, v.h / 2, Math.min(v.w, v.h) * 0.35, v.w / 2, v.h / 2, Math.hypot(v.w, v.h) * 0.6);
      g.addColorStop(0, 'rgba(40, 22, 6, 0)');
      g.addColorStop(1, 'rgba(40, 22, 6, 0.5)');
      a.fillStyle = g;
      a.fillRect(0, 0, v.w, v.h);
      for (const [y0, y1] of [[0, v.h * 0.16], [v.h, v.h * 0.84]]) {
        const haze = a.createLinearGradient(0, y0, 0, y1);
        haze.addColorStop(0, 'rgba(255, 214, 150, 0.2)');
        haze.addColorStop(1, 'rgba(255, 214, 150, 0)');
        a.fillStyle = haze;
        a.fillRect(0, Math.min(y0, y1), v.w, Math.abs(y1 - y0));
      }
      this.atmosphere = { key, canvas };
    }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.atmosphere.canvas, v.x, v.y, v.w, v.h);
    ctx.restore();
  }
}
