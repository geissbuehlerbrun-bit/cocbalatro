/**
 * Layout-KI (Prompt 11): ordnet ein Dorf sinnvoll an. Läuft in Browser und Node.
 *
 * Grundmuster: Rathaus in der Mitte, Luftabwehr und Mörser innen, die übrigen
 * Verteidigungen im Ring darum, Lager und Wirtschaft aussen als Puffer,
 * Mauern als Ring (oder Kammern), Fallen in Lücken.
 *
 * Varianten:
 *   'kern'      enger Kern, eine Mauer um den ganzen Verteidigungsring
 *   'kammern'   wie kern, aber Mauern als Kammern um einzelne Verteidigungen
 *   'verteilt'  weiter Ring, Verteidigungen gestreut, Mauern als Stücke davor
 *
 * Gerechnet wird mit doppelten Koordinaten (Mittelpunkt eines Gebäudes der
 * Grösse s bei x ist 2x + s), damit alles ganzzahlig bleibt. Zufall nur aus rng.
 */
import { CONFIG } from '../../config.js';
import { isqrt } from '../fixed.js';
import { GRID_SIZE } from '../village-base.js';

/** @typedef {import('../village-base.js').Village} Village */
/** @typedef {import('../rng.js').Rng} Rng */
/** @typedef {'kern'|'kammern'|'verteilt'} LayoutVariant */

export const LAYOUT_VARIANTS = Object.freeze(/** @type {LayoutVariant[]} */ (['kern', 'kammern', 'verteilt']));

/**
 * Ziel-Abstand vom Zentrum je Gruppe, in doppelten Feldern (Mittelpunkt).
 * Reine KI-Verhaltensregel, keine Spielzahl.
 */
const RADIUS = Object.freeze({
  kern: { inner: 8, ring: 14, outer: 22 },
  kammern: { inner: 8, ring: 15, outer: 22 },
  verteilt: { inner: 10, ring: 18, outer: 22 },
});
const INNER = Object.freeze(['luftabwehr', 'moerser', 'blitzturm']);
const RING = Object.freeze(['kanone', 'bogenturm', 'flammenwerfer', 'ballista']);
/** Reihenfolge der Platzierung: grosse und wichtige zuerst. */
const ORDER = Object.freeze([
  'rathaus', ...INNER, ...RING, 'goldlager', 'energiespeicher', 'labor', 'kaserne', 'armeelager',
  'goldmine', 'energiegenerator',
]);
const CENTER2 = GRID_SIZE; // Zentrum in doppelten Koordinaten

/**
 * @param {number} x2
 * @param {number} y2
 */
function radius2(x2, y2) {
  const dx = x2 - CENTER2;
  const dy = y2 - CENTER2;
  return isqrt(dx * dx + dy * dy);
}

/** Belegungsraster für die Planung. */
class Plan {
  constructor() {
    /** @type {number[]} 0 frei, sonst Gebäude-ID */
    this.cells = new Array(GRID_SIZE * GRID_SIZE).fill(0);
    /** @type {Array<{id: number, x: number, y: number}>} */
    this.positions = [];
    /** @type {Array<{type: string, x2: number, y2: number, x: number, y: number, size: number}>} */
    this.placed = [];
  }

  /** @param {number} x @param {number} y */
  at(x, y) {
    return x < 0 || y < 0 || x >= GRID_SIZE || y >= GRID_SIZE ? -1 : this.cells[y * GRID_SIZE + x];
  }

  /**
   * Fläche frei? Mit gap zusätzlich ein freier Rand rundherum (Platz für
   * Wege, Mauern und Fallen).
   * @param {number} x @param {number} y @param {number} size @param {number} gap
   */
  free(x, y, size, gap) {
    if (x < 0 || y < 0 || x + size > GRID_SIZE || y + size > GRID_SIZE) return false;
    for (let cy = y - gap; cy < y + size + gap; cy++) {
      for (let cx = x - gap; cx < x + size + gap; cx++) {
        const v = this.at(cx, cy);
        if (v > 0) return false;
      }
    }
    return true;
  }

  /** @param {{id: number, type: string}} b @param {number} x @param {number} y */
  put(b, x, y) {
    const size = CONFIG.buildings[b.type].size;
    for (let cy = y; cy < y + size; cy++) for (let cx = x; cx < x + size; cx++) this.cells[cy * GRID_SIZE + cx] = b.id;
    this.positions.push({ id: b.id, x, y });
    this.placed.push({ type: b.type, x2: 2 * x + size, y2: 2 * y + size, x, y, size });
  }
}

/**
 * Bester Platz für ein Gebäude: nahe am Ziel-Radius, weit weg von
 * Gebäuden derselben Gruppe (gleichmässig verteilt), etwas Zufall.
 * @param {Plan} plan
 * @param {{id: number, type: string}} b
 * @param {number} target Ziel-Radius (doppelt)
 * @param {readonly string[]} group Typen, die sich verteilen sollen
 * @param {Rng} rng
 * @returns {{x: number, y: number} | null}
 */
function bestSpot(plan, b, target, group, rng) {
  const size = CONFIG.buildings[b.type].size;
  const peers = plan.placed.filter((p) => group.includes(p.type));
  for (const gap of [1, 0]) {
    let best = null;
    let bestScore = Infinity;
    for (let y = 0; y + size <= GRID_SIZE; y++) {
      for (let x = 0; x + size <= GRID_SIZE; x++) {
        if (!plan.free(x, y, size, gap)) continue;
        const x2 = 2 * x + size;
        const y2 = 2 * y + size;
        let score = 4 * Math.abs(radius2(x2, y2) - target);
        let near = 99;
        for (const p of peers) near = Math.min(near, isqrt((p.x2 - x2) ** 2 + (p.y2 - y2) ** 2));
        score -= Math.min(near, 16);
        score += rng.int(0, 3);
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Freie Felder, die waagrecht/senkrecht an eine Zellmenge grenzen.
 * @param {Plan} plan
 * @param {Set<number>} region Zellindizes
 * @returns {number[]}
 */
function boundary(plan, region) {
  /** @type {Set<number>} */
  const out = new Set();
  for (const i of region) {
    const x = i % GRID_SIZE;
    const y = (i - x) / GRID_SIZE;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (plan.at(nx, ny) !== 0) continue;
      const j = ny * GRID_SIZE + nx;
      if (!region.has(j)) out.add(j);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Zellen eines Gebäudes, um `grow` Felder vergrössert (im Raster).
 * @param {{x: number, y: number, size: number}} p
 * @param {number} grow
 * @param {Set<number>} into
 */
function addArea(p, grow, into) {
  for (let y = p.y - grow; y < p.y + p.size + grow; y++) {
    for (let x = p.x - grow; x < p.x + p.size + grow; x++) {
      if (x >= 0 && y >= 0 && x < GRID_SIZE && y < GRID_SIZE) into.add(y * GRID_SIZE + x);
    }
  }
}

/**
 * Winkel-Sortierschlüssel (ganzzahlig, 0..400) um das Zentrum, für
 * zusammenhängende Mauerstücke.
 * @param {number} i Zellindex
 */
function angleKey(i) {
  const x = i % GRID_SIZE;
  const y = (i - x) / GRID_SIZE;
  const dx = 2 * x + 1 - CENTER2;
  const dy = 2 * y + 1 - CENTER2;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const t = ax + ay === 0 ? 0 : Math.floor((100 * ay) / (ax + ay)); // 0..100 im Quadranten
  if (dx >= 0 && dy < 0) return 100 - t; // Nord → Ost
  if (dx >= 0) return 100 + t; // Ost → Süd
  if (dy >= 0) return 300 - t; // Süd → West
  return 300 + t; // West → Nord
}

/**
 * Mauer-Zellen je Variante, nach Vorrang sortiert.
 * @param {Plan} plan
 * @param {LayoutVariant} variant
 */
function wallCells(plan, variant) {
  const defenses = plan.placed.filter((p) => CONFIG.buildings[p.type].category === 'defense');
  const hall = plan.placed.find((p) => p.type === 'rathaus');
  if (variant === 'kern') {
    /** @type {Set<number>} */
    const core = new Set();
    for (const p of [...defenses, ...(hall ? [hall] : [])]) addArea(p, 0, core);
    // Kern zu einer Fläche schliessen: alles innerhalb des grössten Verteidigungs-Radius
    let reach = 0;
    for (const p of defenses) reach = Math.max(reach, radius2(p.x2, p.y2) + p.size);
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const x = i % GRID_SIZE;
      const y = (i - x) / GRID_SIZE;
      if (radius2(2 * x + 1, 2 * y + 1) <= reach) core.add(i);
    }
    return boundary(plan, core).sort((a, b) => angleKey(a) - angleKey(b) || a - b);
  }
  if (variant === 'kammern') {
    /** @type {number[]} */
    const cells = [];
    const sorted = [...defenses].sort((a, b) => radius2(a.x2, a.y2) - radius2(b.x2, b.y2) || a.x - b.x || a.y - b.y);
    for (const p of [...(hall ? [hall] : []), ...sorted]) {
      /** @type {Set<number>} */
      const area = new Set();
      addArea(p, 0, area);
      for (const c of boundary(plan, area)) if (!cells.includes(c)) cells.push(c);
    }
    return cells;
  }
  // verteilt: Stücke auf der Aussenseite jeder Verteidigung
  /** @type {number[]} */
  const cells = [];
  for (const p of defenses) {
    /** @type {Set<number>} */
    const area = new Set();
    addArea(p, 0, area);
    const outward = boundary(plan, area).filter((c) => {
      const x = c % GRID_SIZE;
      const y = (c - x) / GRID_SIZE;
      return radius2(2 * x + 1, 2 * y + 1) > radius2(p.x2, p.y2);
    });
    for (const c of outward) if (!cells.includes(c)) cells.push(c);
  }
  return cells;
}

/**
 * Fallen-Felder: frei, zwischen Kern und Aussenring, gestreut.
 * @param {Plan} plan
 * @param {string} type
 * @param {Rng} rng
 * @returns {number | null}
 */
function trapCell(plan, type, rng) {
  const def = CONFIG.buildings[type];
  // Luftminen nahe Lager/Luftabwehr, Bodenfallen in den Lücken des Rings
  const anchors = plan.placed.filter((p) => (def.hitsAir
    ? p.type === 'luftabwehr' || p.type === 'goldlager' || p.type === 'energiespeicher'
    : CONFIG.buildings[p.type].category === 'defense'));
  const traps = plan.placed.filter((p) => CONFIG.buildings[p.type].category === 'trap');
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
    if (plan.cells[i] !== 0) continue;
    const x = i % GRID_SIZE;
    const y = (i - x) / GRID_SIZE;
    const x2 = 2 * x + 1;
    const y2 = 2 * y + 1;
    const r = radius2(x2, y2);
    if (r < 6 || r > 30) continue;
    let anchor = 99;
    for (const p of anchors) anchor = Math.min(anchor, isqrt((p.x2 - x2) ** 2 + (p.y2 - y2) ** 2));
    let spread = 99;
    for (const p of traps) spread = Math.min(spread, isqrt((p.x2 - x2) ** 2 + (p.y2 - y2) ** 2));
    const score = Math.abs(anchor - 6) - Math.min(spread, 10) + rng.int(0, 2);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/**
 * Plant ein Layout für alle Gebäude des Dorfs (auch die aus dem Inventar).
 * @param {Village} village
 * @param {LayoutVariant} variant
 * @param {Rng} rng
 * @returns {Array<{id: number, x: number, y: number}>} für die Aktion 'arrange';
 *   Gebäude ohne Platz fehlen (dann bleibt nur autoPlace)
 */
export function planLayout(village, variant, rng) {
  if (!LAYOUT_VARIANTS.includes(variant)) throw new Error(`Unbekannte Layout-Variante «${variant}».`);
  const radius = RADIUS[variant];
  const plan = new Plan();
  const byOrder = [...village.buildings].sort((a, b) => {
    const ia = ORDER.indexOf(a.type);
    const ib = ORDER.indexOf(b.type);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.id - b.id;
  });
  for (const b of byOrder) {
    const cat = CONFIG.buildings[b.type].category;
    if (cat === 'wall' || cat === 'trap') continue;
    let target = radius.outer;
    let group = /** @type {readonly string[]} */ (['goldlager', 'energiespeicher', 'labor', 'kaserne', 'armeelager',
      'goldmine', 'energiegenerator']);
    if (b.type === 'rathaus') {
      const size = CONFIG.buildings.rathaus.size;
      const x = (GRID_SIZE - size) >> 1;
      plan.put(b, x, x);
      continue;
    }
    if (INNER.includes(b.type)) {
      target = radius.inner;
      group = INNER;
    } else if (cat === 'defense') {
      target = radius.ring;
      group = RING;
    }
    const spot = bestSpot(plan, b, target, group, rng);
    if (spot) plan.put(b, spot.x, spot.y);
  }

  const walls = village.buildings.filter((b) => b.type === 'mauer').sort((a, b) => a.id - b.id);
  const cells = wallCells(plan, variant);
  // Bei zu wenig Mauern ein zusammenhängendes Stück ab zufälligem Start
  const start = cells.length > walls.length ? rng.int(0, cells.length - 1) : 0;
  let k = 0;
  for (const w of walls) {
    while (k < cells.length) {
      const c = cells[(start + k) % cells.length];
      k += 1;
      if (plan.cells[c] === 0) {
        plan.put(w, c % GRID_SIZE, Math.floor(c / GRID_SIZE));
        break;
      }
    }
  }
  const leftover = walls.filter((w) => !plan.positions.some((p) => p.id === w.id));
  const traps = village.buildings.filter((b) => CONFIG.buildings[b.type].category === 'trap')
    .sort((a, b) => a.id - b.id);
  for (const b of [...traps, ...leftover]) {
    const c = trapCell(plan, b.type, rng);
    if (c !== null) plan.put(b, c % GRID_SIZE, Math.floor(c / GRID_SIZE));
  }
  return plan.positions;
}
