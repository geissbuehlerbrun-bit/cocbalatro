/**
 * Einfacher Bot-Angriff (Balance-Check der Kobold-Layouts, Debug-Szene,
 * später Grundlage für Bots): die ganze Armee in 2 Gruppen an der Seite,
 * die dem Rathaus am nächsten ist, alles im selben Tick.
 */
import { CONFIG } from '../config.js';
import { createBattle, queueDeploy, runFast } from './battle.js';
import { createStartArmy } from './army.js';
import { FIELD_SIZE, BORDER, cellIndex } from './grid.js';
import { koboldLoot } from './kobold.js';

/** @typedef {'N'|'O'|'S'|'W'} Side */

/** Abstand der beiden Gruppen vom Rathaus entlang der Seite (Felder). */
const GROUP_OFFSET = 4;

/**
 * Seite (N/O/S/W) mit dem kürzesten Abstand zum Rathaus; Gleichstand → N, O, S, W.
 * @param {{x: number, y: number, size: number}} hall Rathaus in Dorf-Koordinaten
 * @returns {Side}
 */
export function nearestSide(hall) {
  const n = CONFIG.battle.villageSize;
  const dist = { N: hall.y, O: n - hall.x - hall.size, S: n - hall.y - hall.size, W: hall.x };
  return /** @type {Side} */ (['N', 'O', 'S', 'W'].reduce((a, b) => (dist[b] < dist[a] ? b : a)));
}

/**
 * Plant den Bot-Angriff im laufenden Kampf (queueDeploy für jede Einheit).
 * @param {ReturnType<typeof createBattle>} battle
 * @param {number} playerId
 * @returns {Side | null} gewählte Seite, null ohne Rathaus
 */
export function queueSimpleAttack(battle, playerId) {
  const hall = battle.buildings.find((b) => CONFIG.buildings[b.type].townHall);
  if (!hall) return null;
  // battle.buildings liegen in Feld-Koordinaten (mit Rand)
  const side = nearestSide({ x: hall.x - BORDER, y: hall.y - BORDER, size: hall.size });
  const hx = hall.x + Math.floor(hall.size / 2);
  const hy = hall.y + Math.floor(hall.size / 2);
  const mask = battle.grid.deployMask();
  /** Feld am Rand Richtung Rathaus, so nah wie erlaubt. @param {number} offset */
  const spot = (offset) => {
    const along = side === 'N' || side === 'S' ? hx + offset : hy + offset;
    /** @type {number[] | null} */
    let best = null;
    for (let d = 0; d < FIELD_SIZE; d++) {
      const [cx, cy] = side === 'N' ? [along, d] : side === 'S' ? [along, FIELD_SIZE - 1 - d]
        : side === 'W' ? [d, along] : [FIELD_SIZE - 1 - d, along];
      if (!mask[cellIndex(cx, cy)]) break;
      best = [cx, cy];
    }
    return best;
  };
  const groups = [spot(-GROUP_OFFSET), spot(GROUP_OFFSET)];
  for (const type of Object.keys(battle.reserve).sort()) {
    for (let i = 0; i < battle.reserve[type]; i++) {
      const g = groups[i % 2] ?? groups[1 - (i % 2)];
      if (!g) continue;
      queueDeploy(battle, { playerId, type, cellX: g[0], cellY: g[1], tick: battle.tick });
    }
  }
  return side;
}

/**
 * Kompletter Bot-Angriff der Startarmee auf ein Kobold-Dorf.
 * @param {'lager'|'festung'} art
 * @param {import('./village-base.js').Village | {buildings: object[]}} village
 * @param {number} [ante]
 */
export function botAttack(art, village, ante = 1) {
  const battle = createBattle({
    defenderVillage: /** @type {any} */ (village), attackerArmy: createStartArmy(), seed: 1, mode: 'kobold',
    koboldLoot: koboldLoot(art, ante),
    durationSeconds: art === 'lager' ? CONFIG.timers.koboldCamp : CONFIG.timers.koboldFortress,
  });
  const side = queueSimpleAttack(battle, 1);
  const result = runFast(battle);
  const alive = battle.troops.filter((t) => t.state !== 'removed' && t.state !== 'dead').length;
  return { side, percent: result.percent, stars: result.stars, loot: result.loot, ticks: result.ticksUsed, alive, battle };
}
