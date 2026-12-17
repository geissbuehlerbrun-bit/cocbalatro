/**
 * Browser-Seite des Netz-Matches (Prompt 20–22): aus der Lobby heraus
 * Client und (falls dieses Gerät Host ist) Host anlegen und mit den Szenen
 * verbinden. Fake-Bots (?fake=N) spielen selbst (bot-runner.js, in eigenen
 * Workern). Lädt der Host die Seite neu und tritt dem Raum wieder bei,
 * liest der Host den Stand aus Firebase (resume).
 * Prompt 22: Raum-Code + uid stehen in localStorage, damit das Titelbild
 * nach dem Schliessen der App «Match läuft noch – zurück ins Spiel?» fragen
 * kann. Über jeder Szene liegt das Verbindungs-Banner (net-overlay.js).
 */
import { CONFIG } from '../config.js';
import { NetMatchClient } from '../net/net-client.js';
import { NetMatchHost } from '../net/net-match.js';
import { NetMatchController } from './net-controller.js';
import { NetOverlay } from './net-overlay.js';
import { sceneView } from './match-session.js';
import { defaultStore } from './match-save.js';
import { NETLOG } from '../net/net-log.js';

const KEY = 'koboldRaid.netMatch';

/**
 * Laufendes Netz-Match merken.
 * @param {Storage | null} store @param {{code: string, uid: string}} m
 */
export function saveNetMatch(store, m) {
  try {
    store?.setItem(KEY, JSON.stringify({ code: m.code, uid: m.uid, at: Date.now() }));
  } catch {
    // kein Speicher
  }
}

/**
 * Gemerktes Netz-Match (höchstens roomTtlHours alt).
 * @param {Storage | null} store
 * @returns {{code: string, uid: string, at: number} | null}
 */
export function loadNetMatch(store) {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? 'null');
    if (!v || typeof v.code !== 'string' || Date.now() - v.at > CONFIG.net.roomTtlHours * 3600 * 1000) return null;
    return v;
  } catch {
    return null;
  }
}

/** @param {Storage | null} store */
export function clearNetMatch(store) {
  try {
    store?.removeItem(KEY);
  } catch {
    // egal
  }
}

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
 *   host?: NetMatchHost | null, onLeave: () => void, onRematch?: () => void, rejoin?: boolean,
 *   dev?: {close: () => void, bots: () => Array<{name: string, online: boolean, toggle: () => void}>}}} o
 * @returns {Promise<NetMatchController>}
 */
export async function startNetSession(scenes, o) {
  const { db, room } = o;
  const store = defaultStore();
  const seat = room.players[db.uid];
  if (!seat || (seat.side !== 0 && seat.side !== 1)) throw new Error('Kein Platz in diesem Raum.');
  let host = o.host ?? null;
  if (!host && room.meta.hostId === db.uid) {
    host = new NetMatchHost(db, room.code);
    await host.resume();
  }
  saveNetMatch(store, { code: room.code, uid: db.uid });
  if (o.rejoin) NETLOG.add('verbindung', `Zurück im Match ${room.code}`);
  const client = new NetMatchClient(db, room.code, seat).listen();
  client.players = { ...room.players, ...client.players };
  const detach = () => {
    controller.stop();
    scenes.ticker = null;
    scenes.net = null;
    scenes.overlay?.clear();
  };
  const leave = () => {
    clearNetMatch(store);
    detach();
    o.onLeave();
  };
  const view = sceneView(scenes, {
    myLives: () => client.match?.sides[seat.side].lives ?? -1,
    toMenu: leave,
    replays: { mode: 'net', opponent: opponentNames(room.players, seat.side) },
    end: (summary) => {
      clearNetMatch(store);
      scenes.net = null;
      // Revanche: neuer Raum mit denselben Spielern (lobby-scene.js rematch)
      const again = () => { detach(); (o.onRematch ?? o.onLeave)(); };
      scenes.go('match-end', { summary, again, menu: leave, againLabel: 'Revanche' });
    },
  });
  const toast = (/** @type {string} */ msg) => /** @type {any} */ (scenes.current)?.toasts?.show?.(msg);
  const controller = new NetMatchController({
    view, client, host, opponentName: opponentNames(room.players, seat.side), toast, rejoin: o.rejoin,
  });
  client.onReject = toast;
  scenes.ticker = controller;
  scenes.net = new NetOverlay({
    banner: () => controller.watch.banner(),
    toast,
    dev: {
      drop: () => {
        NETLOG.add('verbindung', `Test: Funkloch ${CONFIG.net.devDropSeconds} s`);
        db.goOffline();
        setTimeout(() => db.goOnline(), CONFIG.net.devDropSeconds * 1000);
      },
      close: () => {
        NETLOG.add('verbindung', 'Test: App geschlossen');
        detach();
        db.goOffline();
        o.dev?.close();
        scenes.go('title');
      },
      bots: () => o.dev?.bots() ?? [],
    },
  });
  scenes.go('match-card', { card: { title: o.rejoin ? 'Zurück ins Spiel …' : 'Verbinde …', hold: true }, onDone: () => {} });
  return controller;
}
