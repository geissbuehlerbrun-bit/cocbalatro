/**
 * Zeichnet ein Gebäude aus der Pixel-Art (src/render/buildings/) mit allem,
 * was nicht ins feste Sprite passt (Prompt 13):
 *   weicher ovaler Schatten · drehbarer Aufbau mit Rückstoss · Glanz, der auf
 *   der Goldstufe alle 3 s darüber läuft · Live-Effekte (Rauch, Funken,
 *   Blasen, Glühen) · Mauer-Autotiling, Risse, Trümmer, pulsierende Runen.
 */
import { CONFIG } from '../config.js';
import { fieldToIso } from './iso.js';
import { makeCanvas } from './sprites.js';
import { ART, artBox, buildingDrawFn, goldLevel, wallDrawFn } from './buildings/index.js';
import { dirVec } from './buildings/common.js';
import { ruinSmoke } from './buildings/ruins.js';

/** Glanz: alle 3 s ein Durchlauf von 700 ms in 8 Bildern. */
const SHINE_PERIOD = 3000;
const SHINE_MS = 700;
const SHINE_FRAMES = 8;
/** Rückstoss nach dem Schuss (ms, Pixel). */
const RECOIL_MS = 160;
const RECOIL_PX = 3;
/** Feste Helligkeit der Mauer-Runen in der statischen Ebene. */
const RUNE_STATIC_ALPHA = 0.75;
/** Mauer-Trümmer bleiben so lange liegen (ms). */
export const WALL_RUBBLE_MS = 2000;

/**
 * @typedef {object} ArtItem
 * @property {number} id
 * @property {string} type
 * @property {number} level
 * @property {number} x Feld-Koordinate (mit Rand)
 * @property {number} y
 * @property {number} size
 * @property {boolean} [ruin]
 * @property {import('./palette.js').TeamColor} [team]
 * @property {number} [fill] 0..4
 * @property {number} [dir] 0..7
 * @property {number} [shotMs] ms seit dem letzten Schuss
 * @property {number} [alpha] Deckkraft (Besitzer-Ansicht von Fallen, Blitzturm)
 * @property {{n: number, e: number, s: number, w: number}} [arms] Mauer
 * @property {number} [dmg] Mauer-Schaden 0..2
 * @property {number} [rubbleMs] Mauer zerstört seit … ms
 */

export class BuildingArtist {
  /** @param {import('./sprites.js').SpriteCache} sprites */
  constructor(sprites) {
    this.sprites = sprites;
    /** @type {Map<number, any>} */
    this.shadows = new Map();
    /** Leucht-Effekte (Glanz, Runen, Kristall); aus bei Grafikqualität «Sparsam» */
    this.glow = true;
  }

  /**
   * Gebäude oder Mauer zeichnen.
   * part (Prompt 25, statische Ebene): 'all' = alles; 'static' = nur Schatten
   * und festes Grundbild (ändert sich nur bei Zerstörung, Füllstand, Schaden);
   * 'overlay' = nur, was sich bewegt (Glanz, Aufbau, Live-Effekte, Runen,
   * Ruinen-Rauch); 'front' = Grundbild ohne Schatten plus Overlay (Gebäude
   * vor einer Truppe, die dahinter läuft).
   * @param {CanvasRenderingContext2D} ctx Welt-Koordinaten
   * @param {ArtItem} b
   * @param {number} t Zeit in ms
   * @param {'all'|'static'|'overlay'|'front'} [part]
   */
  draw(ctx, b, t, part = 'all') {
    if (b.type === 'mauer') {
      this.wall(ctx, b, t, part);
      return;
    }
    const base = part !== 'overlay';
    const over = part !== 'static';
    const box = artBox(b.type);
    const g = fieldToIso(b.x + b.size / 2, b.y + b.size / 2);
    const def = ART[b.type];
    const cat = CONFIG.buildings[b.type].category;
    if (b.alpha !== undefined) ctx.globalAlpha = b.alpha;
    if (cat !== 'trap' && (part === 'all' || part === 'static')) this.shadow(ctx, g.x, g.y, b.ruin ? b.size * 0.8 : b.size);
    if (b.ruin) {
      if (base) {
        this.sprites.drawArt(ctx, `ruine_${b.type}`, buildingDrawFn(b.type, 1, OPTS0, 'ruin'),
          box.w, box.h, g.x, g.y, box.gx, box.gy);
      }
      if (over) ruinSmoke(ctx, g.x, g.y, t, b.id, b.size);
      ctx.globalAlpha = 1;
      return;
    }
    const o = { team: b.team ?? 'blau', fill: def?.fill ? b.fill ?? 4 : 0, dir: b.dir ?? 1 };
    const baseKey = `${b.type}_${b.level}_${o.team}_${o.fill}`;
    const baseFn = buildingDrawFn(b.type, b.level, o, 'base');
    // Glanz auf der Goldstufe: alle 3 s ein Lichtstreifen über das Sprite
    const phase = (t + b.id * 173) % SHINE_PERIOD;
    const shining = this.glow && goldLevel(b.type) === b.level && phase < SHINE_MS;
    if (shining && over) {
      // Glanz-Bild enthält das Grundbild: deckt das statische Bild darunter ab
      const f = Math.floor((phase / SHINE_MS) * SHINE_FRAMES);
      this.sprites.drawArt(ctx, `${baseKey}_glanz${f}`, shineFn(baseFn, f), box.w, box.h, g.x, g.y, box.gx, box.gy);
    } else if (base) {
      this.sprites.drawArt(ctx, baseKey, baseFn, box.w, box.h, g.x, g.y, box.gx, box.gy);
    }
    if (!over) {
      ctx.globalAlpha = 1;
      return;
    }
    if (def?.turret) {
      const shot = b.shotMs ?? Infinity;
      let ox = 0;
      let oy = 0;
      if (shot < RECOIL_MS) {
        const [vx, vy] = dirVec(o.dir);
        const k = (1 - shot / RECOIL_MS) * RECOIL_PX;
        ox = -Math.round(vx * k);
        oy = -Math.round(vy * k);
      }
      this.sprites.drawArt(ctx, `${b.type}_${b.level}_r${o.dir}`, buildingDrawFn(b.type, b.level, o, 'turret'),
        box.w, box.h, g.x + ox, g.y + oy, box.gx, box.gy);
    }
    def?.live?.({ ctx, x: g.x, y: g.y, L: b.level, t, shotMs: b.shotMs ?? Infinity, id: b.id, glow: this.glow });
    ctx.globalAlpha = 1;
  }

  /**
   * Hat das Gebäude bewegte Teile (für die statische Ebene)?
   * @param {ArtItem} b @param {number} t
   * @returns {boolean}
   */
  hasOverlay(b, t) {
    if (b.type === 'mauer') return false; // Runen liegen in der statischen Ebene (Prompt 25)
    if (b.ruin) return true;
    const def = ART[b.type];
    if (def?.turret || def?.live) return true;
    return this.glow && goldLevel(b.type) === b.level && (t + b.id * 173) % SHINE_PERIOD < SHINE_MS;
  }

  /**
   * Mauerfeld: Form aus den Nachbarn (arms), Schaden, Runen, Trümmer.
   * @param {CanvasRenderingContext2D} ctx @param {ArtItem} b @param {number} t
   * @param {'all'|'static'|'overlay'|'front'} [part]
   */
  wall(ctx, b, t, part = 'all') {
    const box = artBox('mauer');
    const g = fieldToIso(b.x + 0.5, b.y + 0.5);
    const arms = b.arms ?? { n: 0, e: 0, s: 0, w: 0 };
    if (b.rubbleMs !== undefined) {
      ctx.globalAlpha = Math.min(1, (WALL_RUBBLE_MS - b.rubbleMs) / 500);
      this.sprites.drawArt(ctx, `mauer_${b.level}_truemmer`, wallDrawFn(b.level, arms, 0, 'rubble'),
        box.w, box.h, g.x, g.y, box.gx, box.gy);
      ctx.globalAlpha = 1;
      return;
    }
    const a = `${arms.n}${arms.e}${arms.s}${arms.w}`;
    const dmg = b.dmg ?? 0;
    if (b.alpha !== undefined) ctx.globalAlpha = b.alpha;
    if (part !== 'overlay') {
      this.sprites.drawArt(ctx, `mauer_${b.level}_${a}_${dmg}`, wallDrawFn(b.level, arms, dmg, 'wall'),
        box.w, box.h, g.x, g.y, box.gx, box.gy);
    }
    if (this.glow && hasRunes(b)) {
      // Runen: ganz gezeichnet pulsieren sie langsam; in der statischen Ebene
      // (part 'static') mit fester Helligkeit, damit nicht 75 Mauern pro Bild neu
      // gemischt werden müssen. 'overlay'/'front' zeichnen sie nicht nochmals.
      if (part === 'all') {
        ctx.globalAlpha = (b.alpha ?? 1) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 700 + b.x * 0.7 + b.y * 0.3)));
      } else if (part === 'static') {
        ctx.globalAlpha = RUNE_STATIC_ALPHA;
      }
      if (part === 'all' || part === 'static') {
        this.sprites.drawArt(ctx, `mauer_${b.level}_${a}_runen`, wallDrawFn(b.level, arms, 0, 'runes'),
          box.w, box.h, g.x, g.y, box.gx, box.gy);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Weicher ovaler Schatten unter dem Gebäude (einmal pro Grösse vorgezeichnet).
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} size
   */
  shadow(ctx, x, y, size) {
    const key = Math.round(size * 10);
    let c = this.shadows.get(key);
    const w = Math.round(size * 30);
    const h = Math.round(size * 15);
    if (!c) {
      const s = 4; // weiche Kante: höhere Auflösung, mit Glättung skaliert
      const { canvas, ctx: g } = makeCanvas(w * s, h * s);
      const grad = g.createRadialGradient(w * s / 2, w * s / 2, 0, w * s / 2, w * s / 2, w * s / 2);
      grad.addColorStop(0, 'rgba(25, 14, 4, 0.42)');
      grad.addColorStop(0.65, 'rgba(25, 14, 4, 0.28)');
      grad.addColorStop(1, 'rgba(25, 14, 4, 0)');
      g.setTransform(1, 0, 0, 0.5, 0, 0); // Kreis → Oval 2:1
      g.fillStyle = grad;
      g.fillRect(0, 0, w * s, w * s);
      c = canvas;
      this.shadows.set(key, c);
    }
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(c, x - w / 2 + 3, y - h / 2 + 2, w, h);
    ctx.imageSmoothingEnabled = smooth;
  }
}

/**
 * Trägt die Mauer leuchtende Runen (Stufe 5 oder Arm zu einer Stufe-5-Mauer)?
 * @param {ArtItem} b
 */
function hasRunes(b) {
  const arms = b.arms ?? { n: 0, e: 0, s: 0, w: 0 };
  return b.level === 5 || arms.e === 5 || arms.s === 5;
}

/** Standard-Optionen für Ruinen. */
const OPTS0 = Object.freeze({ team: /** @type {'blau'} */ ('blau'), fill: 0, dir: 1 });

/**
 * Glanz-Bild f: Grundbild plus diagonaler Lichtstreifen, nur auf deckenden Pixeln.
 * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} baseFn
 * @param {number} f Bild 0..SHINE_FRAMES−1
 * @returns {(ctx: CanvasRenderingContext2D, w: number, h: number) => void}
 */
function shineFn(baseFn, f) {
  return (ctx, w, h) => {
    baseFn(ctx, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const pos = -h * 0.5 + ((w + h) * (f + 0.5)) / SHINE_FRAMES;
    for (let y = 0; y < h; y++) {
      const x = Math.round(pos - y * 0.5);
      ctx.fillStyle = 'rgba(255, 250, 215, 0.55)';
      ctx.fillRect(x, y, 4, 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(x + 4, y, 2, 1);
    }
    ctx.restore();
  };
}
