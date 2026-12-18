/**
 * Truppen zeichnen (Prompt 14): wählt aus Zustand und Ereignissen die
 * Animation (idle, walk, attack, die) und die Blickrichtung, zeichnet
 * Schatten, Farbring (2vs2), Sprite und Lebensbalken. Dazu Sterbende mit
 * Grabstein bzw. Rauchwölkchen (1 s), Truppen, die durchs Portal fallen,
 * und Truppen, die die Federfalle aus dem Bild schleudert.
 * Positionen werden auf ganze Pixel gerundet (kein Flimmern).
 */
import { smoothFor } from '../art-res.js';
import { CONFIG } from '../../config.js';
import { FP } from '../../core/fixed.js';
import { fieldToIso } from '../iso.js';
import { makeCanvas } from '../sprites.js';
import { TEAM } from '../palette.js';
import { dirOf } from '../buildings/common.js';
import { AIR_HEIGHT, SHARED_SHEETS, TROOP_ART } from './index.js';
import { DIE_MS, DROP_MS, FLING_MS, GRAVE_MS } from '../fx/director.js';

/** @typedef {import('../fx/director.js').TroopInfo} TroopInfo */
/** @typedef {import('../fx/director.js').FxDirector} FxDirector */
/**
 * @typedef {object} TroopView
 * @property {TroopInfo} info
 * @property {'idle'|'walk'|'attack'|'die'} anim @property {number} frame
 * @property {number} lift Höhe über dem Boden @property {number} [alpha]
 * @property {number} [hp] 0..1, nur wenn beschädigt
 */
/**
 * @typedef {object} TeamStyle
 * @property {(team: number) => 'blau'|'rot'} colorOf Spielerfarbe der Seite
 * @property {(team: number) => ('hell'|'dunkel'|null)} ringOf 2vs2: Farbring des Spielers
 */

const ATTACK_STRIKE_MS = 140;
const ATTACK_RECOVER_MS = 340;
const WINDUP_MS = 260;

/**
 * Animation aus Angriffszeit, Bewegung und Zeit.
 * @param {number} ms @param {number} id @param {string} type
 * @param {{moving: boolean, attacking: boolean, lastAttack?: number}} s
 * @returns {{anim: TroopView['anim'], frame: number}}
 */
export function pickAnim(ms, id, type, s) {
  const def = CONFIG.troops[type];
  if (s.lastAttack !== undefined) {
    const since = ms - s.lastAttack;
    if (since >= 0 && since < ATTACK_STRIKE_MS) return { anim: 'attack', frame: 1 };
    if (since >= 0 && since < ATTACK_RECOVER_MS) return { anim: 'attack', frame: 2 };
    const interval = (def?.attackInterval ?? 10) * (1000 / CONFIG.battle.ticksPerSecond);
    if (s.attacking && interval - since < WINDUP_MS && interval - since > 0) return { anim: 'attack', frame: 0 };
  }
  if (s.moving) {
    const period = 520 / Math.sqrt(Math.max(0.5, def?.speed ?? 1.5));
    return { anim: 'walk', frame: Math.floor((ms + id * 97) / (period / 4)) % 4 };
  }
  return { anim: 'idle', frame: Math.floor((ms + id * 131) / 480) % 2 };
}

export class TroopArtist {
  constructor() {
    this.sheets = SHARED_SHEETS;
    /** @type {Map<string, any>} vorgezeichnete Schatten und Ringe */
    this.marks = new Map();
    /** @type {Map<number, number>} letzte Blickrichtung je Truppe */
    this.dirs = new Map();
  }

  /**
   * Truppen eines Kampfs für dieses Bild: Positionen (für Gebäude/Effekte)
   * und Ansichten (für das Zeichnen).
   * @param {any} battle @param {Map<number, {x: number, y: number}>} prev @param {number} alpha
   * @param {number} ms @param {FxDirector} fx
   */
  collect(battle, prev, alpha, ms, fx) {
    /** @type {Map<number, TroopInfo>} */
    const infos = new Map();
    /** @type {TroopView[]} */
    const views = [];
    for (const t of battle.troops) {
      if (t.state === 'removed' || t.state === 'dead') continue;
      const p = prev.get(t.id) ?? t;
      const x = (p.x + (t.x - p.x) * alpha) / FP;
      const y = (p.y + (t.y - p.y) * alpha) / FP;
      const moving = t.x !== p.x || t.y !== p.y;
      let dir = this.dirs.get(t.id) ?? 2;
      if (moving) {
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        dir = dirOf((dx - dy) * 16, (dx + dy) * 8);
      } else if (t.state === 'attacking' && t.targetId !== null) {
        const b = battle.buildingById.get(t.targetId);
        if (b) dir = dirOf(((b.x + b.size / 2 - x) - (b.y + b.size / 2 - y)) * 16, ((b.x + b.size / 2 - x) + (b.y + b.size / 2 - y)) * 8);
      }
      this.dirs.set(t.id, dir);
      const info = { id: t.id, type: t.type, level: t.level, team: t.team, x, y, air: t.air, dir };
      infos.set(t.id, info);
      const a = pickAnim(ms, t.id, t.type, { moving, attacking: t.state === 'attacking', lastAttack: fx.attacks.get(t.id) });
      views.push({ info, ...a, lift: this.liftOf(info, ms, fx), alpha: t.state === 'spawning' ? 0.5 : 1,
        hp: t.hp100 < t.maxHp100 ? t.hp100 / t.maxHp100 : undefined });
    }
    return { infos, views };
  }

  /**
   * Höhe: Lufttruppen schweben (leicht wippend), frisch gerufene fallen ins Portal.
   * @param {TroopInfo} info @param {number} ms @param {FxDirector} [fx]
   */
  liftOf(info, ms, fx) {
    let lift = info.air ? AIR_HEIGHT + Math.round(Math.sin(ms / 320 + info.id) * 1.5) : 0;
    const t0 = fx?.spawned.get(info.id);
    if (t0 !== undefined) {
      const k = Math.min(1, Math.max(0, (ms - t0) / DROP_MS));
      lift += Math.round((1 - k) * (1 - k) * 28);
    }
    return lift;
  }

  /**
   * Eine Truppe zeichnen.
   * @param {CanvasRenderingContext2D} ctx @param {TroopView} v @param {TeamStyle} style
   * @param {(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, f: number) => void} [hpBar]
   */
  draw(ctx, v, style, hpBar) {
    const i = v.info;
    const art = TROOP_ART[i.type];
    if (!art) return;
    const g = fieldToIso(i.x, i.y);
    const gx = Math.round(g.x);
    const gy = Math.round(g.y);
    const r = Math.max(4, Math.round(art.box.w / 7));
    this.shadow(ctx, gx, gy, i.air ? r - 1 : r, i.air ? 0.18 : 0.3);
    const ring = style.ringOf(i.team);
    if (ring) this.ring(ctx, gx, gy, r + 1, TEAM[style.colorOf(i.team)], ring === 'hell');
    if (v.alpha !== undefined && v.alpha < 1) ctx.globalAlpha = v.alpha;
    this.sheets.draw(ctx, i.type, i.level, style.colorOf(i.team), i.dir, v.anim, v.frame, gx, gy - v.lift);
    ctx.globalAlpha = 1;
    if (v.hp !== undefined && hpBar) {
      const top = art.box.ay * (art.scale ?? 1) * 0.75;
      hpBar(ctx, gx, gy - v.lift - Math.round(Math.min(top, art.box.ay - 4)) - 4, Math.max(10, r * 2), v.hp);
    }
  }

  /**
   * Sterbende Truppe, danach 1 s Grabstein oder Rauchwölkchen.
   * @param {CanvasRenderingContext2D} ctx @param {{info: TroopInfo, t0: number}} d @param {number} ms @param {TeamStyle} style
   */
  drawDying(ctx, d, ms, style) {
    const e = ms - d.t0;
    const i = d.info;
    const g = fieldToIso(i.x, i.y);
    const gx = Math.round(g.x);
    const gy = Math.round(g.y);
    const art = TROOP_ART[i.type];
    if (e < DIE_MS) {
      const frame = Math.min(2, Math.floor(e / (DIE_MS / 3)));
      const lift = i.air ? Math.round(AIR_HEIGHT * (1 - e / DIE_MS)) : 0;
      this.shadow(ctx, gx, gy, Math.max(4, Math.round(art.box.w / 7)), 0.25);
      this.sheets.draw(ctx, i.type, i.level, style.colorOf(i.team), i.dir, 'die', frame, gx, gy - lift);
      return;
    }
    const k = (e - DIE_MS) / GRAVE_MS;
    ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    if (art.grave === 'stone') {
      // kleiner Grabstein mit Kreuz
      ctx.fillStyle = '#1e140c';
      ctx.fillRect(gx - 3, gy - 8, 7, 9);
      ctx.fillStyle = '#a9a395';
      ctx.fillRect(gx - 2, gy - 7, 5, 7);
      ctx.fillStyle = '#c8c3b6';
      ctx.fillRect(gx - 2, gy - 7, 2, 1);
      ctx.fillStyle = '#5e5a50';
      ctx.fillRect(gx, gy - 6, 1, 4);
      ctx.fillRect(gx - 1, gy - 5, 3, 1);
      ctx.fillStyle = '#6e5230';
      ctx.fillRect(gx - 4, gy, 9, 1);
    }
    // Rauchwölkchen steigen auf
    const big = Math.max(1, Math.round(art.box.w / 22));
    for (let n = 0; n < 3; n++) {
      const kk = Math.min(1, k + n * 0.15);
      const s = Math.round((2 + kk * 3) * big);
      ctx.globalAlpha = (1 - kk) * 0.55;
      ctx.fillStyle = n % 2 ? '#8a8279' : '#b2aba2';
      ctx.fillRect(Math.round(gx + Math.sin(i.id + n * 2) * 4 - s / 2), Math.round(gy - 4 - kk * 16 - n * 3 - s / 2), s, s);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Federfalle: Truppe fliegt im Bogen aus dem Bild und dreht sich dabei.
   * @param {CanvasRenderingContext2D} ctx @param {{info: TroopInfo, t0: number, side: number}} f @param {number} ms
   * @param {TeamStyle} style
   */
  drawFling(ctx, f, ms, style) {
    const k = Math.min(1, (ms - f.t0) / FLING_MS);
    const i = f.info;
    const g = fieldToIso(i.x, i.y);
    const x = g.x + f.side * 70 * k;
    const y = g.y - (180 * k - 40 * k * k) - (i.air ? AIR_HEIGHT : 0);
    ctx.globalAlpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    const dir = (i.dir + Math.floor((ms - f.t0) / 70)) % 8;
    this.sheets.draw(ctx, i.type, i.level, style.colorOf(i.team), dir, 'die', 0, x, y);
    ctx.globalAlpha = 1;
  }

  /**
   * Weicher Schatten als Pixel-Oval.
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r @param {number} a
   */
  shadow(ctx, x, y, r, a) {
    const key = `s${r}|${a}`;
    let c = this.marks.get(key);
    const ry = Math.max(1, Math.round(r / 2));
    if (!c) {
      // einmal als kleines Bild vorgezeichnet (Prompt 25), danach nur kopiert
      const { canvas, ctx: g } = makeCanvas(2 * r, 2 * ry + 1);
      g.fillStyle = `rgba(20, 12, 4, ${a})`;
      for (let dy = -ry; dy <= ry; dy++) {
        const w = Math.round(r * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.5)) ** 2)));
        g.fillRect(r - w, ry + dy, 2 * w, 1);
      }
      c = canvas;
      this.marks.set(key, c);
    }
    ctx.drawImage(c, x - r, y - ry);
  }

  /**
   * Farbring am Boden (2vs2): hell oder dunkel in der Seitenfarbe.
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r
   * @param {readonly string[]} team @param {boolean} light
   */
  ring(ctx, x, y, r, team, light) {
    const ry = Math.max(2, Math.round(r / 2));
    const key = `r${r}|${team[0]}|${light}`;
    let c = this.marks.get(key);
    if (!c) {
      const { canvas, ctx: g } = makeCanvas(2 * r + 3, 2 * ry + 4);
      const steps = 28;
      for (const [col, o] of /** @type {Array<[string, number]>} */ ([['#1e140c', 1], [light ? team[0] : team[2], 0]])) {
        g.fillStyle = col;
        for (let s = 0; s < steps; s++) {
          const a = (s / steps) * Math.PI * 2;
          g.fillRect(Math.round(r + 1 + Math.cos(a) * r), Math.round(ry + 1 + Math.sin(a) * ry) + o, 1, 1);
        }
      }
      c = canvas;
      this.marks.set(key, c);
    }
    ctx.drawImage(c, x - r - 1, y - ry - 1);
  }

  /**
   * Symbol einer Truppe (Truppenleiste, Bildschirm-Koordinaten).
   * @param {CanvasRenderingContext2D} ctx @param {string} type @param {number} level @param {'blau'|'rot'} color
   * @param {number} x @param {number} y Fusspunkt @param {number} scale
   */
  icon(ctx, type, level, color, x, y, scale) {
    ctx.save();
    smoothFor(ctx);
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    this.sheets.draw(ctx, type, level, color, 1, 'idle', 0, 0, 0);
    ctx.restore();
  }
}
