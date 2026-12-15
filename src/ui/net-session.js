/**
 * Browser-Seite des Netz-Matches (Prompt 20): aus der Lobby heraus Client,
 * (falls dieses Gerät Host ist) Host und (bei ?fake=1) Fake-Bots anlegen
 * und mit den Szenen verbinden. Lädt der Host die Seite neu und tritt dem
 * Raum wieder bei, liest der Host den Stand aus Firebase (resume).
 */
import { NetMatchClient } from '../net/net-client.js';
import { NetMatchHost } from '../net/net-match.js';
import { NetMatchController } from './net-controller.js';
import { NetBot } from './net-bot.js';
import { sceneView } from './match-session.js';

/**
 * @param {import('./scenes.js').SceneManager} scenes
 * @param {{db: import('../net/db.js').NetDb, room: {code: string, meta: any, players: Record<string, any>},
 *   host?: NetMatchHost | null, botDbs?: import('../net/db.js').NetDb[], onLeave: () => void}} o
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
  const bots = (o.botDbs ?? []).filter((b) => room.players[b.uid]?.side !== undefined)
    .map((b) => new NetBot(new NetMatchClient(b, room.code, room.players[b.uid]).listen()));
  const opponent = Object.values(room.players).find((p) => p.side === 1 - seat.side);
  const leave = () => {
    controller.stop();
    for (const b of bots) b.client.stop();
    scenes.ticker = null;
    scenes.overlay?.clear();
    o.onLeave();
  };
  const view = sceneView(scenes, {
    myLives: () => client.match?.sides[seat.side].lives ?? -1,
    toMenu: leave,
    end: (summary) => scenes.go('match-end', { summary, again: leave, menu: leave, againLabel: 'Lobby' }),
  });
  const controller = new NetMatchController({ view, client, host, extras: bots, opponentName: opponent?.name ?? 'Gegner' });
  client.onReject = (reason) => /** @type {any} */ (scenes.current)?.toasts?.show?.(reason);
  scenes.ticker = controller;
  scenes.go('match-card', { card: { title: 'Verbinde …', hold: true }, onDone: () => {} });
  return controller;
}
