/**
 * Tutorial-Ziele der Kampf-Szene (Spotlight-Rechtecke in Spielkoordinaten):
 *   troopCards – Truppenleiste unten
 *   field      – Schlachtfeld zwischen den Leisten
 *   goldlager  – erstes stehendes Goldlager (Kobold- oder Spieler-Lager)
 */
import { artHeight } from '../render/buildings/index.js';
import { buildingScreenRect } from './tutorial.js';

/**
 * @param {import('./battle-scene.js').BattleScene} s
 * @param {string} name
 * @returns {import('./tutorial.js').Rect | null}
 */
export function battleTarget(s, name) {
  // nach dem Kampf (Ergebnis-Karte, Replay) nichts mehr sperren
  if (s.phase !== 'countdown' && s.phase !== 'fight') return null;
  const view = s.scenes.view;
  const cards = s.hud.cards;
  const cardsTop = cards.length ? Math.min(...cards.map((c) => c.y)) : view.height;
  if (name === 'troopCards') {
    if (cards.length === 0) return null;
    const x0 = Math.min(...cards.map((c) => c.x));
    const x1 = Math.max(...cards.map((c) => c.x + c.w));
    return { x: x0, y: cardsTop, w: x1 - x0, h: Math.max(...cards.map((c) => c.y + c.h)) - cardsTop };
  }
  if (name === 'field') {
    const top = s.hud.topH + 6;
    return { x: 8, y: top, w: view.width - 16, h: cardsTop - top - 10 };
  }
  if (name === 'goldlager') {
    const b = s.battle.buildings.find((x) => x.alive && x.type.endsWith('goldlager'));
    if (!b) return null;
    return buildingScreenRect(s.renderer.camera, b.x, b.y, b.size, artHeight(b.type, b.level));
  }
  return null;
}
