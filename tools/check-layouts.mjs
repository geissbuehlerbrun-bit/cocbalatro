/**
 * Prüft alle Kobold-Layouts (data/kobold-layouts.js) für Ante 1–8 und
 * simuliert für Ante 1 einen einfachen Bot-Angriff mit der Startarmee.
 * Aufruf: node tools/check-layouts.mjs   (Exit-Code 1 bei Fehlern)
 *
 * Struktur: alles im Raster, keine Überlappung, Rand frei, Zusammensetzung
 * wie CONFIG.kobold, Neuheiten pro Ante vorhanden.
 * Lager: Mauern nur als kurze Abschnitte, Lager nicht eingemauert,
 *        Verteidigungen erreichen das Rathaus.
 * Festung: geschlossener Ring (Flood-Fill vom Rand erreicht weder Rathaus
 *        noch Lager), auf jeder Seite ein zerstörbarer Durchgang im Ring.
 * Balance: Prozent muss im Zielbereich der SPEC liegen.
 */
import { CONFIG } from '../src/config.js';
import { KOBOLD_LAYOUTS } from '../data/kobold-layouts.js';
import { buildKoboldVillage, extrasForAnte } from '../src/core/kobold.js';
import { botAttack } from '../src/core/kobold-bot.js';

const N = CONFIG.battle.villageSize;
const MAX_ANTE = 8;
const MAX_WALL_SEGMENT = 4;
/** @type {string[]} */
const errors = [];

/** @param {{type: string}} b */
const sizeOf = (b) => CONFIG.buildings[b.type].size;
/** @param {{type: string}} b */
const isWall = (b) => CONFIG.buildings[b.type].category === 'wall';
/** @param {{type: string}} b */
const isTrap = (b) => CONFIG.buildings[b.type].category === 'trap';
/** @param {{type: string}} b */
const isStore = (b) => Boolean(CONFIG.buildings[b.type].lootResource);
/** @param {{type: string}} b */
const isHall = (b) => Boolean(CONFIG.buildings[b.type].townHall);

/**
 * Belegungs-Raster (Gebäude-Index + 1, 0 = frei). Fallen belegen nichts.
 * @param {Array<{type: string, x: number, y: number}>} list
 * @param {string} where
 */
function occupancyOf(list, where) {
  const grid = new Int32Array(N * N);
  const traps = new Set();
  const border = CONFIG.kobold.minBorder;
  list.forEach((b, i) => {
    const s = sizeOf(b);
    if (b.x < border || b.y < border || b.x + s > N - border || b.y + s > N - border) {
      errors.push(`${where}: ${b.type} bei ${b.x},${b.y} liegt im freien Rand (${border} Felder)`);
    }
    for (let y = b.y; y < b.y + s; y++) {
      for (let x = b.x; x < b.x + s; x++) {
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const key = y * N + x;
        if (grid[key] || traps.has(key)) errors.push(`${where}: ${b.type} bei ${b.x},${b.y} überlappt`);
        if (isTrap(b)) traps.add(key);
        else grid[key] = i + 1;
      }
    }
  });
  return grid;
}

/**
 * 4er-Flood-Fill vom Rand über freie Felder (8 Richtungen ohne Ecken
 * schneiden ergibt dieselbe Erreichbarkeit).
 * @param {Int32Array} grid
 * @returns {Uint8Array} 1 = von aussen erreichbar
 */
function floodFromEdge(grid) {
  const seen = new Uint8Array(N * N);
  const queue = [];
  for (let i = 0; i < N; i++) {
    for (const [x, y] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) {
      const k = y * N + x;
      if (!grid[k] && !seen[k]) { seen[k] = 1; queue.push(k); }
    }
  }
  while (queue.length) {
    const k = /** @type {number} */ (queue.pop());
    const x = k % N;
    const y = (k - x) / N;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const nk = ny * N + nx;
      if (!grid[nk] && !seen[nk]) { seen[nk] = 1; queue.push(nk); }
    }
  }
  return seen;
}

/**
 * Berührt ein Gebäude ein von aussen erreichbares Feld?
 * @param {{type: string, x: number, y: number}} b
 * @param {Uint8Array} outside
 */
function touchesOutside(b, outside) {
  const s = sizeOf(b);
  for (let y = b.y - 1; y <= b.y + s; y++) {
    for (let x = b.x - 1; x <= b.x + s; x++) {
      const inside = x >= b.x && x < b.x + s && y >= b.y && y < b.y + s;
      const diagonal = (x === b.x - 1 || x === b.x + s) && (y === b.y - 1 || y === b.y + s);
      if (inside || diagonal || x < 0 || y < 0 || x >= N || y >= N) continue;
      if (outside[y * N + x]) return true;
    }
  }
  return false;
}

/**
 * Grösste zusammenhängende Mauergruppe (8er-Nachbarschaft).
 * @param {Array<{type: string, x: number, y: number}>} list
 */
function largestWallSegment(list) {
  const walls = new Set(list.filter(isWall).map((b) => b.y * N + b.x));
  const seen = new Set();
  let largest = 0;
  for (const start of walls) {
    if (seen.has(start)) continue;
    let size = 0;
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const k = /** @type {number} */ (stack.pop());
      size += 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nk = k + dy * N + dx;
          if (walls.has(nk) && !seen.has(nk) && Math.abs((nk % N) - (k % N)) <= 1) {
            seen.add(nk);
            stack.push(nk);
          }
        }
      }
    }
    largest = Math.max(largest, size);
  }
  return largest;
}

/**
 * Prüft die Zusammensetzung gegen CONFIG (Grundbestand + Neuheiten).
 * @param {'lager'|'festung'} art
 * @param {Array<{type: string}>} list
 * @param {number} ante
 * @param {string} where
 */
function checkComposition(art, list, ante, where) {
  const cfg = art === 'lager' ? CONFIG.kobold.camp : CONFIG.kobold.fortress;
  /** @type {Record<string, number>} */
  const want = { ...cfg.buildings };
  const extras = extrasForAnte(art, ante);
  for (const e of extras) want[e.type] = (want[e.type] ?? 0) + 1;
  /** @type {Record<string, number>} */
  const have = {};
  for (const b of list) have[b.type] = (have[b.type] ?? 0) + 1;
  for (const type of new Set([...Object.keys(want), ...Object.keys(have)])) {
    if ((want[type] ?? 0) !== (have[type] ?? 0)) {
      errors.push(`${where}: ${type} ${have[type] ?? 0}× statt ${want[type] ?? 0}×`);
    }
  }
}

/**
 * Struktur-Prüfung eines Layouts in einer Ante.
 * @param {'lager'|'festung'} art
 * @param {string} id
 * @param {number} ante
 */
function checkStructure(art, id, ante) {
  const where = `${id} Ante ${ante}`;
  const village = buildKoboldVillage(art, id, ante);
  const list = village.buildings;
  checkComposition(art, list, ante, where);
  const grid = occupancyOf(list, where);
  const outside = floodFromEdge(grid);
  const hall = list.find(isHall);
  if (!hall) { errors.push(`${where}: kein Rathaus`); return; }
  const hallCx = 2 * hall.x + sizeOf(hall);
  const hallCy = 2 * hall.y + sizeOf(hall);

  if (art === 'lager') {
    const seg = largestWallSegment(list);
    if (seg > MAX_WALL_SEGMENT) errors.push(`${where}: Mauerabschnitt mit ${seg} Mauern (max. ${MAX_WALL_SEGMENT})`);
    for (const b of list.filter(isStore)) {
      if (!touchesOutside(b, outside)) errors.push(`${where}: ${b.type} bei ${b.x},${b.y} ist eingemauert`);
    }
    for (const b of list.filter((d) => CONFIG.buildings[d.type].category === 'defense')) {
      const range = CONFIG.buildings[b.type].range;
      const cx = 2 * b.x + sizeOf(b);
      const cy = 2 * b.y + sizeOf(b);
      // Abstand Mitte Verteidigung → Rand des Rathauses (doppelte Koordinaten)
      const dx = Math.max(0, Math.abs(cx - hallCx) - sizeOf(hall));
      const dy = Math.max(0, Math.abs(cy - hallCy) - sizeOf(hall));
      if (dx * dx + dy * dy > 4 * range * range) {
        errors.push(`${where}: ${b.type} bei ${b.x},${b.y} erreicht das Rathaus nicht`);
      }
    }
    return;
  }

  /** @type {Set<string>} */
  const passages = new Set();
  for (const b of list.filter((d) => isHall(d) || isStore(d))) {
    if (touchesOutside(b, outside)) errors.push(`${where}: Ring offen – ${b.type} bei ${b.x},${b.y} ist von aussen erreichbar`);
  }
  // Durchgang pro Seite: Gebäude (keine Mauer), nach dessen Zerstörung
  // Rathaus oder Lager von aussen erreichbar sind.
  const inner = list.filter((d) => isHall(d) || isStore(d));
  list.forEach((b, i) => {
    if (isWall(b) || isTrap(b) || isHall(b) || isStore(b)) return;
    const without = grid.map((v) => (v === i + 1 ? 0 : v));
    const open = floodFromEdge(without);
    if (!inner.some((d) => touchesOutside(d, open))) return;
    passages.add(sideOf(2 * b.x + sizeOf(b) - hallCx, 2 * b.y + sizeOf(b) - hallCy));
  });
  for (const side of ['N', 'O', 'S', 'W']) {
    if (!passages.has(side)) errors.push(`${where}: kein zerstörbarer Durchgang im Ring auf Seite ${side}`);
  }
}

/** Himmelsrichtung eines Vektors (N oben). @param {number} dx @param {number} dy */
function sideOf(dx, dy) {
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'O' : 'W';
  return dy > 0 ? 'S' : 'N';
}

const rows = [];
for (const art of /** @type {const} */ (['lager', 'festung'])) {
  const [lo, hi] = art === 'lager' ? CONFIG.kobold.camp.targetPercent : CONFIG.kobold.fortress.targetPercent;
  for (const layout of KOBOLD_LAYOUTS[art]) {
    for (let ante = 1; ante <= MAX_ANTE; ante++) checkStructure(art, layout.id, ante);
    const r = botAttack(art, buildKoboldVillage(art, layout.id, 1), 1);
    const ok = r.percent >= lo && r.percent <= hi;
    if (!ok) errors.push(`${layout.id}: Bot-Angriff ${r.percent} % ausserhalb ${lo}–${hi} %`);
    rows.push({ art, layout, r, ok, lo, hi });
  }
}

console.log('\nKobold-Layouts – Bot-Angriff Ante 1 mit Startarmee\n');
console.log('Layout       Name                 Seite  Prozent  Sterne  Beute (G/E)   Ziel');
for (const { layout, r, ok, lo, hi } of rows) {
  console.log(`${layout.id.padEnd(12)} ${layout.name.padEnd(20)} ${r.side.padEnd(6)} ${String(r.percent).padStart(5)} %`
    + `  ${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}    ${`${r.loot.gold}/${r.loot.energy}`.padEnd(12)}`
    + `  ${lo}–${hi} % ${ok ? '✓' : '✗'}`);
}
if (errors.length) {
  console.log(`\n${errors.length} Fehler:`);
  for (const e of errors) console.log(`  ✗ ${e}`);
  process.exitCode = 1;
} else {
  console.log(`\nAlle ${rows.length} Layouts gültig (Ante 1–${MAX_ANTE}) und im Zielbereich ✓`);
}
