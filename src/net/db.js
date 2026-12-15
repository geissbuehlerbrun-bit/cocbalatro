/**
 * Gemeinsame Schnittstelle der Datenbank (Prompt 19). Zwei Umsetzungen:
 *   - firebase.js: echte Firebase Realtime Database (anonyme Anmeldung)
 *   - memory-db.js: im Speicher nachgebaut (Offline-Testmodus, Node-Tests,
 *     Fake-Spieler ohne Firebase-Konfiguration)
 * Pfade sind Texte wie «rooms/ABCD/players». Der Rest des Spiels kennt nur
 * diese Schnittstelle, nie Firebase selbst.
 */

/**
 * @typedef {object} DisconnectOps  läuft auf dem Server, wenn die Verbindung abreisst
 * @property {(value: any) => Promise<void>} set
 * @property {(values: Record<string, any>) => Promise<void>} update
 * @property {() => Promise<void>} remove
 * @property {() => Promise<void>} cancel
 */

/**
 * @typedef {object} NetDb
 * @property {string} uid                  anonyme Spieler-ID
 * @property {boolean} offline             true = Speicher-Nachbau statt Firebase
 * @property {(path: string) => any} ref   rohe Referenz (Firebase) bzw. der Pfad
 * @property {(path: string, value: any) => Promise<void>} set
 * @property {(path: string, values: Record<string, any>) => Promise<void>} update  Pfade relativ zu path
 * @property {(path: string) => Promise<void>} remove
 * @property {(path: string) => Promise<any>} get
 * @property {(path: string, cb: (value: any) => void) => () => void} onValue        gibt «abmelden» zurück
 * @property {(path: string, cb: (key: string, value: any) => void) => () => void} onChildAdded
 * @property {(path: string, value: any) => Promise<string>} push  gibt den neuen Schlüssel zurück
 * @property {(path: string) => string} newKey  neuer push-Schlüssel (sofort, ohne zu schreiben)
 * @property {(path: string) => DisconnectOps} onDisconnect
 * @property {() => any} serverTimestamp   Platzhalter, den der Server durch seine Zeit ersetzt
 * @property {(path: string, fn: (current: any) => any) => Promise<{committed: boolean, value: any}>} transaction
 *   fn gibt den neuen Wert zurück oder undefined (= abbrechen)
 * @property {() => number} serverNow      Server-Zeit in ms (lokale Uhr + .info/serverTimeOffset)
 * @property {(cb: (connected: boolean) => void) => () => void} onConnected
 * @property {() => void} goOffline        Verbindung trennen (Tests, Fake-Spieler)
 * @property {() => void} goOnline
 */

/**
 * Pfad zusammensetzen, ohne doppelte Schrägstriche.
 * @param {...(string | number)} parts
 */
export function joinPath(...parts) {
  return parts.map((p) => String(p).replace(/^\/+|\/+$/g, '')).filter((p) => p.length > 0).join('/');
}

/** Pfade im Datenmodell (SPEC 12, Prompt 19). */
export const PATHS = Object.freeze({
  room: (/** @type {string} */ code) => joinPath('rooms', code),
  meta: (/** @type {string} */ code) => joinPath('rooms', code, 'meta'),
  players: (/** @type {string} */ code) => joinPath('rooms', code, 'players'),
  player: (/** @type {string} */ code, /** @type {string} */ uid) => joinPath('rooms', code, 'players', uid),
  match: (/** @type {string} */ code) => joinPath('rooms', code, 'match'),
  /** öffentlicher Teil des Match-Zustands (alle Mitglieder) */
  matchPublic: (/** @type {string} */ code) => joinPath('rooms', code, 'match', 'public'),
  /** Dorf, Armee, Ressourcen einer Seite (geheim bis PvP) */
  side: (/** @type {string} */ code, /** @type {number} */ side) => joinPath('rooms', code, 'match', 'sides', side),
  actions: (/** @type {string} */ code) => joinPath('rooms', code, 'actions'),
  actionsResult: (/** @type {string} */ code) => joinPath('rooms', code, 'actionsResult'),
  ready: (/** @type {string} */ code, /** @type {string} */ uid) => joinPath('rooms', code, 'ready', uid),
  snapshot: (/** @type {string} */ code, /** @type {number} */ ante, /** @type {number} */ side) => joinPath('rooms', code, 'snapshots', ante, side),
  battle: (/** @type {string} */ code, /** @type {string} */ battleKey) => joinPath('rooms', code, 'battles', battleKey),
  inputs: (/** @type {string} */ code, /** @type {string} */ battleKey) => joinPath('rooms', code, 'battles', battleKey, 'inputs'),
  result: (/** @type {string} */ code, /** @type {string} */ battleKey) => joinPath('rooms', code, 'battles', battleKey, 'result'),
  verdict: (/** @type {string} */ code, /** @type {string} */ battleKey) => joinPath('rooms', code, 'battles', battleKey, 'verdict'),
  pings: (/** @type {string} */ code) => joinPath('rooms', code, 'pings'),
});
