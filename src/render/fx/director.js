/**
 * Effekt-Regie (Prompt 14): liest neue Einträge aus battle.events und macht
 * daraus Geschosse, Blitze, Flammen, Einschläge, Explosionen, Heil-Kreuze,
 * Schadenszahlen, Trümmer, Sterbe-, Spawn- und Federfallen-Animationen.
 * Die Grafik beeinflusst die Logik nie: Es wird nur gelesen, und der Zufall
 * (Math.random) bleibt hier in src/render.
 *
 * Einzige Ausnahme vom «nur Ereignisse»: Das Portal läuft, solange ein
 * Absetz-Befehl in battle.pending wartet (Lockstep-Verzögerung); dafür gibt
 * es kein Ereignis, weil der Befehl erst später ausgeführt wird.
 */
import { CONFIG } from '../../config.js';
import { FP } from '../../core/fixed.js';
import { fieldToIso } from '../iso.js';
import { MAT, TEAM } from '../palette.js';
import { artHeight } from '../buildings/index.js';
import { AIR_HEIGHT } from '../troops/index.js';
import { ParticlePool } from './particles.js';
import { damageNumber, debris, dust, explosion, flameCone, healCrosses, sparks, twinkle } from './bursts.js';
import { SHOT_STYLE, drawShot, shotProgress } from './shots.js';
import { drawBeam, drawPortal, materialOf } from './effects.js';

/** @typedef {import('./shots.js').Shot} Shot */
/**
 * @typedef {object} TroopInfo
 * @property {number} id @property {string} type @property {number} level @property {number} team
 * @property {number} x @property {number} y Feld @property {boolean} air @property {number} dir
 */

/** Ältere Ereignisse (Ticks) werden beim Nachholen übersprungen. */
const MAX_LAG_TICKS = 15;
const SHAKE_MS = 350;
/** So lange dauert das Sterben (3 Bilder) und das Grab danach (ms). */
export const DIE_MS = 450;
export const GRAVE_MS = 1000;
export const FLING_MS = 1100;
export const DROP_MS = 260;
/** Geschoss-Art je Verteidigung. */
const DEFENSE_SHOT = Object.freeze({ kanone: 'ball', bogenturm: 'arrow', moerser: 'mortar', luftabwehr: 'rocket', ballista: 'bolt' });

export class FxDirector {
  constructor() {
    this.pool = new ParticlePool();
    /** @type {Shot[]} */
    this.shots = [];
    /** @type {Array<{from: {x: number, y: number}, targetId: number, to: {x: number, y: number}, t0: number}>} */
    this.beams = [];
    /** @type {Array<{info: TroopInfo, t0: number}>} */
    this.dying = [];
    /** @type {Array<{info: TroopInfo, t0: number, side: number}>} */
    this.flings = [];
    /** @type {Map<number, number>} Truppe → ms des letzten Angriffs */
    this.attacks = new Map();
    /** @type {Map<number, number>} Truppe → ms des Erscheinens (fällt ins Portal) */
    this.spawned = new Map();
    /** @type {Map<number, TroopInfo>} zuletzt bekannte Truppen (auch nach dem Tod) */
    this.known = new Map();
    /** @type {{shake: boolean, numbers: boolean, particles?: number, glow?: boolean}} */
    this.options = { shake: true, numbers: false };
    this.shake = { amp: 0, t0: 0 };
    /** @type {any} */
    this.battle = null;
    this.cursor = 0;
    this.ms = 0;
  }

  /** Alles vergessen (neuer Kampf). @param {any} battle */
  reset(battle) {
    this.battle = battle;
    this.cursor = 0;
    this.pool.clear();
    this.shots = [];
    this.beams = [];
    this.dying = [];
    this.flings = [];
    this.attacks.clear();
    this.spawned.clear();
    this.known.clear();
  }

  /**
   * Neue Ereignisse verarbeiten.
   * @param {any} battle @param {number} ms Echtzeit @param {Map<number, TroopInfo>} troops aktuelle Truppen
   */
  sync(battle, ms, troops) {
    if (battle !== this.battle || battle.events.length < this.cursor) this.reset(battle);
    this.ms = ms;
    for (const [id, t] of troops) this.known.set(id, t);
    /** @type {Map<number, number>} Schaden je Ziel (für die Zahlen) */
    const numbers = new Map();
    const ev = battle.events;
    for (; this.cursor < ev.length; this.cursor++) {
      const e = ev[this.cursor];
      if (e.tick < battle.tick - MAX_LAG_TICKS) continue;
      this.handle(battle, e, numbers);
    }
    if (this.options.numbers) {
      for (const [id, dmg] of numbers) {
        const p = this.placeOf(battle, id);
        if (p && dmg >= 1) damageNumber(this.pool, p.x, p.y, p.h + 8, dmg);
      }
    }
  }

  /**
   * Bodenpunkt (Welt) und Höhe einer Truppe oder eines Gebäudes.
   * @param {any} battle @param {number} id
   * @returns {{x: number, y: number, h: number, fx: number, fy: number} | null}
   */
  placeOf(battle, id) {
    const b = battle.buildingById.get(id);
    if (b) {
      const g = fieldToIso(b.x + b.size / 2, b.y + b.size / 2);
      return { x: g.x, y: g.y, h: Math.min(24, artHeight(b.type, b.level) * 0.6), fx: b.x + b.size / 2, fy: b.y + b.size / 2 };
    }
    const t = this.known.get(id);
    if (!t) return null;
    const g = fieldToIso(t.x, t.y);
    return { x: g.x, y: g.y, h: t.air ? AIR_HEIGHT + 4 : 6, fx: t.x, fy: t.y };
  }

  /** @param {number} amp Pixel */
  addShake(amp) {
    if (!this.options.shake) return;
    if (this.ms - this.shake.t0 > SHAKE_MS || amp > this.shake.amp) this.shake = { amp, t0: this.ms };
  }

  /**
   * Bildschirmwackeln (in Bildschirm-Pixeln) für dieses Bild.
   * @param {number} ms
   */
  shakeOffset(ms) {
    const e = ms - this.shake.t0;
    if (!this.options.shake || e > SHAKE_MS || this.shake.amp <= 0) return { x: 0, y: 0 };
    const a = this.shake.amp * (1 - e / SHAKE_MS);
    return { x: Math.round((Math.random() * 2 - 1) * a), y: Math.round((Math.random() * 2 - 1) * a) };
  }

  /**
   * Ein Ereignis in Effekte übersetzen.
   * @param {any} battle @param {any} e @param {Map<number, number>} numbers
   */
  handle(battle, e, numbers) {
    const pool = this.pool;
    switch (e.t) {
      case 'shoot': return this.onShoot(battle, e);
      case 'flame': {
        const b = battle.buildingById.get(e.from);
        if (!b) return;
        const a = (e.dir * Math.PI) / 4;
        const wx = (Math.cos(a) - Math.sin(a)) * 16;
        const wy = (Math.cos(a) + Math.sin(a)) * 8;
        const n = Math.hypot(wx, wy) || 1;
        const g = fieldToIso(b.x + b.size / 2, b.y + b.size / 2);
        flameCone(pool, g.x + (wx / n) * 8, g.y + (wy / n) * 4, 12, wx / n, wy / n, CONFIG.buildings[b.type].range * 12);
        return;
      }
      case 'impact': return this.onImpact(battle, e);
      case 'fizzle': {
        const g = fieldToIso(e.x / FP, e.y / FP);
        dust(pool, g.x, g.y, 3, 6);
        return;
      }
      case 'hit':
        if (this.options.numbers) numbers.set(e.to, (numbers.get(e.to) ?? 0) + e.dmg / 100);
        if (e.kind === 'building' && this.known.has(e.from)) this.onTroopHit(battle, e);
        return;
      case 'heal': {
        this.attacks.set(e.from, this.ms);
        const p = this.placeOf(battle, e.to);
        if (!p) return;
        healCrosses(pool, p.x, p.y, p.h, 1);
        if (this.options.numbers) damageNumber(pool, p.x, p.y, p.h + 10, e.amount / 100, true);
        return;
      }
      case 'explode': {
        const g = fieldToIso(e.x / FP, e.y / FP);
        explosion(pool, g.x, g.y, 2, 18);
        debris(pool, g.x, g.y, MAT.fieldstone, 1);
        this.addShake(5);
        return;
      }
      case 'death': {
        const info = this.known.get(e.id);
        if (info && info.type !== 'sprengmeister') this.dying.push({ info, t0: this.ms });
        return;
      }
      case 'spawn': {
        this.spawned.set(e.id, this.ms);
        const g = fieldToIso(e.x / FP, e.y / FP);
        twinkle(pool, g.x, g.y, '#e8f4ff', 6);
        return;
      }
      case 'split':
        for (const id of e.into) this.spawned.delete(id);
        return;
      case 'trap': return this.onTrap(battle, e);
      case 'destroyed': {
        const b = battle.buildingById.get(e.id);
        if (!b) return;
        const g = fieldToIso(b.x + b.size / 2, b.y + b.size / 2);
        debris(pool, g.x, g.y, materialOf(b.type, b.level), b.size);
        if (b.size >= 2 && CONFIG.buildings[b.type].category !== 'wall') explosion(pool, g.x, g.y, 6, 6 + b.size * 2);
        if (b.size >= 4) this.addShake(3);
        return;
      }
      case 'reveal': {
        const p = this.placeOf(battle, e.id);
        if (p) twinkle(pool, p.x, p.y, '#bfe8ff', 10);
        return;
      }
      default:
    }
  }

  /** @param {any} battle @param {any} e */
  onShoot(battle, e) {
    const b = battle.buildingById.get(e.from);
    const tick = e.tick;
    if (!b) {
      // Katapult: Stein auf den Einschlagpunkt
      const t = this.known.get(e.from);
      if (!t) return;
      this.attacks.set(e.from, this.ms);
      this.addShot('stone', { x: t.x, y: t.y, h: 16 }, { x: e.x / FP, y: e.y / FP, h: 0 }, null, tick, e.impactTick);
      return;
    }
    const top = artHeight(b.type, b.level);
    /** @type {{x: number, y: number, h: number}} */
    const from = { x: b.x + b.size / 2, y: b.y + b.size / 2, h: top };
    const target = this.known.get(e.to);
    const to = { x: target ? target.x : e.x / FP, y: target ? target.y : e.y / FP, h: target?.air ? AIR_HEIGHT + 4 : 6 };
    if (e.flightTicks === 0) {
      const a = fieldToIso(from.x, from.y, from.h);
      const t = fieldToIso(to.x, to.y, to.h);
      this.beams.push({ from: a, targetId: e.to, to: t, t0: this.ms });
      sparks(this.pool, fieldToIso(to.x, to.y).x, fieldToIso(to.x, to.y).y, to.h, 5);
      return;
    }
    const kind = /** @type {any} */ (DEFENSE_SHOT)[e.projectile] ?? 'ball';
    if (kind === 'mortar') {
      this.addShot(kind, from, { x: e.x / FP, y: e.y / FP, h: 0 }, null, tick, tick + e.flightTicks);
    } else {
      this.addShot(kind, from, to, e.to, tick, tick + e.flightTicks);
    }
  }

  /**
   * @param {import('./shots.js').ShotKind} kind
   * @param {{x: number, y: number, h: number}} from @param {{x: number, y: number, h: number}} to
   * @param {number | null} targetId @param {number} t0 @param {number} t1
   * @param {((s: Shot) => void) | null} [land]
   */
  addShot(kind, from, to, targetId, t0, t1, land = null) {
    this.shots.push({ kind, from, to, targetId, t0, t1, arc: SHOT_STYLE[kind].arc, land, trailAt: 0 });
  }

  /** @param {any} battle @param {any} e */
  onImpact(battle, e) {
    const pool = this.pool;
    const b = battle.buildingById.get(e.from);
    const type = b ? b.type : this.known.get(e.from)?.type;
    const air = type === 'luftabwehr';
    const g = fieldToIso(e.x / FP, e.y / FP);
    const h = air ? AIR_HEIGHT + 4 : 4;
    if (type === 'moerser') {
      explosion(pool, g.x, g.y, 0, 12);
      dust(pool, g.x, g.y, 8, 16);
    } else if (type === 'katapult') {
      dust(pool, g.x, g.y, 8, 14);
      debris(pool, g.x, g.y, MAT.fieldstone, 1);
    } else if (air) {
      explosion(pool, g.x, g.y, h, 6);
    } else if (type === 'bogenturm') {
      dust(pool, g.x, g.y, 2, 5);
    } else {
      sparks(pool, g.x, g.y, h, 6);
      dust(pool, g.x, g.y, 3, 7);
    }
  }

  /** Angriff einer Truppe auf ein Gebäude (Nahkampf, Pfeil, Feuerball, Bombe). @param {any} battle @param {any} e */
  onTroopHit(battle, e) {
    const t = /** @type {TroopInfo} */ (this.known.get(e.from));
    if (this.attacks.get(e.from) === this.ms) return; // Fläche: nur einmal pro Schlag
    this.attacks.set(e.from, this.ms);
    const p = this.placeOf(battle, e.to);
    if (!p) return;
    const pool = this.pool;
    const at = { x: p.fx, y: p.fy, h: p.h };
    if (t.type === 'bogenschuetze') {
      this.addShot('arrow', { x: t.x, y: t.y, h: 10 }, at, null, e.tick, e.tick + 3, () => dust(pool, p.x, p.y, 2, 4));
    } else if (t.type === 'magier') {
      this.addShot('fireball', { x: t.x, y: t.y, h: 20 }, at, null, e.tick, e.tick + 4,
        () => explosion(pool, p.x, p.y, p.h * 0.5, 7));
    } else if (t.type === 'bombenballon') {
      this.addShot('bomb', { x: t.x, y: t.y, h: AIR_HEIGHT }, { x: t.x, y: t.y, h: 0 }, null, e.tick, e.tick + 3, () => {
        const g = fieldToIso(t.x, t.y);
        explosion(pool, g.x, g.y, 0, 10);
        this.addShake(1.5);
      });
    } else {
      // Nahkampf: Staub und Funken an der Kontaktstelle
      const cx = t.x + (p.fx - t.x) * 0.5;
      const cy = t.y + (p.fy - t.y) * 0.5;
      const g = fieldToIso(cx, cy);
      const big = t.type === 'steingolem' || t.type === 'schildtraeger';
      sparks(pool, g.x, g.y, t.air ? AIR_HEIGHT : 6, big ? 5 : 3);
      dust(pool, g.x, g.y, big ? 5 : 2, big ? 10 : 6);
    }
  }

  /** @param {any} battle @param {any} e */
  onTrap(battle, e) {
    const b = battle.buildingById.get(e.id);
    if (!b) return;
    const g = fieldToIso(b.x + 0.5, b.y + 0.5);
    if (e.type === 'bombe' && e.phase === 'explode') {
      explosion(this.pool, g.x, g.y, 0, 20);
      dust(this.pool, g.x, g.y, 10, 20);
      this.addShake(5);
    } else if (e.type === 'luftmine') {
      const t = this.known.get(e.hits?.[0]);
      const w = t ? fieldToIso(t.x, t.y) : g;
      explosion(this.pool, w.x, w.y, AIR_HEIGHT + 4, 12);
      this.addShake(2.5);
    } else if (e.type === 'federfalle') {
      twinkle(this.pool, g.x, g.y, MAT.metal[0], 8);
      e.removed?.forEach((/** @type {number} */ id, /** @type {number} */ i) => {
        const info = this.known.get(id);
        if (info) this.flings.push({ info, t0: this.ms, side: i % 2 ? -1 : 1 });
      });
    }
  }

  /** Partikel bewegen, Abgelaufenes wegräumen. @param {number} dtMs @param {number} now Tick + alpha */
  update(dtMs, now) {
    this.pool.update(dtMs);
    const ms = this.ms;
    this.shots = this.shots.filter((s) => {
      if (shotProgress(s, now) < 1) return true;
      s.land?.(s);
      return false;
    });
    this.beams = this.beams.filter((b) => ms - b.t0 < 220);
    this.dying = this.dying.filter((d) => ms - d.t0 < DIE_MS + GRAVE_MS);
    this.flings = this.flings.filter((f) => ms - f.t0 < FLING_MS);
    for (const [id, t0] of this.spawned) if (ms - t0 > DROP_MS) this.spawned.delete(id);
  }

  /**
   * Bodeneffekte vor allem anderen: Portale der wartenden Absetz-Befehle.
   * @param {CanvasRenderingContext2D} ctx @param {any} battle @param {number} now Tick + alpha
   * @param {(playerId: number) => 'blau'|'rot'} colorOf
   */
  drawGround(ctx, battle, now, colorOf) {
    for (const i of battle.pending ?? []) {
      if (i.kind !== 'deploy' || i.tick > now || i.execTick <= battle.tick - 1) continue;
      const k = Math.min(1, (now - i.tick) / Math.max(1, i.execTick - i.tick));
      const g = fieldToIso(i.cellX + 0.5, i.cellY + 0.5);
      drawPortal(ctx, g.x, g.y, k, TEAM[colorOf(i.playerId)], this.ms);
    }
    for (const [id, t0] of this.spawned) {
      const t = this.known.get(id);
      if (!t) continue;
      const g = fieldToIso(t.x, t.y);
      drawPortal(ctx, g.x, g.y, 1 + (this.ms - t0) / DROP_MS, TEAM[colorOf(t.team)], this.ms);
    }
  }

  /**
   * Alles über der Szene: Geschosse, Blitze, Partikel.
   * @param {CanvasRenderingContext2D} ctx @param {number} now Tick + alpha
   */
  drawTop(ctx, now) {
    for (const s of this.shots) {
      if (s.targetId !== null) {
        const t = this.known.get(s.targetId);
        if (t) s.to = { x: t.x, y: t.y, h: s.to.h };
      }
      drawShot(ctx, s, now, this.pool, this.ms);
    }
    for (const b of this.beams) {
      const t = this.known.get(b.targetId);
      const to = t ? fieldToIso(t.x, t.y, t.air ? AIR_HEIGHT + 4 : 6) : b.to;
      drawBeam(ctx, b.from, to, (this.ms - b.t0) / 220);
    }
    this.pool.draw(ctx);
  }
}
