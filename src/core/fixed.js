/**
 * Ganzzahl-Mathematik für die Simulation (SPEC 9).
 *
 * Positionen: 1 Feld = CONFIG.battle.positionScale (1000) = «FP».
 * HP und Schaden: intern × CONFIG.battle.hpScale (100) = «hp100».
 *
 * Entscheidung Zahlenbereich: Wir nutzen normale JS-Numbers, KEINE
 * Bit-Operatoren (|0) auf Distanzen. Das Schlachtfeld ist 30 × 30 Felder,
 * also Koordinaten bis 30 000 FP. dist2 erreicht höchstens
 * 2 × 30 000² = 1.8e9 – knapp unter 2^31 (2.15e9), aber Zwischenwerte wie
 * das quadrierte Skalarprodukt in inCone() (bis ca. 1.4e15) liegen weit
 * darüber. JS-Numbers sind bis 2^53 (9e15) exakte Ganzzahlen; alle Produkte
 * hier bleiben darunter. Bit-Operatoren würden auf 32 Bit kürzen – verboten.
 * Ganzzahl-Division immer über idiv() (Math.trunc), damit jedes Gerät gleich
 * rundet.
 */
import { CONFIG } from '../config.js';

export const FP = CONFIG.battle.positionScale;
export const HP_SCALE = CONFIG.battle.hpScale;
const TICKS_PER_SECOND = CONFIG.battle.ticksPerSecond;

/**
 * Felder → FP (nur beim Laden von CONFIG-Werten wie 0.6 oder 3.5 verwenden).
 * @param {number} fields
 * @returns {number}
 */
export function toFP(fields) {
  return Math.round(fields * FP);
}

/**
 * FP → Felder (nur zur Anzeige, nie zurück in den Zustand schreiben).
 * @param {number} value
 * @returns {number}
 */
export function fromFP(value) {
  return value / FP;
}

/**
 * Ganzzahl-Division mit Abrunden Richtung 0.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function idiv(a, b) {
  return Math.trunc(a / b);
}

/**
 * Ganzzahl-Division mit kaufmännischem Runden (für a, b ≥ 0).
 * Beispiel: roundDiv(375, 100) = 4.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function roundDiv(a, b) {
  return Math.floor((2 * a + b) / (2 * b));
}

/**
 * Quadrierter Abstand zweier Punkte (FP²).
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/**
 * Ganzzahlige Quadratwurzel: grösstes r mit r² ≤ n (Newton-Verfahren).
 * @param {number} n Ganzzahl ≥ 0, < 2^53
 * @returns {number}
 */
export function isqrt(n) {
  if (n < 0 || !Number.isInteger(n)) throw new Error(`isqrt: ungültig ${n}`);
  if (n < 2) return n;
  // Startwert sicher ≥ Wurzel: Zweierpotenz über n.
  let x = 1;
  while (x * x <= n) x *= 2;
  let y = idiv(x + idiv(n, x), 2);
  while (y < x) {
    x = y;
    y = idiv(x + idiv(n, x), 2);
  }
  return x;
}

/**
 * Schritt pro Tick in FP aus einem Tempo in Feldern/s.
 * @param {number} speedFieldsPerSecond
 * @returns {number}
 */
export function stepPerTick(speedFieldsPerSecond) {
  return Math.round((speedFieldsPerSecond * FP) / TICKS_PER_SECOND);
}

/**
 * Bewegt einen Punkt um höchstens stepFP Richtung Ziel. Überschiesst nie;
 * ist das Ziel näher als ein Schritt, landet der Punkt exakt darauf.
 * @param {number} x
 * @param {number} y
 * @param {number} tx
 * @param {number} ty
 * @param {number} stepFP Ganzzahl > 0
 * @returns {{x: number, y: number}}
 */
export function moveToward(x, y, tx, ty, stepFP) {
  const dx = tx - x;
  const dy = ty - y;
  const d = isqrt(dx * dx + dy * dy);
  if (d <= stepFP) return { x: tx, y: ty };
  let mx = idiv(dx * stepFP, d);
  let my = idiv(dy * stepFP, d);
  // Sehr kleine Schritte könnten auf 0 abgerundet werden: mindestens 1 FP
  // entlang der Hauptachse, damit die Einheit nie stehen bleibt.
  if (mx === 0 && my === 0) {
    if (Math.abs(dx) >= Math.abs(dy)) mx = Math.sign(dx);
    else my = Math.sign(dy);
  }
  return { x: x + mx, y: y + my };
}

/**
 * 8 Richtungen als Ganzzahl-Vektoren der Länge ≈ 1000.
 * Index 0 = Osten (+x), dann im Uhrzeigersinn (y zeigt nach unten):
 * 0 O, 1 SO, 2 S, 3 SW, 4 W, 5 NW, 6 N, 7 NO.
 */
export const DIRECTIONS = Object.freeze([
  [1000, 0], [707, 707], [0, 1000], [-707, 707],
  [-1000, 0], [-707, -707], [0, -1000], [707, -707],
].map((v) => Object.freeze(v)));

/** tan(22.5°) × 1000, Grenze zwischen gerader und diagonaler Richtung. */
const TAN_22_5 = 414;

/**
 * Richtung (0..7) eines Vektors ohne Math.atan2. (0,0) ergibt 0.
 * @param {number} dx
 * @param {number} dy
 * @returns {number}
 */
export function angleBucket(dx, dy) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ay * 1000 <= ax * TAN_22_5) return dx >= 0 ? 0 : 4;
  if (ax * 1000 <= ay * TAN_22_5) return dy >= 0 ? 2 : 6;
  if (dx > 0) return dy > 0 ? 1 : 7;
  return dy > 0 ? 3 : 5;
}

/** cos(Winkel) × 1000 für halbe Kegelwinkel in 15°-Schritten. */
const COS_1000 = Object.freeze({ 0: 1000, 15: 966, 30: 866, 45: 707, 60: 500, 75: 259, 90: 0 });

/**
 * cos(halber Kegelwinkel) × 1000 für einen Kegel aus CONFIG (z. B. 60°).
 * @param {number} coneDeg voller Öffnungswinkel, Vielfaches von 30
 * @returns {number}
 */
export function coneCos1000(coneDeg) {
  const half = coneDeg / 2;
  if (!(half in COS_1000)) throw new Error(`coneCos1000: Winkel ${coneDeg} nicht in Tabelle`);
  return COS_1000[/** @type {keyof typeof COS_1000} */ (half)];
}

/**
 * Liegt der Punkt (dx, dy) relativ zur Quelle im Kegel um Richtung dir?
 * Prüfung über das Skalarprodukt, quadriert (keine Wurzel, keine Floats):
 * dot ≥ |d| · cos  ⇔  dot > 0 und dot² ≥ |d|² · cos².
 * @param {number} dir Richtung 0..7 (siehe DIRECTIONS)
 * @param {number} dx
 * @param {number} dy
 * @param {number} cosHalf1000 aus coneCos1000()
 * @returns {boolean}
 */
export function inCone(dir, dx, dy, cosHalf1000) {
  if (dx === 0 && dy === 0) return true;
  const [vx, vy] = DIRECTIONS[dir];
  const dot = vx * dx + vy * dy; // = 1000 · |d| · cos θ
  if (dot <= 0) return cosHalf1000 <= 0 && dot === 0;
  return dot * dot >= (dx * dx + dy * dy) * cosHalf1000 * cosHalf1000;
}

/**
 * HP aus CONFIG → interne hp100.
 * @param {number} hp
 * @returns {number}
 */
export function toHp100(hp) {
  return hp * HP_SCALE;
}

/**
 * Schaden pro Treffer in hp100: dps × 100 × Intervall-Ticks / 10.
 * @param {number} dps
 * @param {number} attackIntervalTicks
 * @returns {number}
 */
export function damagePerHit(dps, attackIntervalTicks) {
  return Math.floor((dps * HP_SCALE * attackIntervalTicks) / TICKS_PER_SECOND);
}

/**
 * Stufen-Multiplikator ohne Floats (linear):
 * basis × (100 + prozent × (stufe − 1)) / 100, abgerundet.
 * @param {number} base
 * @param {number} level ab 1
 * @param {number} pctPerLevel z. B. 20
 * @returns {number}
 */
export function levelMul(base, level, pctPerLevel) {
  return Math.floor((base * (100 + pctPerLevel * (level - 1))) / 100);
}
