/**
 * Stabile Prüfsummen (FNV-1a, 32 Bit) für Spielzustände und Seeds.
 * Läuft in Node und im Browser, nur Ganzzahl-Operationen.
 */

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * FNV-1a über die UTF-16-Codeeinheiten eines Strings.
 * @param {string} str
 * @param {number} [seed] Startwert (für Verkettung)
 * @returns {number} vorzeichenlose 32-Bit-Zahl
 */
export function fnv1a(str, seed = FNV_OFFSET) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

/**
 * Wandelt einen Wert in einen eindeutigen, reihenfolgestabilen String um:
 * Objektschlüssel werden sortiert, Arrays behalten ihre Reihenfolge.
 * Wirft bei Werten, die nicht deterministisch sein dürfen (Kommazahlen,
 * NaN, Map, Set, Funktionen).
 * @param {unknown} value
 * @param {string} path für Fehlermeldungen
 * @returns {string}
 */
export function stableStringify(value, path = 'state') {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      if (!Number.isInteger(value)) {
        throw new Error(`checksum: ${path} ist keine Ganzzahl (${value})`);
      }
      return String(value);
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'undefined':
      return 'undefined';
    case 'object':
      break;
    default:
      throw new Error(`checksum: ${path} hat unzulässigen Typ ${typeof value}`);
  }
  if (value instanceof Map || value instanceof Set) {
    throw new Error(`checksum: ${path} ist Map/Set – vorher nach ID sortiert in Array umwandeln`);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v, i) => stableStringify(v, `${path}[${i}]`)).join(',')}]`;
  }
  const obj = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k], `${path}.${k}`)}`);
  return `{${parts.join(',')}}`;
}

/**
 * Stabile Prüfsumme über einen Spielzustand.
 * Gleicher Inhalt ergibt dieselbe Zahl, egal in welcher Reihenfolge die
 * Schlüssel angelegt wurden.
 * @param {unknown} state
 * @returns {number} vorzeichenlose 32-Bit-Zahl
 */
export function checksum(state) {
  return fnv1a(stableStringify(state));
}
