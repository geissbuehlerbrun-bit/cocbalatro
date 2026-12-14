/**
 * Startet die echte Kampf-Szene aus dem «Kampf-Test» (Sandbox).
 *   Kobold-Dorf: Raid mit Beute.
 *   Test-Dorf:   PvP-Probe; der Gegner (Bot) greift vorher mit der
 *                Startarmee ein Startdorf an, damit es ein zweites
 *                Ergebnis, Leben und ein Gegner-Replay gibt.
 */
import { createBattle, runFast } from '../core/battle.js';
import { createStartArmy } from '../core/army.js';
import { createStartVillage } from '../core/village.js';
import { queueSimpleAttack } from '../core/kobold-bot.js';

const OPPONENT_ID = 2;
const OPPONENT_NAME = 'Bot Brummbart';

/**
 * Angriff des Bot-Gegners auf ein Startdorf mit Kanone (ohne Grafik).
 * @param {number} seed
 * @returns {import('./battle-scene.js').RecordedBattle}
 */
export function botOpponentBattle(seed) {
  const village = createStartVillage();
  const params = {
    defenderVillage: { buildings: [...village.buildings, { id: 99, type: 'kanone', level: 2, x: 9, y: 15 }] },
    attackerArmy: createStartArmy(), attackerResearch: {}, seed: seed + 1, mode: /** @type {const} */ ('pvp'),
  };
  const battle = createBattle(params);
  queueSimpleAttack(battle, OPPONENT_ID);
  const result = runFast(battle);
  return { params, inputs: battle.inputs, result };
}

/**
 * Szenen-Parameter aus der Auswahl im Kampf-Test.
 * @param {import('../core/battle.js').BattleParams} params
 * @param {{title: string, ante: number, onDone: () => void}} o
 * @returns {import('./battle-scene.js').BattleSceneParams}
 */
export function battleSetup(params, o) {
  const base = { params, ante: o.ante, color: /** @type {const} */ ('blau'), onDone: o.onDone };
  if (params.mode === 'kobold') return { ...base, title: o.title };
  return {
    ...base,
    title: OPPONENT_NAME,
    pvp: { lives: [3, 3], opponent: botOpponentBattle(params.seed) },
  };
}
