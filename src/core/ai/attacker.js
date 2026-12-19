/**
 * Angriffs-KI (Prompt 11): plant aus dem sichtbaren Gegnerdorf und der
 * eigenen Armee eine Liste von Absetz-Befehlen mit Ticks. Läuft in Browser
 * und Node.
 *
 * Sichtbar sind alle Gebäude ausser Fallen und versteckten Verteidigungen
 * (Blitzturm); visibleVillage() filtert entsprechend.
 *
 * Ablauf (Ticks ab Planungsbeginn):
 *   Seite mit der wenigsten Verteidigungs-DPS in Reichweite des Randes.
 *   Tanks (Golem, Schildträger) zuerst, 2 s danach Sprengmeister an die
 *   nächste Mauer, dann Heiler hinter die Tanks, dann Fernkämpfer/Magier/
 *   Katapulte. Lufttruppen gesammelt auf der Seite mit der schwächsten
 *   Luftabwehr. Plünderer (nur Kobold-Kämpfe) an die Flanke zum Lager.
 *   Der Rest am Ende, verteilt. Ohne Tanks gehen Krieger voran.
 *
 * Schwierigkeit 0..100 (Prozent): tief = öfter zufällige Seite, Wellen mit
 * schlechterem Timing und ungenaueren Absetzpunkten.
 */
import { CONFIG } from '../../config.js';
import { isqrt } from '../fixed.js';
import { BORDER, FIELD_SIZE } from '../grid.js';

/** @typedef {import('../rng.js').Rng} Rng */
/** @typedef {'N'|'O'|'S'|'W'} Side */
/** @typedef {{type: string, x: number, y: number, level?: number}} SeenBuilding */
/** @typedef {{type: string, cellX: number, cellY: number, tick: number}} DeployCommand */

export const SIDES = Object.freeze(/** @type {Side[]} */ (['N', 'O', 'S', 'W']));
const TANKS = Object.freeze(['steingolem', 'schildtraeger']);
const RANGED = Object.freeze(['bogenschuetze', 'magier', 'katapult']);
/** Wellen-Abstände in Ticks (KI-Verhalten; 2 s nach den Tanks laut Prompt). */
const WAVE = Object.freeze({ spreng: 20, heiler: 30, ranged: 40, rest: 70 });
/** Zusätzliche Felder über die Reichweite hinaus, die als «gefährlich» zählen. */
const DANGER_MARGIN = 2;

/**
 * Sichtbarer Teil eines Dorfs: ohne Fallen und ohne versteckte Gebäude.
 * @param {{buildings: Array<{type: string, x: number | null, y: number | null}>}} village
 * @returns {SeenBuilding[]}
 */
export function visibleVillage(village) {
  return /** @type {SeenBuilding[]} */ (village.buildings.filter((b) => {
    const def = CONFIG.buildings[b.type];
    return b.x !== null && b.y !== null && def.category !== 'trap' && !def.hidden;
  }));
}

/**
 * Eigene Absetz-Maske aus den sichtbaren Gebäuden (wie BattleGrid, aber ohne
 * versteckte Gebäude). Nur als Ersatz, wenn kein canDeploy übergeben wird.
 * @param {SeenBuilding[]} seen
 * @returns {(cx: number, cy: number) => boolean}
 */
function ownMask(seen) {
  const mask = new Array(FIELD_SIZE * FIELD_SIZE).fill(true);
  const reach = CONFIG.battle.deployClearance - 1;
  for (const b of seen) {
    const size = CONFIG.buildings[b.type].size;
    for (let y = b.y + BORDER - reach; y < b.y + BORDER + size + reach; y++) {
      for (let x = b.x + BORDER - reach; x < b.x + BORDER + size + reach; x++) {
        if (x >= 0 && y >= 0 && x < FIELD_SIZE && y < FIELD_SIZE) mask[y * FIELD_SIZE + x] = false;
      }
    }
  }
  return (cx, cy) => cx >= 0 && cy >= 0 && cx < FIELD_SIZE && cy < FIELD_SIZE && mask[cy * FIELD_SIZE + cx];
}

/**
 * Absetzlinie einer Seite: pro Position entlang der Seite das innerste
 * erlaubte Feld, das vom Rand aus zusammenhängend erreichbar ist.
 * @param {Side} side
 * @param {(cx: number, cy: number) => boolean} canDeploy
 * @returns {Array<[number, number]>}
 */
export function deployLine(side, canDeploy) {
  /** @type {Array<[number, number]>} */
  const line = [];
  for (let along = 0; along < FIELD_SIZE; along++) {
    /** @type {[number, number] | null} */
    let best = null;
    for (let d = 0; d < FIELD_SIZE; d++) {
      const cx = side === 'N' || side === 'S' ? along : side === 'W' ? d : FIELD_SIZE - 1 - d;
      const cy = side === 'W' || side === 'O' ? along : side === 'N' ? d : FIELD_SIZE - 1 - d;
      if (!canDeploy(cx, cy)) break;
      best = [cx, cy];
    }
    if (best) line.push(best);
  }
  return line;
}

/**
 * Mittelpunkt eines Gebäudes in doppelten Feld-Koordinaten.
 * @param {SeenBuilding} b
 */
function center2(b) {
  const size = CONFIG.buildings[b.type].size;
  return { x2: 2 * (b.x + BORDER) + size, y2: 2 * (b.y + BORDER) + size };
}

/**
 * Doppelter Abstand eines Feldes zu einem Gebäudemittelpunkt.
 * @param {[number, number]} cell
 * @param {{x2: number, y2: number}} c
 */
function dist2x(cell, c) {
  const dx = 2 * cell[0] + 1 - c.x2;
  const dy = 2 * cell[1] + 1 - c.y2;
  return isqrt(dx * dx + dy * dy);
}

/**
 * Summe der Verteidigungs-DPS, die die Absetzlinie erreichen.
 * @param {Array<[number, number]>} line
 * @param {SeenBuilding[]} seen
 * @param {boolean} air true = Luft, false = Boden
 */
export function sideDanger(line, seen, air) {
  let danger = 0;
  for (const b of seen) {
    const def = CONFIG.buildings[b.type];
    if (def.category !== 'defense' || !(air ? def.hitsAir : def.hitsGround)) continue;
    const c = center2(b);
    const reach2 = Math.round(2 * def.range) + def.size + 2 * DANGER_MARGIN;
    if (line.some((cell) => dist2x(cell, c) <= reach2)) {
      const level = b.level ?? 1;
      danger += def.dps * (100 + CONFIG.upgrades.bonusPctPerLevel * (level - 1));
    }
  }
  return danger;
}

/**
 * Feld der Linie, das einem Ziel am nächsten liegt.
 * @param {Array<[number, number]>} line
 * @param {{x2: number, y2: number}} target
 * @returns {[number, number]}
 */
function nearestOnLine(line, target) {
  let best = line[0];
  let bestD = Infinity;
  for (const cell of line) {
    const d = dist2x(cell, target);
    if (d < bestD) {
      bestD = d;
      best = cell;
    }
  }
  return best;
}

/**
 * Feld der Linie mit Versatz entlang der Seite.
 * @param {Array<[number, number]>} line
 * @param {[number, number]} anchor
 * @param {number} offset
 * @returns {[number, number]}
 */
function shifted(line, anchor, offset) {
  const i = line.indexOf(anchor);
  return line[Math.min(Math.max(i + offset, 0), line.length - 1)];
}

/**
 * Wählt die Seite mit der geringsten Gefahr; bei tiefer Schwierigkeit
 * manchmal zufällig. Gleichstand: näher am Ziel.
 * @param {Record<string, Array<[number, number]>>} lines
 * @param {SeenBuilding[]} seen
 * @param {boolean} air
 * @param {{x2: number, y2: number}} goal
 * @param {number} difficulty 0..100
 * @param {Rng} rng
 * @returns {Side | null}
 */
function chooseSide(lines, seen, air, goal, difficulty, rng) {
  const open = SIDES.filter((s) => lines[s].length > 0);
  if (open.length === 0) return null;
  if (rng.int(0, 99) >= difficulty) return rng.pick(open);
  let best = open[0];
  let bestKey = Infinity;
  for (const s of open) {
    const danger = sideDanger(lines[s], seen, air);
    const key = danger * 1000 + dist2x(nearestOnLine(lines[s], goal), goal);
    if (key < bestKey) {
      bestKey = key;
      best = s;
    }
  }
  return best;
}

/**
 * Plant den Angriff.
 * @param {{buildings: Array<{type: string, x: number | null, y: number | null, level?: number}>}} village
 *   Gegnerdorf (wird mit visibleVillage gefiltert)
 * @param {{troops: Record<string, number>}} army
 * @param {{rng: Rng, difficulty?: number, kobold?: boolean,
 *   canDeploy?: (cx: number, cy: number) => boolean}} options
 *   difficulty 0..100 (Standard 80)
 * @returns {DeployCommand[]} nach Tick sortiert, Ticks ab 0
 */
export function planAttack(village, army, options) {
  const { rng, kobold = false } = options;
  const difficulty = Math.min(Math.max(options.difficulty ?? 80, 0), 100);
  const seen = visibleVillage(village);
  const canDeploy = options.canDeploy ?? ownMask(seen);
  /** @type {Record<string, Array<[number, number]>>} */
  const lines = {};
  for (const s of SIDES) lines[s] = deployLine(s, canDeploy);

  const hall = seen.find((b) => CONFIG.buildings[b.type].townHall);
  const goal = hall ? center2(hall) : { x2: FIELD_SIZE, y2: FIELD_SIZE };
  const ground = chooseSide(lines, seen, false, goal, difficulty, rng);
  if (!ground) return [];
  const airSide = chooseSide(lines, seen, true, goal, difficulty, rng) ?? ground;

  const sloppy = 100 - difficulty; // 0 = perfekt
  const jitterTicks = () => (sloppy > 0 ? rng.int(0, Math.floor(sloppy / 2)) : 0);
  const jitterCells = () => (sloppy > 0 ? rng.int(-Math.floor(sloppy / 25), Math.floor(sloppy / 25)) : 0);
  const spacing = Math.max(1, Math.floor(CONFIG.battle.ticksPerSecond / CONFIG.battle.deployHoldPerSecond));

  const line = lines[ground];
  const main = shifted(line, nearestOnLine(line, goal), jitterCells());
  /** @type {DeployCommand[]} */
  const plan = [];
  /** @type {Record<string, number>} */
  const left = { ...army.troops };
  /**
   * Setzt count Einheiten ab start, abwechselnd auf die Punkte.
   * @param {string} type
   * @param {Array<[number, number]>} points
   * @param {number} start
   */
  const wave = (type, points, start) => {
    const n = left[type] ?? 0;
    for (let i = 0; i < n; i++) {
      const p = points[i % points.length];
      plan.push({ type, cellX: p[0], cellY: p[1], tick: start + i * spacing });
    }
    left[type] = 0;
    return start + n * spacing;
  };

  // Ohne echte Tanks übernehmen Krieger die Spitze (sonst stünden die
  // Fernkämpfer allein vorne).
  const tanks = TANKS.some((type) => (left[type] ?? 0) > 0) ? TANKS : ['krieger'];
  let t = 0;
  for (const type of tanks) t = wave(type, [main, shifted(line, main, 1), shifted(line, main, -1)], t);
  const tanksDone = t;

  // Sprengmeister an die nächste Mauer der gewählten Seite
  const walls = seen.filter((b) => b.type === 'mauer');
  if ((left.sprengmeister ?? 0) > 0) {
    let spot = main;
    if (walls.length) {
      let bestD = Infinity;
      for (const w of walls) {
        const c = center2(w);
        const cell = nearestOnLine(line, c);
        const d = dist2x(cell, c) + dist2x(cell, { x2: 2 * main[0] + 1, y2: 2 * main[1] + 1 });
        if (d < bestD) {
          bestD = d;
          spot = cell;
        }
      }
    }
    wave('sprengmeister', [spot], WAVE.spreng + jitterTicks());
  }
  wave('heiler', [main], Math.max(tanksDone, WAVE.heiler) + jitterTicks());
  let tr = Math.max(tanksDone, WAVE.ranged) + jitterTicks();
  for (const type of RANGED) {
    tr = wave(type, [shifted(line, main, -2), main, shifted(line, main, 2)], tr);
  }

  // Lufttruppen gesammelt auf der Seite mit der schwächsten Luftabwehr
  const airLine = lines[airSide];
  const airPoint = shifted(airLine, nearestOnLine(airLine, goal), jitterCells());
  let ta = WAVE.ranged + jitterTicks();
  for (const type of Object.keys(left).sort()) {
    if (CONFIG.troops[type]?.air && type !== 'heiler') ta = wave(type, [airPoint], ta);
  }

  // Plünderer an die Flanke zum Lager (nur Kobold)
  if (kobold && (left.pluenderer ?? 0) > 0) {
    const stores = seen.filter((b) => CONFIG.buildings[b.type].lootResource);
    if (stores.length) {
      let best = null;
      let bestD = Infinity;
      for (const s of SIDES) {
        if (!lines[s].length) continue;
        for (const st of stores) {
          const c = center2(st);
          const cell = nearestOnLine(lines[s], c);
          const d = dist2x(cell, c);
          if (d < bestD) {
            bestD = d;
            best = cell;
          }
        }
      }
      if (best) wave('pluenderer', [best], WAVE.ranged + jitterTicks());
    }
  }

  // Rest am Ende, verteilt über die Seite
  const spread = [shifted(line, main, -4), shifted(line, main, -1), shifted(line, main, 2), shifted(line, main, 5)];
  let rest = Math.max(tr, WAVE.rest) + jitterTicks();
  for (const type of Object.keys(left).sort()) {
    if ((left[type] ?? 0) > 0 && CONFIG.troops[type]?.trainable) rest = wave(type, spread, rest);
  }
  return plan.sort((a, b) => a.tick - b.tick || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
}
