/**
 * Browser-Seite des Netz-Matches (Prompt 20/21): aus der Lobby heraus Client
 * und (falls dieses Gerät Host ist) Host anlegen und mit den Szenen
 * verbinden. Fake-Bots (?fake=N) spielen selbst (bot-runner.js, in eigenen
 * Workern). Lädt der Host die Seite neu und tritt dem Raum wieder bei,
 * liest der Host den Stand aus Firebase (resume).
 */
import { NetMatchClient } from '../net/net-client.js';
import { NetMatchHost } from '../net/net-match.js';
import { NetMatchController } from './net-controller.js';
import { sceneView } from './match-session.js';

/**
 * Namen der Gegenseite («Bot 2 & Bot 3» im 2vs2).
 * @param {Record<string, any>} players @param {number} side
 */
export function opponentNames(players, side) {
  const names = Object.values(players).filter((p) => p.side === 1 - side).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
    .map((p) => String(p.name ?? 'Gegner'));
  return names.length > 0 ? names.join(' & ') : 'Gegner';
}

/**
 * @param {import('./scenes.js').SceneManager} scenes
 * @param {{db: import('../net/db.js').NetDb, room: {code: string, meta: any, players: Record<string, any>},
 *   host?: NetMatchHost | null, onLeave: () => void}} o
 * @returns {Promise<NetMatchController>}
 */
export async function startNetSession(scenes, o) {
  const { db, room } = o;
  const seat = room.players[db.uid];
  if (!seat || (seat.side !== 0 && seat.side !== 1)) throw new Error('Kein Platz in diesem Raum.');
  let host = o.host ?? null;
  if (!host && room.meta.hostId === db.uid) {
    host = new NetMatchHost(db, room.code);
    await host.resume();
  }
  const client = new NetMatchClient(db, room.code, seat).listen();
  client.players = { ...room.players, ...client.players };
  const leave = () => {
    controller.stop();
    scenes.ticker = null;
    scenes.overlay?.clear();
    o.onLeave();
  };
  const view = sceneView(scenes, {
    myLives: () => client.match?.sides[seat.side].lives ?? -1,
    toMenu: leave,
    end: (summary) => scenes.go('match-end', { summary, again: leave, menu: leave, againLabel: 'Lobby' }),
  });
  const toast = (/** @type {string} */ msg) => /** @type {any} */ (scenes.current)?.toasts?.show?.(msg);
  const controller = new NetMatchController({ view, client, host, opponentName: opponentNames(room.players, seat.side), toast });
  client.onReject = toast;
  scenes.ticker = controller;
  scenes.go('match-card', { card: { title: 'Verbinde …', hold: true }, onDone: () => {} });
  return controller;
}
