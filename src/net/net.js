/**
 * Einstieg ins Netz (Prompt 19): verbindet einmal pro Seite – mit Firebase,
 * wenn firebase-config.js ausgefüllt ist, sonst mit dem Speicher-Nachbau
 * (Offline-Testmodus). Liefert auch Fake-Spieler für ?fake=N.
 */
import { CONFIG } from '../config.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { connectFirebase } from './firebase.js';
import { sharedHub } from './memory-db.js';
import { LAG, withLag } from './lag.js';
import { connectRoom, inArtifact } from './room-db.js';

/** @type {Promise<import('./db.js').NetDb> | null} */
let main = null;

/** Läuft der Mehrspieler über echtes Firebase? */
export function hasFirebase() {
  return FIREBASE_CONFIG !== null;
}

/** Läuft der Mehrspieler über den Echtzeit-Raum eines Claude-Artefakts? */
export function hasArtifactRoom() {
  return FIREBASE_CONFIG === null && inArtifact();
}

/** @returns {string} */
function localUid() {
  return `lokal-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Eigene Verbindung (einmal pro Seite; bei Fehler beim nächsten Mal neu).
 * @returns {Promise<import('./db.js').NetDb>}
 */
export function connect() {
  main ??= (FIREBASE_CONFIG ? connectFirebase(FIREBASE_CONFIG)
    : hasArtifactRoom() ? connectRoom()
      : Promise.resolve(sharedHub().client(localUid())))
    .then((db) => withLag(db, () => LAG.ms)) // Entwicklermenü: künstlicher Lag
    .catch((err) => { main = null; throw err; });
  return main;
}

/**
 * Zusätzliche Verbindung mit eigener uid (ein Fake-Spieler im selben Browser).
 * Bei Firebase eine eigene App-Instanz mit eigenem anonymem Benutzer.
 * @param {number} index
 * @returns {Promise<import('./db.js').NetDb>}
 */
export function connectFake(index) {
  if (FIREBASE_CONFIG) return connectFirebase(FIREBASE_CONFIG, { appName: `fake-${index}`, separateUser: true });
  return Promise.resolve(sharedHub().client(`fake-${index}-${Math.random().toString(36).slice(2, 7)}`));
}

/**
 * Anzahl Fake-Spieler aus der Adresse (?fake=2), höchstens CONFIG.net.fakeMax.
 * @param {string} [search]
 */
export function fakeCount(search = globalThis.location?.search ?? '') {
  const n = Number(new URLSearchParams(search).get('fake'));
  return Number.isFinite(n) ? Math.max(0, Math.min(CONFIG.net.fakeMax, Math.floor(n))) : 0;
}
