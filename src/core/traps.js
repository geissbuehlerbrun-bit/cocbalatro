/**
 * Fallen im Kampf (SPEC 5). Pro Tick stepTraps(battle), Fallen in
 * ID-Reihenfolge. Jede Falle löst einmal pro Kampf aus und ist bis dahin
 * für den Angreifer unsichtbar (Event 'trapReveal' beim Auslösen).
 */
import { CONFIG } from '../config.js';
import { dist2 } from './fixed.js';
import { cellAtFP, cellIndex } from './grid.js';
import { emit } from './battle-state.js';
import { takeDamage } from './troops.js';
import { centerOf, defenseStats } from './defenses.js';

/** @typedef {import('./battle-state.js').Battle} Battle */
/** @typedef {import('./battle-state.js').BattleBuilding} BattleBuilding */
/** @typedef {import('./troops.js').Troop} Troop */

/**
 * Aktive Truppe (auf dem Feld, nicht spawning)?
 * @param {Troop} t
 * @returns {boolean}
 */
function active(t) {
  return t.state === 'moving' || t.state === 'attacking';
}

/**
 * Ein Tick für alle Fallen.
 * @param {Battle} battle
 */
export function stepTraps(battle) {
  for (const trap of battle.buildings) {
    if (!trap.alive || !trap.isTrap) continue;
    if (trap.triggered) {
      if (trap.type === 'bombe' && battle.tick >= trap.fuseTick) explodeBomb(trap, battle);
      continue;
    }
    switch (trap.type) {
      case 'bombe': checkBomb(trap, battle); break;
      case 'federfalle': checkSpring(trap, battle); break;
      case 'luftmine': checkAirMine(trap, battle); break;
      default: break;
    }
  }
}

/**
 * Markiert eine Falle als ausgelöst und sichtbar.
 * @param {BattleBuilding} trap
 * @param {Battle} battle
 * @param {number} byId
 */
function trigger(trap, battle, byId) {
  trap.triggered = true;
  emit(battle, { t: 'trapReveal', id: trap.id, type: trap.type, by: byId });
}

/**
 * Verbraucht eine Falle (für diesen Kampf).
 * @param {BattleBuilding} trap
 */
function consume(trap) {
  trap.alive = false;
}

/**
 * Bombe: Bodentruppe näher als triggerRadius → Zünder.
 * @param {BattleBuilding} trap
 * @param {Battle} battle
 */
function checkBomb(trap, battle) {
  const s = defenseStats(trap);
  const c = centerOf(trap);
  const r2 = s.triggerRadiusFP * s.triggerRadiusFP;
  const t = battle.troops.find((x) => active(x) && !x.air && dist2(c.x, c.y, x.x, x.y) < r2);
  if (!t) return;
  trigger(trap, battle, t.id);
  trap.fuseTick = battle.tick + s.trapDelayTicks;
  emit(battle, { t: 'trap', id: trap.id, type: 'bombe', phase: 'fuse', explodeTick: trap.fuseTick });
}

/**
 * Bombe explodiert: Schaden an alle Bodentruppen im Radius.
 * @param {BattleBuilding} trap
 * @param {Battle} battle
 */
function explodeBomb(trap, battle) {
  const s = defenseStats(trap);
  const c = centerOf(trap);
  const r2 = s.splashFP * s.splashFP;
  const victims = battle.troops.filter((t) => active(t) && !t.air && dist2(c.x, c.y, t.x, t.y) <= r2);
  emit(battle, { t: 'trap', id: trap.id, type: 'bombe', phase: 'explode', x: c.x, y: c.y, r: s.splashFP,
    hits: victims.map((t) => t.id) });
  for (const t of victims) takeDamage(t, s.trapDamage100, battle, trap.id);
  consume(trap);
}

/**
 * Federfalle: Bodentruppe auf dem Feld → entfernt Bodentruppen im Radius
 * nach ID, solange die Summe der Plätze ≤ maxSlotsRemoved bleibt; zu grosse
 * Truppen werden übersprungen.
 * @param {BattleBuilding} trap
 * @param {Battle} battle
 */
function checkSpring(trap, battle) {
  const cell = cellIndex(trap.x, trap.y);
  const onIt = battle.troops.find((x) => active(x) && !x.air && cellAtFP(x.x, x.y) === cell);
  if (!onIt) return;
  trigger(trap, battle, onIt.id);
  const s = defenseStats(trap);
  const c = centerOf(trap);
  const r2 = s.effectRadiusFP * s.effectRadiusFP;
  const nearby = battle.troops
    .filter((t) => active(t) && !t.air && dist2(c.x, c.y, t.x, t.y) <= r2)
    .sort((a, b) => a.id - b.id);
  let slots = 0;
  /** @type {number[]} */
  const removed = [];
  for (const t of nearby) {
    const size = CONFIG.troops[t.type].slots;
    if (slots + size > s.maxSlotsRemoved) continue;
    slots += size;
    t.state = 'removed';
    removed.push(t.id);
  }
  emit(battle, { t: 'trap', id: trap.id, type: 'federfalle', phase: 'spring', removed });
  consume(trap);
}

/**
 * Luftmine: Lufttruppe näher als triggerRadius → Schaden an genau dieser
 * (der nächsten, Gleichstand kleinere ID).
 * @param {BattleBuilding} trap
 * @param {Battle} battle
 */
function checkAirMine(trap, battle) {
  const s = defenseStats(trap);
  const c = centerOf(trap);
  const r2 = s.triggerRadiusFP * s.triggerRadiusFP;
  let best = null;
  let bestD = Infinity;
  for (const t of battle.troops) {
    if (!active(t) || !t.air) continue;
    const d = dist2(c.x, c.y, t.x, t.y);
    if (d < r2 && d < bestD) { bestD = d; best = t; }
  }
  if (!best) return;
  trigger(trap, battle, best.id);
  emit(battle, { t: 'trap', id: trap.id, type: 'luftmine', phase: 'explode', hits: [best.id] });
  takeDamage(best, s.trapDamage100, battle, trap.id);
  consume(trap);
}
