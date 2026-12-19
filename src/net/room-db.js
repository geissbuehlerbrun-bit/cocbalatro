/**
 * Artefakt-Modus: Mehrspieler ohne Firebase, über die «room»-Fähigkeit von
 * Claude-Artefakten. Artefakt-Seiten dürfen keine fremden Server erreichen,
 * darum spielt ein Gerät den Server:
 *   - Wer zuerst da ist, wird «Zentrale» (presence.hub = true). Bei ihm liegt
 *     die Datenbank als MemoryHub im Speicher; er selbst ist ein normaler
 *     MemoryClient.
 *   - Alle anderen sprechen über room-link.js mit der Zentrale: dieselben
 *     Nachrichten wie zwischen Hauptprogramm und Bot-Worker (worker-db.js).
 *   - Verlässt jemand den Raum, löst die Zentrale seine onDisconnect-Einträge
 *     aus (wie Firebase). Verlässt die Zentrale den Raum, ist das Spiel vorbei.
 * Die Uhr der Zentrale ist die Server-Zeit; Mitspieler gleichen sich per Ping an.
 */
import { MemoryHub } from './memory-db.js';
import { remoteDb, serveDb } from './worker-db.js';
import { createLink } from './room-link.js';

const SETTLE_MS = 2500; // so lange auf die anderen warten, bevor man Zentrale wird
const CLAIM_MS = 1500; // so lange prüfen, ob gleichzeitig jemand anderes Zentrale wurde
const TIME_SYNC_MS = 3000;

/** Läuft die Seite als Claude-Artefakt (hat sie `claude.use`)? */
export function inArtifact() {
  return typeof (/** @type {any} */ (globalThis).claude?.use) === 'function';
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Status für die Anzeige in der Lobby. */
export const ROOM_STATUS = { role: /** @type {'hub' | 'client' | null} */ (null), hubLost: false };

/**
 * Verbindet über den Artefakt-Raum.
 * @returns {Promise<import('./db.js').NetDb>}
 */
export async function connectRoom() {
  const room = await /** @type {any} */ (globalThis).claude.use('room');
  if (!room) throw new Error('Echtzeit-Verbindung nicht verfügbar (Artefakt nicht freigegeben?)');
  const link = createLink(room);
  /** @type {readonly any[]} */
  let current = [];
  /** @type {Set<(peers: readonly any[], left: readonly any[]) => void>} */
  const watchers = new Set();
  room.onPeers((/** @type {any} */ ch) => {
    current = ch.peers;
    for (const w of watchers) w(ch.peers, ch.left);
  });
  await sleep(SETTLE_MS);
  for (let i = 0; i < 20 && !link.me(); i++) await sleep(200);
  const me = link.me();
  if (!me) throw new Error('Keine Verbindung zum Artefakt-Raum');

  /** Zentralen ausser mir, sortiert (kleinstes Kürzel gewinnt). */
  const otherHubs = () => current.filter((p) => !p.sameTab && p.kind === 'viewer' && p.presence?.hub === true)
    .map((p) => p.peer).sort();

  let hubs = otherHubs();
  if (hubs.length === 0) {
    await room.presence({ hub: true });
    await sleep(CLAIM_MS);
    hubs = otherHubs().filter((p) => p < me);
    if (hubs.length === 0) return startHub(room, link, me, watchers);
    await room.presence({ hub: null });
  }
  return startClient(link, me, hubs[0], watchers);
}

/**
 * Port für worker-db.js zu einem Gegenüber. Eingehende Nachrichten reicht
 * der Aufrufer mit deliver() herein (ein Verteiler pro Seite).
 * @param {ReturnType<typeof createLink>} link
 * @param {string} peer
 */
function portTo(link, peer) {
  /** @type {Set<(e: any) => void>} */
  const fns = new Set();
  return {
    postMessage: (/** @type {any} */ m) => link.sendTo(peer, m),
    addEventListener: (/** @type {string} */ _t, /** @type {(e: any) => void} */ f) => { fns.add(f); },
    removeEventListener: (/** @type {string} */ _t, /** @type {(e: any) => void} */ f) => { fns.delete(f); },
    /** @param {any} msg */
    deliver: (msg) => { for (const f of fns) f({ data: msg }); },
  };
}

/**
 * @param {any} room
 * @param {ReturnType<typeof createLink>} link
 * @param {string} me
 * @param {Set<Function>} watchers
 */
function startHub(room, link, me, watchers) {
  ROOM_STATUS.role = 'hub';
  const hub = new MemoryHub();
  /** @type {Map<string, {port: ReturnType<typeof portTo>, stop: () => void}>} */
  const served = new Map();
  link.onRaw((from, msg) => {
    if (msg?.ch === 'time' && typeof msg.id === 'number') link.sendRaw(from, { ch: 'time', id: msg.id, t: Date.now() });
  });
  link.onMessage((from, msg) => {
    if (msg?.ch !== 'db') return;
    let s = served.get(from);
    if (!s) {
      // Erstes Lebenszeichen eines Mitspielers: eigener Datenbank-Client
      const port = portTo(link, from);
      s = { port, stop: serveDb(port, hub.client(from)) };
      served.set(from, s);
    }
    s.port.deliver(msg);
  });
  watchers.add((/** @type {readonly any[]} */ _peers, /** @type {readonly any[]} */ left) => {
    for (const p of left) {
      served.get(p.peer)?.stop(); // löst seine onDisconnect-Einträge aus
      served.delete(p.peer);
      link.forget(p.peer);
    }
  });
  // Anwesenheit regelmässig bestätigen (falls die Plattform neu verbindet)
  setInterval(() => room.presence({ hub: true }).catch(() => {}), 10000);
  return hub.client(me);
}

/**
 * @param {ReturnType<typeof createLink>} link
 * @param {string} me
 * @param {string} hubPeer
 * @param {Set<Function>} watchers
 * @returns {import('./db.js').NetDb}
 */
function startClient(link, me, hubPeer, watchers) {
  ROOM_STATUS.role = 'client';
  const port = portTo(link, hubPeer);
  link.onMessage((from, msg) => { if (from === hubPeer && msg?.ch === 'db') port.deliver(msg); });
  const db = remoteDb(port, me);
  // Uhr der Zentrale: Ping, Hälfte der Laufzeit, kleinste Laufzeit gewinnt
  let offset = 0;
  let bestRtt = Infinity;
  let pingId = 0;
  /** @type {Map<number, number>} */
  const sent = new Map();
  link.onRaw((from, msg) => {
    if (from !== hubPeer || msg?.ch !== 'time' || typeof msg.t !== 'number') return;
    const t0 = sent.get(msg.id);
    if (t0 === undefined) return;
    sent.delete(msg.id);
    const now = Date.now();
    const rtt = now - t0;
    // Die kürzeste Laufzeit ist die genaueste (keine Wiederholung, nichts davor in der Leitung).
    // Damit sich die Uhr nicht festfährt, «altert» die beste Laufzeit langsam.
    bestRtt *= 1.05;
    if (rtt <= bestRtt) {
      bestRtt = rtt;
      offset = msg.t + rtt / 2 - now;
    }
  });
  const ping = () => { pingId += 1; sent.set(pingId, Date.now()); link.sendRaw(hubPeer, { ch: 'time', id: pingId }); };
  for (let i = 0; i < 6; i++) setTimeout(ping, i * 300); // erste Messungen dicht hintereinander
  setInterval(ping, TIME_SYNC_MS);

  /** @type {Set<(c: boolean) => void>} */
  const connCbs = new Set();
  watchers.add((/** @type {readonly any[]} */ _peers, /** @type {readonly any[]} */ left) => {
    if (left.some((p) => p.peer === hubPeer)) {
      ROOM_STATUS.hubLost = true;
      for (const cb of connCbs) cb(false);
    }
  });
  return {
    ...db,
    serverNow: () => Date.now() + offset,
    onConnected: (cb) => {
      connCbs.add(cb);
      const off = db.onConnected((c) => cb(c && !ROOM_STATUS.hubLost));
      return () => { connCbs.delete(cb); off(); };
    },
  };
}
