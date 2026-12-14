/**
 * Seed-basierter Zufall (mulberry32), SPEC 12.
 * Liefert nur Ganzzahlen; keine Kommazahlen, kein Math.random.
 */
import { fnv1a } from './hash.js';

const TWO_POW_32 = 0x100000000;

/**
 * Macht aus einem String (z. B. Raum-Code) einen 32-Bit-Seed (FNV-1a).
 * @param {string} str
 * @returns {number}
 */
export function hashString(str) {
  return fnv1a(str);
}

export class Rng {
  /**
   * @param {number} seed beliebige Ganzzahl, wird auf 32 Bit gekürzt
   */
  constructor(seed) {
    if (!Number.isInteger(seed)) throw new Error(`Rng: Seed muss eine Ganzzahl sein (${seed})`);
    /** Ursprünglicher Seed, Grundlage für fork(). */
    this.seed = seed >>> 0;
    /** Interner Zustand. */
    this.state = this.seed;
  }

  /**
   * Nächste Zufallszahl 0 … 2^32 − 1 (mulberry32).
   * @returns {number}
   */
  nextU32() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /**
   * Gleichverteilte Ganzzahl in [min, maxInclusive], ohne Modulo-Verzerrung.
   * @param {number} min
   * @param {number} maxInclusive
   * @returns {number}
   */
  int(min, maxInclusive) {
    if (!Number.isInteger(min) || !Number.isInteger(maxInclusive) || maxInclusive < min) {
      throw new Error(`Rng.int: ungültiger Bereich ${min}..${maxInclusive}`);
    }
    const range = maxInclusive - min + 1;
    if (range > TWO_POW_32) throw new Error('Rng.int: Bereich grösser als 2^32');
    // Grösstes Vielfaches von range unter 2^32; darüber wird neu gezogen.
    const limit = TWO_POW_32 - (TWO_POW_32 % range);
    let v = this.nextU32();
    while (v >= limit) v = this.nextU32();
    return min + (v % range);
  }

  /**
   * Zufälliges Element eines Arrays.
   * @template T
   * @param {readonly T[]} array
   * @returns {T}
   */
  pick(array) {
    if (array.length === 0) throw new Error('Rng.pick: leeres Array');
    return array[this.int(0, array.length - 1)];
  }

  /**
   * Mischt ein Array an Ort und Stelle (Fisher-Yates) und gibt es zurück.
   * @template T
   * @param {T[]} array
   * @returns {T[]}
   */
  shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = array[i];
      array[i] = array[j];
      array[j] = tmp;
    }
    return array;
  }

  /**
   * Neuer, unabhängiger Generator aus dem ursprünglichen Seed und einem Salt.
   * Unabhängig davon, wie viele Zahlen dieser Generator schon gezogen hat.
   * @param {string | number} salt
   * @returns {Rng}
   */
  fork(salt) {
    return new Rng(fnv1a(`${this.seed}|${salt}`));
  }
}
