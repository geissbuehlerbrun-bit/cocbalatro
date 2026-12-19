/**
 * Künstlicher Lag fürs Testen (Prompt 21, Entwicklermenü): verzögert alle
 * Netz-Nachrichten dieses Geräts um 0 / 150 / 400 ms – jeden Schreibvorgang
 * auf dem Weg hinaus und jede Meldung eines Listeners auf dem Weg herein.
 * Die Reihenfolge bleibt erhalten (gleiche Verzögerung, setTimeout ist
 * FIFO). Bei 0 ms wird nichts verzögert. Die Einstellung gilt für die
 * eigene Verbindung (nicht für Fake-Bots) und bleibt im Browser gespeichert.
 */
import { CONFIG } from '../config.js';

const KEY = 'koboldraid.lag';

/** Aktuelle Verzögerung in ms (gemeinsames Objekt). */
export const LAG = { ms: loadLag() };

/** @returns {number} */
function loadLag() {
  try {
    const v = Number(globalThis.localStorage?.getItem(KEY));
    return CONFIG.net.lagOptionsMs.includes(v) ? v : 0;
  } catch {
    return 0;
  }
}

/** Nächste Stufe 0 → 150 → 400 → 0. @returns {number} neue Verzögerung */
export function cycleLag() {
  const opts = CONFIG.net.lagOptionsMs;
  LAG.ms = opts[(opts.indexOf(LAG.ms) + 1) % opts.length];
  try {
    globalThis.localStorage?.setItem(KEY, String(LAG.ms));
  } catch {
    // kein Speicher
  }
  return LAG.ms;
}

/**
 * @param {import('./db.js').NetDb} db
 * @param {() => number} lagMs aktuelle Verzögerung (kann sich ändern)
 * @returns {import('./db.js').NetDb}
 */
export function withLag(db, lagMs) {
  /** @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
  const later = (fn) => {
    const ms = lagMs();
    if (ms <= 0) return fn();
    return new Promise((resolve) => setTimeout(resolve, ms)).then(fn);
  };
  /** @param {(...a: any[]) => void} cb */
  const delayed = (cb) => (/** @type {any[]} */ ...a) => {
    const ms = lagMs();
    if (ms <= 0) cb(...a);
    else setTimeout(() => cb(...a), ms);
  };
  return {
    ...db,
    get uid() { return db.uid; },
    set: (p, v) => later(() => db.set(p, v)),
    update: (p, v) => later(() => db.update(p, v)),
    remove: (p) => later(() => db.remove(p)),
    get: (p) => later(() => db.get(p)),
    push: (p, v) => later(() => db.push(p, v)),
    transaction: (p, fn) => later(() => db.transaction(p, fn)),
    onValue: (p, cb) => db.onValue(p, delayed(cb)),
    onChildAdded: (p, cb) => db.onChildAdded(p, delayed(cb)),
    newKey: (p) => db.newKey(p),
    onDisconnect: (p) => db.onDisconnect(p),
    serverTimestamp: () => db.serverTimestamp(),
    serverNow: () => db.serverNow(),
    onConnected: (cb) => db.onConnected(delayed(cb)),
    goOffline: () => db.goOffline(),
    goOnline: () => db.goOnline(),
    ref: (p) => db.ref(p),
  };
}
