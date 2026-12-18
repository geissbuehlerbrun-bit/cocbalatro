/**
 * Szenen-Renderer (Prompt 12): zeichnet ein Dorf (Bauphase) oder einen
 * Kampf in der Iso-Ansicht. Bewegungen werden mit alpha zwischen zwei Ticks
 * interpoliert. Liest nur Zustand und Ereignisse, verändert nie die Logik.
 *
 * Ablauf pro Bild (Kampf, Prompt 25): Ansicht beschneiden → sichtbarer
 * Ausschnitt der statischen Ebene (Boden, rote Zone, feste Gebäude-Teile;
 * static-layer.js) → bewegte Dinge nach Tiefe sortiert: Truppen, bewegte
 * Gebäude-Teile und Gebäude, hinter denen gerade eine Truppe läuft → Geschosse
 * und Partikel → Atmosphäre. Nur, was im Bildausschnitt liegt (Culling).
 * Bauphase: Boden (Cache) → Bau-Raster → Gebäude sortiert → Atmosphäre.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { buildingStats } from '../core/village-stats.js';
import { Camera } from './camera.js';
import { GroundLayer } from './ground.js';
import { applyCamera, depthKey, fieldToIso, screenToWorld, sortByDepth, worldToScreen } from './iso.js';
import { SHARED_SPRITES } from './sprites.js';
import { BuildingArtist } from './building-renderer.js';
import { artHeight } from './buildings/index.js';
import { LAYER, collectTrapFx } from './battle-fx.js';
import { TroopArtist } from './troops/troop-artist.js';
import { FxDirector } from './fx/director.js';
import { battleItems, scanRecent, villageItems } from './scene-items.js';
import { DRAW_STATS } from './draw-stats.js';
import { smoothFor } from './art-res.js';
import { BACKGROUND, StaticLayer, itemRect, overlaps } from './static-layer.js';
import { drawAtmosphere, teamStyle } from './atmosphere.js';

/**
 * Bildschirm-Rechteck (Welt) einer Truppe am Feldpunkt, grosszügig.
 * @param {number} fx @param {number} fy @param {boolean} air
 * @returns {import('./static-layer.js').Rect}
 */
function moverRect(fx, fy, air) {
  const g = fieldToIso(fx, fy);
  const top = air ? 70 : 46;
  return { x: g.x - 18, y: g.y - top, w: 36, h: top + 8 };
}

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
    this.sprites = SHARED_SPRITES;
    this.artist = new BuildingArtist(this.sprites);
    this.troops = new TroopArtist();
    this.fx = new FxDirector();
    this.staticLayer = new StaticLayer(this.ground, this.artist);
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
   * @param {boolean} [fill] Hintergrund füllen (nein, wenn die statische Ebene alles deckt)
   */
  withWorld(ctx, drawWorld, ground = true, shake = { x: 0, y: 0 }, fill = true) {
    const cam = this.camera;
    const v = cam.viewport;
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x, v.y, v.w, v.h);
    ctx.clip();
    if (fill) {
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(v.x, v.y, v.w, v.h);
    }
    ctx.save();
    if (shake.x || shake.y) ctx.translate(shake.x, shake.y);
    applyCamera(ctx, cam);
    smoothFor(ctx);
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
    DRAW_STATS.particles = this.fx.pool.count;
    DRAW_STATS.grid = battle.grid;
    const hpBar = this.hpBar.bind(this);
    const recent = scanRecent(battle, 30);
    const items = battleItems(battle, now, recent, infos, this.dirs, this.time, opts.team);
    const mask = battle.grid.deployMask();
    const redZone = opts.redZone !== false && !battle.ended;
    // Statische Ebene: Boden, rote Zone, feste Gebäude-Teile (nur bei Änderungen neu)
    this.staticLayer.update(this.camera.zoom, items, redZone ? mask : null, this.time);
    const shake = this.fx.shakeOffset(this.time);
    const view = this.viewRect(shake);
    this.withWorld(ctx, (c) => {
      this.staticLayer.draw(c, view);
      if (redZone) this.ground.drawRedFlash(c, mask, opts.redFlash ?? 0);
      opts.extra?.(c);
      this.fx.drawGround(c, battle, now, style.colorOf);
      /** @type {import('./battle-fx.js').DrawEntry[]} */
      const list = [];
      /** @type {Array<{depth: number, rect: import('./static-layer.js').Rect}>} bewegte Objekte */
      const movers = [];
      for (const v of views) {
        const depth = depthKey(v.info.x, v.info.y) + (v.info.air ? 0.5 : 0);
        const rect = moverRect(v.info.x, v.info.y, v.info.air);
        if (!overlaps(rect, view)) continue; // Culling
        movers.push({ depth, rect });
        list.push({ depth, layer: LAYER.troop, draw: () => this.troops.draw(c, v, style, hpBar) });
      }
      for (const d of this.fx.dying) {
        const depth = depthKey(d.info.x, d.info.y);
        const rect = moverRect(d.info.x, d.info.y, false);
        if (!overlaps(rect, view)) continue;
        movers.push({ depth, rect });
        list.push({ depth, layer: LAYER.troop, draw: () => this.troops.drawDying(c, d, this.time, style) });
      }
      /** @type {DrawBuilding[]} */
      const drawn = [];
      for (const it of items) {
        const b = battle.buildingById.get(it.id);
        const item = /** @type {DrawBuilding} */ (it);
        item.hp = b.hp100 / 100;
        item.maxHp = b.maxHp100 / 100;
        if (!it.ruin && it.rubbleMs === undefined) drawn.push(item);
        const depth = depthKey(it.x, it.y, it.size);
        const entry = this.staticLayer.entries.get(it.id);
        if (!entry) {
          // nicht statisch (Fallen, Trümmer, halbtransparent): ganz zeichnen
          if (overlaps(itemRect(it), view)) {
            list.push({ depth, layer: LAYER.building, draw: () => this.building(c, item, 'all') });
          }
          continue;
        }
        if (!overlaps(entry.rect, view)) continue; // Culling
        // Läuft etwas dahinter durch? Dann Grundbild in Tiefen-Reihenfolge neu darüber.
        const front = movers.some((m) => m.depth < depth && overlaps(m.rect, entry.rect));
        const damaged = item.hp < item.maxHp && !it.ruin;
        if (front) list.push({ depth, layer: LAYER.building, draw: () => this.building(c, item, 'front') });
        else if (damaged || this.artist.hasOverlay(it, this.time)) {
          list.push({ depth, layer: LAYER.building, draw: () => this.building(c, item, 'overlay') });
        }
      }
      this.lastItems = drawn;
      collectTrapFx(battle, now, recent.traps, list, c);
      for (const entry of sortByDepth(list)) entry.draw();
      for (const f of this.fx.flings) this.troops.drawFling(c, f, this.time, style);
      this.fx.drawTop(c, now);
    }, false, shake, !this.staticLayer.covers(view));
  }

  /**
   * Sichtbares Welt-Rechteck (für Culling und den Ausschnitt der statischen Ebene).
   * @param {{x: number, y: number}} shake
   * @returns {import('./static-layer.js').Rect}
   */
  viewRect(shake) {
    const cam = this.camera;
    const v = cam.viewport;
    const w = v.w / cam.zoom;
    const h = v.h / cam.zoom;
    const margin = 8 + (Math.abs(shake.x) + Math.abs(shake.y)) / cam.zoom;
    return { x: cam.x - w / 2 - margin, y: cam.y - h / 2 - margin, w: w + 2 * margin, h: h + 2 * margin };
  }

  /**
   * Dorf in der Bauphase zeichnen (Dorf-Koordinaten → Feld + BORDER).
   * @param {CanvasRenderingContext2D} ctx
   * @param {{buildings: Array<{id: number, type: string, level: number, x: number | null, y: number | null}>}} village
   * @param {{grid?: boolean, held?: {x: number, y: number, size: number, ok: boolean} | null,
   *   team?: import('./palette.js').TeamColor, fill?: (b: any) => number, hide?: Set<number>,
   *   ghosts?: Array<{type: string, level: number, x: number, y: number, alpha: number, arms?: object}>,
   *   under?: (ctx: CanvasRenderingContext2D) => void, over?: (ctx: CanvasRenderingContext2D) => void,
   *   bounce?: (id: number) => {sx: number, sy: number} | null}} [opts]
   *   fill: Füllstand 0..4 der Lager; held und ghosts in Dorf-Koordinaten; hide = nicht zeichnen
   *   (wird gerade verschoben); ghosts = halbtransparente Vorschau (Bauen, Verschieben, Upgrade);
   *   under/over = eigene Zeichnungen in Welt-Koordinaten vor bzw. nach den Gebäuden;
   *   bounce(id) = Streck-Faktoren eines federnden Gebäudes (null = in Ruhe)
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
          draw: () => {
            const k = opts.bounce?.(item.id);
            if (!k) { this.building(c, item); return; }
            const g = fieldToIso(item.x + item.size / 2, item.y + item.size / 2);
            c.save();
            c.translate(g.x, g.y);
            c.scale(k.sx, k.sy);
            c.translate(-g.x, -g.y);
            this.building(c, item);
            c.restore();
          } }));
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
    smoothFor(ctx);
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
   * @param {'all'|'overlay'|'front'} [part] siehe BuildingArtist.draw
   */
  building(ctx, b, part = 'all') {
    this.artist.draw(ctx, b, this.time, part);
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

  /** @param {CanvasRenderingContext2D} ctx */
  drawAtmosphere(ctx) {
    this.atmosphere = drawAtmosphere(ctx, this.camera.viewport, this.atmosphere, this.artist.glow);
  }
}

export { teamStyle };
