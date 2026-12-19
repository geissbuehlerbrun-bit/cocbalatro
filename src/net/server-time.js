/**
 * Gemeinsame Uhr (Prompt 19, SPEC 12): Phasen-Timer laufen auf allen Handys
 * gleich, weil alle mit der Server-Zeit rechnen (lokale Uhr + Firebase
 * .info/serverTimeOffset, siehe firebase.js). Der Host schreibt
 * match/phaseEndsAt als Server-Zeit; jedes Gerät zeigt daraus die Restzeit.
 */

/**
 * Restliche ganze Sekunden bis zu einem Server-Zeitpunkt.
 * @param {{serverNow: () => number}} db
 * @param {number | null | undefined} endsAt Server-Zeit in ms
 */
export function secondsLeft(db, endsAt) {
  if (typeof endsAt !== 'number') return 0;
  return Math.max(0, Math.ceil((endsAt - db.serverNow()) / 1000));
}

/**
 * Server-Zeitpunkt «in so vielen Sekunden» (für den Host).
 * @param {{serverNow: () => number}} db @param {number} seconds
 */
export function endsAtIn(db, seconds) {
  return db.serverNow() + seconds * 1000;
}
