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
import { BORDER } from '../core/grid.js';
import { buildingStats } from '../core/village-stats.js';
import { Camera } from './camera.js';
import { GroundLayer } from './ground.js';
import { applyCamera, depthKey, fieldToIso, screenToWorld, sortByDepth, worldToScreen } from './iso.js';
import { SpriteCache, makeCanvas } from './sprites.js';
import { BuildingArtist } from './building-renderer.js';
import { artHeight } from './buildings/index.js';
import { LAYER, collectTrapFx } from './battle-fx.js';
import { TroopArtist } from './troops/troop-artist.js';
import { FxDirector } from './fx/director.js';
import { battleItems, scanRecent, villageItems } from './scene-items.js';

const BACKGROUND = '#1f2a16';
/** So lange bleibt die Info-Blase nach dem langen Drücken stehen (ms). */
const INFO_MS = 3500;

/**
 * @typedef {import('./building-renderer.js').ArtItem & {hp?: number, maxHp?: number}} DrawBuilding
 * hp/maxHp in HP (nicht ×100); Lebensbalken nur, wenn beschädigt.
 */

export class SceneRenderer {
  /** @param {number} [seed] Boden-Varianten */
  constructor(seed = 1) {
    this.camera = new Camera();
    this.ground = new GroundLayer(seed);
    this.sprites = new SpriteCache();
    this.artist = new BuildingArtist(this.sprites);
    this.troops = new TroopArtist();
    this.fx = new FxDirector();
    this.dt = 0;
    /** letzte Richtung der drehbaren Aufbauten je Gebäude */
    /** @type {Map<number, number>} */
    this.dirs = new Map();
    /** zuletzt gezeichnete Gebäude (für das lange Drücken) */
    /** @type {DrawBuilding[]} */
    this.lastItems = [];
    /** @type {{item: DrawBuilding, until: number} | null} */
    this.info = null;
    /** @type {{key: string, canvas: any} | null} */
    this.atmosphere = null;
    this.lastFrame = performance.now();
    this.time = 0;
    /** Bilder pro Sekunde (gleitender Mittelwert, für die Anzeige) */
    this.fps = 60;
    /** Namen über den Gebäuden (nur Debug, die Pixel-Art ist erkennbar genug) */
    this.showLabels = false;
  }

  /** Kamera-Update einmal pro Bild (Trägheit, Fahrten). */
  frame() {
    const now = performance.now();
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    this.time = now;
    this.dt = dt;
    if (dt > 0) this.fps += (1000 / dt - this.fps) * 0.05;
    this.camera.update(dt);
    // Grafikqualität (Prompt 24): Anteil der Partikel, Leucht-Effekte
    this.artist.glow = this.fx.options.glow ?? true;
    this.fx.pool.keep = this.fx.options.particles ?? 1;
  }

  /**
   * Gemeinsamer Rahmen: Ausschnitt, Kamera, Boden, dann draw(ctx), dann Atmosphäre.
   * @param {CanvasRenderingContext2D} ctx
   * @param {(ctx: CanvasRenderingContext2D) => void} drawWorld
   * @param {boolean} [ground] Spielfeld-Boden zeichnen (Galerie: nein)
   * @param {{x: number, y: number}} [shake] Bildschirmwackeln in Pixeln
   */
  withWorld(ctx, drawWorld, ground = true, shake = { x: 0, y: 0 }) {
    const cam = this.camera;
    const v = cam.viewport;
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x, v.y, v.w, v.h);
    ctx.clip();
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(v.x, v.y, v.w, v.h);
    ctx.save();
    if (shake.x || shake.y) ctx.translate(shake.x, shake.y);
    applyCamera(ctx, cam);
    ctx.imageSmoothingEnabled = false;
    if (ground) this.ground.draw(ctx, cam.zoom);
    drawWorld(ctx);
    ctx.restore();
    this.drawAtmosphere(ctx);
    this.drawInfo(ctx);
    ctx.restore();
  }

  /**
   * Kampf zeichnen.
   * @param {CanvasRenderingContext2D} ctx
   * @param {any} battle aus core/battle.js
   * @param {Map<number, {x: number, y: number}>} prev Truppen-Positionen vor dem letzten Tick
   * @param {number} alpha 0..1
   * @param {{redZone?: boolean, redFlash?: number, extra?: (ctx: CanvasRenderingContext2D) => void,
   *   team?: import('./palette.js').TeamColor, attacker?: 'blau'|'rot',
   *   players?: number[]}} [opts] redFlash = 0..1 rotes Aufblinken der Zone, team = Bannerfarbe des Verteidigers, attacker = Farbe der
   *   Angreifer-Seite, players = 2vs2: Spieler-IDs der Angreifer (erster hell, zweiter dunkel)
   */
  renderBattle(ctx, battle, prev, alpha, opts = {}) {
    const now = battle.tick + alpha;
    const style = teamStyle(opts.attacker ?? 'blau', opts.players);
    const { infos, views } = this.troops.collect(battle, prev, alpha, this.time, this.fx);
    this.fx.sync(battle, this.time, infos);
    this.fx.update(this.dt, now);
    const hpBar = this.hpBar.bind(this);
    this.withWorld(ctx, (c) => {
      if (opts.redZone !== false && !battle.ended) this.ground.drawRedZone(c, battle.grid.deployMask(), this.time, opts.redFlash ?? 0);
      opts.extra?.(c);
      this.fx.drawGround(c, battle, now, style.colorOf);
      /** @type {import('./battle-fx.js').DrawEntry[]} */
      const list = [];
      for (const v of views) {
        list.push({ depth: depthKey(v.info.x, v.info.y) + (v.info.air ? 0.5 : 0), layer: LAYER.troop,
          draw: () => this.troops.draw(c, v, style, hpBar) });
      }
      for (const d of this.fx.dying) {
        list.push({ depth: depthKey(d.info.x, d.info.y), layer: LAYER.troop,
          draw: () => this.troops.drawDying(c, d, this.time, style) });
      }
      const recent = scanRecent(battle, 30);
      const items = battleItems(battle, now, recent, infos, this.dirs, this.time, opts.team);
      /** @type {DrawBuilding[]} */
      const drawn = [];
      for (const it of items) {
        const b = battle.buildingById.get(it.id);
        const item = /** @type {DrawBuilding} */ ({ ...it, hp: b.hp100 / 100, maxHp: b.maxHp100 / 100 });
        if (!it.ruin && it.rubbleMs === undefined) drawn.push(item);
        list.push({ depth: depthKey(it.x, it.y, it.size), layer: LAYER.building, draw: () => this.building(c, item) });
      }
      this.lastItems = drawn;
      collectTrapFx(battle, now, recent.traps, list, c);
      for (const entry of sortByDepth(list)) entry.draw();
      for (const f of this.fx.flings) this.troops.drawFling(c, f, this.time, style);
      this.fx.drawTop(c, now);
    }, true, this.fx.shakeOffset(this.time));
  }

  /**
   * Dorf in der Bauphase zeichnen (Dorf-Koordinaten → Feld + BORDER).
   * @param {CanvasRenderingContext2D} ctx
   * @param {{buildings: Array<{id: number, type: string, level: number, x: number | null, y: number | null}>}} village
   * @param {{grid?: boolean, held?: {x: number, y: number, size: number, ok: boolean} | null,
   *   team?: import('./palette.js').TeamColor, fill?: (b: any) => number, hide?: Set<number>,
   *   ghosts?: Array<{type: string, level: number, x: number, y: number, alpha: number, arms?: object}>,
   *   under?: (ctx: CanvasRenderingContext2D) => void, over?: (ctx: CanvasRenderingContext2D) => void}} [opts]
   *   fill: Füllstand 0..4 der Lager; held und ghosts in Dorf-Koordinaten; hide = nicht zeichnen
   *   (wird gerade verschoben); ghosts = halbtransparente Vorschau (Bauen, Verschieben, Upgrade);
   *   under/over = eigene Zeichnungen in Welt-Koordinaten vor bzw. nach den Gebäuden
   */
  renderVillage(ctx, village, opts = {}) {
    this.withWorld(ctx, (c) => {
      if (opts.grid) {
        const h = opts.held ? { ...opts.held, x: opts.held.x + BORDER, y: opts.held.y + BORDER } : null;
        this.ground.drawBuildGrid(c, this.camera.zoom, h);
      }
      opts.under?.(c);
      const items = villageItems(village, { team: opts.team, fill: opts.fill, t: this.time }).map((it) => {
        const max = CONFIG.buildings[it.type].category === 'trap' ? 0 : buildingStats(it.type, it.level).hp100 / 100;
        return /** @type {DrawBuilding} */ ({ ...it, hp: max, maxHp: max });
      });
      this.lastItems = items;
      const list = items.filter((item) => !opts.hide?.has(item.id))
        .map((item) => ({ depth: depthKey(item.x, item.y, item.size), layer: LAYER.building,
          draw: () => this.building(c, item) }));
      for (const g of opts.ghosts ?? []) {
        const size = CONFIG.buildings[g.type].size;
        /** @type {DrawBuilding} */
        const item = { id: -1, type: g.type, level: g.level, x: g.x + BORDER, y: g.y + BORDER, size,
          team: opts.team ?? 'blau', fill: 3, dir: 1, arms: /** @type {any} */ (g.arms ?? { n: 0, e: 0, s: 0, w: 0 }) };
        list.push({ depth: depthKey(item.x, item.y, size) + 0.01, layer: LAYER.building, draw: () => {
          c.save();
          c.globalAlpha = g.alpha;
          this.artist.draw(c, { ...item, alpha: g.alpha }, this.time);
          c.restore();
        } });
      }
      for (const entry of sortByDepth(list)) entry.draw();
      opts.over?.(c);
    });
  }

  /**
   * Gebäude als kleines Bild (Shop-Karten), Mittelpunkt x/y in Bildschirm-Koordinaten.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} type @param {number} level @param {number} x @param {number} y @param {number} scale
   * @param {import('./palette.js').TeamColor} [team]
   */
  buildingIcon(ctx, type, level, x, y, scale, team = 'blau') {
    const size = CONFIG.buildings[type].size;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    this.artist.draw(ctx, /** @type {any} */ ({ id: -1, type, level, x: -size / 2, y: -size / 2, size, team, fill: 3,
      dir: 1, arms: { n: 0, e: 1, s: 0, w: 1 } }), this.time);
    ctx.restore();
  }

  /**
   * Gebäude (Pixel-Art) plus Lebensbalken (nur wenn beschädigt) und Name.
   * @param {CanvasRenderingContext2D} ctx
   * @param {DrawBuilding} b
   */
  building(ctx, b) {
    this.artist.draw(ctx, b, this.time);
    if (b.ruin || b.rubbleMs !== undefined) return;
    const top = fieldToIso(b.x + b.size / 2, b.y + b.size / 2, artHeight(b.type, b.level));
    if (b.hp !== undefined && b.maxHp && b.hp < b.maxHp) {
      this.hpBar(ctx, top.x, top.y - 6, Math.max(10, b.size * 7), b.hp / b.maxHp);
    }
    const cat = CONFIG.buildings[b.type].category;
    if (this.showLabels && cat !== 'wall' && cat !== 'trap' && this.camera.zoom >= 0.75) {
      const size = 7 / Math.max(1, this.camera.zoom * 0.9);
      ctx.font = `bold ${size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(30, 18, 8, 0.75)';
      ctx.fillText(CONFIG.buildings[b.type].name, top.x + 0.6, top.y - 12 + 0.6);
      ctx.fillStyle = '#fff4dc';
      ctx.fillText(CONFIG.buildings[b.type].name, top.x, top.y - 12);
    }
  }

  /**
   * Langes Drücken: Gebäude unter dem Finger suchen und Info-Blase zeigen.
   * @param {number} px @param {number} py Spielkoordinaten
   * @returns {boolean} getroffen
   */
  showInfoAt(px, py) {
    const w = screenToWorld(px, py, this.camera);
    const fx = Math.floor(w.x);
    const fy = Math.floor(w.y);
    // vorderstes Gebäude zuerst (höchste Tiefe)
    const hit = [...this.lastItems]
      .sort((a, b) => depthKey(b.x, b.y, b.size) - depthKey(a.x, a.y, a.size))
      .find((b) => fx >= b.x && fx < b.x + b.size && fy >= b.y && fy < b.y + b.size);
    this.info = hit ? { item: hit, until: performance.now() + INFO_MS } : null;
    return Boolean(hit);
  }

  /**
   * Info-Blase (Name, Stufe, HP) über dem gewählten Gebäude, in Bildschirm-Koordinaten.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawInfo(ctx) {
    if (!this.info) return;
    if (performance.now() > this.info.until) {
      this.info = null;
      return;
    }
    const b = this.lastItems.find((it) => it.id === this.info?.item.id) ?? this.info.item;
    const def = CONFIG.buildings[b.type];
    const p = worldToScreen(b.x + b.size / 2, b.y + b.size / 2, artHeight(b.type, b.level) + 10, this.camera);
    const lines = [def.name, `Stufe ${b.level}`];
    if (b.maxHp) lines.push(`HP ${Math.ceil(b.hp ?? b.maxHp)} / ${Math.round(b.maxHp)}`);
    ctx.font = 'bold 12px system-ui, sans-serif';
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
    const h = lines.length * 15 + 8;
    const v = this.camera.viewport;
    const x = Math.round(Math.min(v.x + v.w - w - 4, Math.max(v.x + 4, p.x - w / 2)));
    const y = Math.round(Math.max(v.y + 4, p.y - h - 8));
    ctx.fillStyle = 'rgba(30, 18, 8, 0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#f2c94c';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.beginPath();
    ctx.moveTo(p.x - 5, y + h);
    ctx.lineTo(p.x, y + h + 6);
    ctx.lineTo(p.x + 5, y + h);
    ctx.fillStyle = 'rgba(30, 18, 8, 0.92)';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => {
      ctx.fillStyle = i === 0 ? '#fff4dc' : '#e8d6b0';
      ctx.font = i === 0 ? 'bold 12px system-ui, sans-serif' : '11px system-ui, sans-serif';
      ctx.fillText(l, x + 8, y + 5 + i * 15);
    });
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

/**
 * Farben der Angreifer: Seitenfarbe und (2vs2) heller/dunkler Ring je Spieler.
 * @param {'blau'|'rot'} color @param {number[]} [players]
 * @returns {import('./troops/troop-artist.js').TeamStyle}
 */
export function teamStyle(color, players) {
  return {
    colorOf: () => color,
    ringOf: (team) => {
      if (!players || players.length < 2) return null;
      const i = players.indexOf(team);
      return i < 0 ? null : i === 0 ? 'hell' : 'dunkel';
    },
  };
}
