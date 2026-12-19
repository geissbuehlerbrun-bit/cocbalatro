/**
 * Truppen-Pixel-Art (Prompt 14): Register aller Truppen und Sprite-Bögen.
 *
 * Pro Truppe, Forschungsstufe und Spielerfarbe ein Bogen: 5 Zeilen
 * (gezeichnete Richtungen 0, 1, 2, 6, 7) × 12 Spalten (idle 2, walk 4,
 * attack 3, die 3). Die Richtungen 3, 4, 5 sind gespiegelt. Jedes Bild wird
 * erst beim ersten Gebrauch gezeichnet (1 Pixel = 1 Kunst-Pixel, mit
 * dunklem Umriss) und dann nur noch kopiert, auf ganze Pixel gerundet.
 */
import { TEAM } from '../palette.js';
import { Kit, outlineSprite } from '../buildings/kit.js';
import { makeCanvas } from '../sprites.js';
import { DRAW_STATS } from '../draw-stats.js';
import { ART_RES, onArtResChange } from '../art-res.js';
import { ARMOR, Rig } from './rig.js';
import { poseOf } from './biped.js';
import { krieger, pluenderer, schildtraeger, sprengmeister } from './infantry.js';
import { bogenschuetze, heiler, magier } from './casters.js';
import { greif, steingolem } from './beasts.js';
import { bombenballon, katapult } from './machines.js';

/** Flughöhe der Lufttruppen über dem Boden (Kunst-Pixel). */
export const AIR_HEIGHT = 18;

/** Spalten der Animationen im Bogen. */
export const ANIMS = Object.freeze({
  idle: { col: 0, n: 2 }, walk: { col: 2, n: 4 }, attack: { col: 6, n: 3 }, die: { col: 9, n: 3 },
});
const COLS = 12;
/** Gezeichnete Richtungen (Zeilen); 3, 4, 5 entstehen durch Spiegeln. */
export const DRAWN_DIRS = Object.freeze([0, 1, 2, 6, 7]);

/**
 * @typedef {object} TroopArt
 * @property {(g: Rig, pose: import('./biped.js').Pose, o: import('./infantry.js').Look) => void} draw
 * @property {{w: number, h: number, ax: number, ay: number}} box Bildgrösse und Fusspunkt
 * @property {number} [scale]
 * @property {'fall'|'crumble'|'pop'|'wreck'} die Sterbeart
 * @property {'stone'|'smoke'} grave was 1 s liegen bleibt
 */

const HUMAN = Object.freeze({ w: 48, h: 48, ax: 24, ay: 31 });
/** @type {Readonly<Record<string, TroopArt>>} */
export const TROOP_ART = Object.freeze({
  krieger: { draw: krieger, box: HUMAN, die: 'fall', grave: 'stone' },
  bogenschuetze: { draw: bogenschuetze, box: HUMAN, die: 'fall', grave: 'stone' },
  pluenderer: { draw: pluenderer, box: HUMAN, die: 'fall', grave: 'stone' },
  sprengmeister: { draw: sprengmeister, box: HUMAN, die: 'fall', grave: 'smoke' },
  schildtraeger: { draw: schildtraeger, box: { w: 54, h: 52, ax: 27, ay: 34 }, die: 'fall', grave: 'stone' },
  katapult: { draw: katapult, scale: 1.15, box: { w: 60, h: 52, ax: 30, ay: 38 }, die: 'wreck', grave: 'smoke' },
  magier: { draw: magier, box: { w: 54, h: 54, ax: 27, ay: 36 }, die: 'fall', grave: 'stone' },
  bombenballon: { draw: bombenballon, box: { w: 40, h: 48, ax: 20, ay: 38 }, die: 'pop', grave: 'smoke' },
  heiler: { draw: heiler, box: { w: 46, h: 46, ax: 23, ay: 30 }, die: 'fall', grave: 'smoke' },
  greif: { draw: greif, box: { w: 54, h: 50, ax: 27, ay: 34 }, die: 'fall', grave: 'smoke' },
  steingolem: { draw: steingolem, scale: 1.3, box: { w: 84, h: 72, ax: 42, ay: 58 }, die: 'crumble', grave: 'smoke' },
  miniGolem: { draw: steingolem, scale: 0.65, box: { w: 48, h: 46, ax: 24, ay: 34 }, die: 'crumble', grave: 'smoke' },
});

/** Kippwinkel je Sterbebild. */
const TILT = Object.freeze({ fall: [0.35, 0.95, 1.45], wreck: [0.08, 0.2, 0.3], crumble: [0, 0, 0], pop: [0, 0, 0] });

/**
 * Zeile und Spiegelung für eine Richtung 0..7.
 * @param {number} dir
 * @returns {{row: number, flip: boolean, drawn: number}}
 */
export function sheetRow(dir) {
  const d = ((dir % 8) + 8) % 8;
  const i = DRAWN_DIRS.indexOf(d);
  if (i >= 0) return { row: i, flip: false, drawn: d };
  const m = (12 - d) % 8; // 3 → 1, 4 → 0, 5 → 7
  return { row: DRAWN_DIRS.indexOf(m), flip: true, drawn: m };
}

/**
 * Spalte im Bogen.
 * @param {keyof typeof ANIMS} anim @param {number} frame
 */
export function frameCol(anim, frame) {
  const a = ANIMS[anim];
  return a.col + (((frame % a.n) + a.n) % a.n);
}

/**
 * Zeichnet ein einzelnes Bild (für den Bogen oder Tests).
 * @param {CanvasRenderingContext2D} ctx Canvas mit Grösse box.w × box.h
 * @param {string} type @param {number} level @param {'blau'|'rot'} color
 * @param {number} dir gezeichnete Richtung @param {keyof typeof ANIMS} anim @param {number} frame
 */
export function drawTroopFrame(ctx, type, level, color, dir, anim, frame) {
  const art = TROOP_ART[type];
  const L = Math.max(1, Math.min(5, level));
  const pose = poseOf(anim, frame);
  const tilt = anim === 'die' ? TILT[art.die][frame] : 0;
  const g = new Rig(new Kit(ctx, art.box.ax, art.box.ay), dir, { scale: art.scale ?? 1, tilt });
  art.draw(g, pose, { L, armor: ARMOR[L], team: TEAM[color] });
  g.flush();
  outlineSprite(ctx, art.box.w, art.box.h);
}

export class TroopSheets {
  constructor() {
    /** @type {Map<string, {canvas: any, ctx: CanvasRenderingContext2D, res: number, done: Uint8Array}>} */
    this.sheets = new Map();
    /** @type {Map<string, {canvas: any, ctx: CanvasRenderingContext2D}>} */
    this.scratch = new Map();
    this.drawnFrames = 0;
  }

  /**
   * @param {string} type @param {number} level @param {'blau'|'rot'} color
   */
  sheet(type, level, color) {
    const key = `${type}|${level}|${color}`;
    let s = this.sheets.get(key);
    if (!s) {
      const b = TROOP_ART[type].box;
      const res = ART_RES.value;
      const { canvas, ctx } = makeCanvas(b.w * COLS * res, b.h * DRAWN_DIRS.length * res);
      s = { canvas, ctx, res, done: new Uint8Array(COLS * DRAWN_DIRS.length) };
      this.sheets.set(key, s);
    }
    return s;
  }

  /**
   * Bild im Bogen sicherstellen (zeichnet es beim ersten Mal; Vorladen beim Start).
   * @param {string} type @param {number} level @param {'blau'|'rot'} color
   * @param {number} dir 0..7 @param {keyof typeof ANIMS} anim @param {number} frame
   */
  prepare(type, level, color, dir, anim, frame) {
    const b = TROOP_ART[type].box;
    const L = Math.max(1, Math.min(5, level));
    const s = this.sheet(type, L, color);
    const { row, flip, drawn } = sheetRow(dir);
    const col = frameCol(anim, frame);
    const cell = row * COLS + col;
    if (!s.done[cell]) {
      const r = s.res;
      const key = `${b.w}x${b.h}@${r}`;
      let tmp = this.scratch.get(key);
      if (!tmp) {
        tmp = makeCanvas(b.w * r, b.h * r);
        this.scratch.set(key, tmp);
      }
      tmp.ctx.setTransform(1, 0, 0, 1, 0, 0);
      tmp.ctx.clearRect(0, 0, b.w * r, b.h * r);
      tmp.ctx.setTransform(r, 0, 0, r, 0, 0);
      drawTroopFrame(tmp.ctx, type, L, color, drawn, anim, col - ANIMS[anim].col);
      s.ctx.drawImage(tmp.canvas, col * b.w * r, row * b.h * r);
      s.done[cell] = 1;
      this.drawnFrames += 1;
    }
    return { s, row, col, flip };
  }

  /**
   * Truppe zeichnen: Fusspunkt bei (x, y) in Welt-Koordinaten (gerundet).
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} type @param {number} level @param {'blau'|'rot'} color
   * @param {number} dir 0..7 @param {keyof typeof ANIMS} anim @param {number} frame
   * @param {number} x @param {number} y
   */
  draw(ctx, type, level, color, dir, anim, frame, x, y) {
    const art = TROOP_ART[type];
    if (!art) return;
    DRAW_STATS.sprites += 1;
    const b = art.box;
    const { s, row, col, flip } = this.prepare(type, level, color, dir, anim, frame);
    const r = s.res;
    // HD: weiche Bewegung ohne Einrasten auf Kunst-Pixel
    const px = r > 1 ? x : Math.round(x);
    const py = r > 1 ? y : Math.round(y);
    if (!flip) {
      ctx.drawImage(s.canvas, col * b.w * r, row * b.h * r, b.w * r, b.h * r, px - b.ax, py - b.ay, b.w, b.h);
      return;
    }
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(-1, 1);
    ctx.drawImage(s.canvas, col * b.w * r, row * b.h * r, b.w * r, b.h * r, -b.ax, -b.ay, b.w, b.h);
    ctx.restore();
  }
}

/** Gemeinsame Truppen-Bögen aller Szenen (einmal zeichnen, überall nutzen). */
export const SHARED_SHEETS = new TroopSheets();
onArtResChange(() => { SHARED_SHEETS.sheets.clear(); SHARED_SHEETS.scratch.clear(); });
