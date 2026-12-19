/**
 * Revanche im Netz (Prompt 24): Nach dem Match-Ende öffnet der Host einen
 * neuen Raum mit denselben Einstellungen (room.js createRematch) und trägt
 * dessen Code als meta.rematch im alten Raum ein. Wer «Revanche» gedrückt
 * hat, wartet auf diesen Eintrag und tritt automatisch bei; der Host startet
 * dann wie gewohnt in der Lobby. Verlässt der Host stattdessen, wird der
 * nächste Spieler Host und öffnet die Revanche selbst.
 */
import { createRematch, leaveRoom } from '../net/room.js';

/**
 * @typedef {object} RematchLobby
 * @property {any} db
 * @property {string} code
 * @property {string} name
 * @property {{code: string, meta: any, players: Record<string, any>} | null} room
 * @property {string} state
 * @property {string} busyText
 * @property {string} waitRematch alter Raum, auf dessen Revanche gewartet wird
 * @property {Array<() => void>} stops
 * @property {{leave: () => Promise<void>}} fakes
 * @property {{show: (msg: string, bad?: boolean) => void}} toasts
 * @property {(text: string, fn: () => Promise<any>) => Promise<any>} busy
 * @property {(code: string) => Promise<void>} join
 * @property {() => void} close
 */

/**
 * «Revanche» gedrückt (die Match-Sitzung ist schon beendet).
 * @param {RematchLobby} lobby
 */
export async function startRematch(lobby) {
  const old = lobby.code;
  lobby.waitRematch = old;
  const meta = lobby.room?.meta;
  if (meta?.rematch) { await followRematch(lobby, meta.rematch); return; }
  if (meta?.hostId === lobby.db.uid) {
    const r = await lobby.busy('Revanche wird vorbereitet …', () => createRematch(lobby.db, old, lobby.name));
    if (r?.ok) await followRematch(lobby, r.code);
    else stopWaiting(lobby);
    return;
  }
  lobby.state = 'busy';
  lobby.busyText = 'Warte auf den Host …';
}

/**
 * Änderung im alten Raum, während auf die Revanche gewartet wird.
 * @param {RematchLobby} lobby @param {{code: string, meta: any}} room
 * @returns {boolean} true = erledigt (onRoom soll nichts weiter tun)
 */
export function rematchUpdate(lobby, room) {
  if (!lobby.waitRematch || room.code !== lobby.waitRematch) return false;
  lobby.room = /** @type {any} */ (room);
  if (!room.meta) {
    stopWaiting(lobby);
    lobby.toasts.show('Der Raum wurde geschlossen.');
  } else if (room.meta.rematch) {
    followRematch(lobby, room.meta.rematch);
  } else if (room.meta.hostId === lobby.db.uid && lobby.state === 'busy' && lobby.busyText === 'Warte auf den Host …') {
    startRematch(lobby); // der Host ist gegangen: jetzt öffnen wir
  }
  return true;
}

/**
 * Alten Raum verlassen, neuen öffnen (Host) bzw. beitreten.
 * @param {RematchLobby} lobby @param {string} code
 */
async function followRematch(lobby, code) {
  const old = lobby.waitRematch;
  if (!old) return;
  lobby.waitRematch = '';
  for (const stop of lobby.stops) stop();
  lobby.stops = [];
  await lobby.fakes.leave().catch(() => {});
  await leaveRoom(lobby.db, old).catch((err) => console.warn('Revanche: alten Raum verlassen', err));
  lobby.room = null;
  lobby.state = 'menu';
  await lobby.join(code); // der Ersteller ist schon drin: joinRoom lässt ihn sitzen
}

/** @param {RematchLobby} lobby */
function stopWaiting(lobby) {
  lobby.waitRematch = '';
  lobby.close();
}
