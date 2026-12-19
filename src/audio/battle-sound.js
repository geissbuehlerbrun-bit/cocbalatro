/**
 * Kampf-Ton (Prompt 23): liest neue Einträge aus battle.events (wie die
 * Effekt-Regie) und spielt passende Sounds, mit Stereo nach der Position
 * auf dem Bildschirm. Die Logik (src/core) kennt kein Audio; hier wird nur
 * gelesen. Zu alte Ereignisse (Nachholen nach Ruckeln) bleiben still.
 */
import { CONFIG } from '../config.js';
import { FP } from '../core/fixed.js';
import { playSfx } from './sfx.js';
import { buzz } from './haptics.js';

const MAX_LAG_TICKS = 10;
/** Schuss-Sound je Verteidigung. */
const SHOT = Object.freeze({
  kanone: 'cannon', bogenturm: 'bowString', moerser: 'mortar', luftabwehr: 'rocket', ballista: 'ballista', blitzturm: 'lightning',
});
/** Einschlag je Schütze. */
const IMPACT = Object.freeze({
  kanone: 'arrowHit', bogenturm: 'arrowHit', ballista: 'arrowHit', moerser: 'explosion', luftabwehr: 'explosion', katapult: 'explosion',
});

/** Mauer-Material: Stufe 1 Holz, 2–4 Stein, 5 Gold. @param {number} level */
export function wallMaterial(level) {
  return level <= 1 ? 'holz' : level >= 5 ? 'gold' : 'stein';
}

/**
 * Welcher Sound zu einem Ereignis? (rein, für Tests)
 * @param {any} e Ereignis
 * @param {{buildingType: (id: number) => {type: string, level: number, size: number} | null, troopType: (id: number) => string | null}} look
 * @returns {{name: string, opt?: any, at?: number, haptic?: 'bigExplosion'} | null} at = Feld-Id für die Position
 */
export function soundFor(e, look) {
  switch (e.t) {
    case 'spawn': return { name: 'deploy' };
    case 'shoot': {
      const b = look.buildingType(e.from);
      if (b) {
        const name = SHOT[/** @type {keyof typeof SHOT} */ (b.type)];
        if (!name) return null;
        const flight = (e.flightTicks ?? 0) / CONFIG.battle.ticksPerSecond;
        return { name, opt: name === 'mortar' ? { flight } : undefined, at: e.from };
      }
      return look.troopType(e.from) === 'katapult' ? { name: 'cannon', at: e.from } : null;
    }
    case 'impact': {
      const from = look.buildingType(e.from)?.type ?? look.troopType(e.from) ?? '';
      const name = IMPACT[/** @type {keyof typeof IMPACT} */ (from)];
      return name ? { name, opt: { big: false } } : null;
    }
    case 'hit': {
      if (look.buildingType(e.from)) return null; // Verteidigung: Schuss-Sound reicht
      const type = look.troopType(e.from);
      if (!type) return null;
      if (type === 'bogenschuetze') return { name: 'bowString', at: e.from };
      if (type === 'magier') return { name: 'lightning', at: e.from };
      if (type === 'katapult' || type === 'heiler') return null;
      return { name: 'swordHit', at: e.from };
    }
    case 'flame': return { name: 'flame', at: e.from };
    case 'explode': return { name: 'explosion', opt: { big: false } };
    case 'heal': return { name: 'heal', at: e.to };
    case 'death': return look.troopType(e.id) === 'steingolem' ? { name: 'golemCrumble' } : null;
    case 'destroyed': {
      const b = look.buildingType(e.id);
      if (!b) return null;
      if (CONFIG.buildings[b.type]?.category === 'wall') return { name: 'wallBreak', opt: { material: wallMaterial(b.level) }, at: e.id };
      const big = b.size >= CONFIG.audio.bigExplosionMinSize;
      return big ? { name: 'explosion', opt: { big: true }, at: e.id, haptic: 'bigExplosion' } : { name: 'buildingDestroyed', at: e.id };
    }
    case 'trap':
      if (e.type === 'bombe' && e.phase === 'explode') return { name: 'bomb' };
      if (e.type === 'federfalle') return { name: 'spring', at: e.id };
      if (e.type === 'luftmine') return { name: 'airMine', at: e.id };
      return null;
    default: return null;
  }
}

export class BattleSound {
  constructor() {
    /** @type {any} */
    this.battle = null;
    this.cursor = 0;
    /** @type {Map<number, string>} Truppen-Id → Art (auch nach dem Tod) */
    this.troops = new Map();
    /** @type {string[]} zuletzt gespielte Sounds (Tests/Anzeige) */
    this.recent = [];
  }

  /**
   * Neue Ereignisse hören.
   * @param {any} battle
   * @param {(fx: number, fy: number) => number} panAt Feld → pan (−1 … 1)
   */
  sync(battle, panAt = () => 0) {
    if (battle !== this.battle || battle.events.length < this.cursor) {
      this.battle = battle;
      this.cursor = battle.events.length; // Vergangenes nicht nachspielen
      this.troops.clear();
      for (const t of battle.troops ?? []) this.troops.set(t.id, t.type);
      return;
    }
    const look = {
      buildingType: (/** @type {number} */ id) => battle.buildingById?.get(id) ?? null,
      troopType: (/** @type {number} */ id) => this.troops.get(id) ?? null,
    };
    const ev = battle.events;
    for (; this.cursor < ev.length; this.cursor++) {
      const e = ev[this.cursor];
      if (e.t === 'spawn' || e.t === 'split') this.learn(battle, e);
      if (e.tick < battle.tick - MAX_LAG_TICKS) continue;
      const s = soundFor(e, look);
      if (!s) continue;
      const pan = this.panOf(battle, e, s.at, panAt);
      if (playSfx(s.name, { ...(s.opt ?? {}), pan })) this.recent.push(s.name);
      if (s.haptic) buzz(s.haptic);
    }
    if (this.recent.length > 50) this.recent.splice(0, this.recent.length - 50);
  }

  /** Truppen-Arten merken. @param {any} battle @param {any} e */
  learn(battle, e) {
    if (e.t === 'spawn') this.troops.set(e.id, e.type);
    else for (const id of e.into ?? []) this.troops.set(id, battle.troops?.find((t) => t.id === id)?.type ?? this.troops.get(e.id) ?? '');
  }

  /**
   * Stereo-Position aus Feld (x, y in FP) oder Gebäude/Truppe.
   * @param {any} battle @param {any} e @param {number | undefined} id @param {(fx: number, fy: number) => number} panAt
   */
  panOf(battle, e, id, panAt) {
    if (typeof e.x === 'number' && typeof e.y === 'number') return panAt(e.x / FP, e.y / FP);
    if (id === undefined) return 0;
    const b = battle.buildingById?.get(id);
    if (b) return panAt(b.x + b.size / 2, b.y + b.size / 2);
    const t = battle.troops?.find((x) => x.id === id);
    return t ? panAt(t.x / FP, t.y / FP) : 0;
  }
}
