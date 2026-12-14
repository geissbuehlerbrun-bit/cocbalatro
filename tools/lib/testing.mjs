/**
 * Mini-Testhelfer für die Node-Testskripte (ohne Abhängigkeiten).
 */

let passed = 0;
/** @type {string[]} */
const failures = [];

/**
 * Führt einen Test aus und gibt ✓ oder ✗ aus.
 * @param {string} name
 * @param {() => void} fn wirft bei Fehler
 */
export function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${/** @type {Error} */ (err).message}`);
  }
}

/**
 * @param {unknown} cond
 * @param {string} msg
 */
export function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/**
 * Vergleicht zwei Werte mit ===.
 * @param {unknown} actual
 * @param {unknown} expected
 * @param {string} what
 */
export function assertEqual(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: erwartet ${String(expected)}, erhalten ${String(actual)}`);
}

/**
 * Erwartet ein Ergebnis { ok: true, … } und gibt es zurück.
 * @template T
 * @param {T} result
 * @param {string} what
 * @returns {T}
 */
export function expectOk(result, what) {
  const r = /** @type {{ok: boolean, reason?: string}} */ (result);
  if (!r.ok) throw new Error(`${what}: unerwarteter Fehler «${r.reason}»`);
  return result;
}

/**
 * Erwartet ein Ergebnis { ok: false, reason } und gibt reason zurück.
 * @param {{ok: boolean, reason?: string}} result
 * @param {string} what
 * @returns {string}
 */
export function expectFail(result, what) {
  if (result.ok) throw new Error(`${what}: hätte abgelehnt werden müssen`);
  return /** @type {string} */ (result.reason);
}

/** Gibt die Zusammenfassung aus und setzt den Exit-Code. */
export function summary() {
  console.log(`\n${passed} bestanden, ${failures.length} fehlgeschlagen`);
  if (failures.length > 0) process.exitCode = 1;
}
