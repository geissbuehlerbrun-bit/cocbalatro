/**
 * Zuverlässige Nachrichten über die «room»-Fähigkeit von Claude-Artefakten
 * (Artefakt-Modus). Der Raum verschickt nur kurze Momente (höchstens 4 KiB,
 * etwa 40 pro Sekunde, Verluste möglich). Darüber legt dieses Modul pro
 * Gegenüber einen geordneten, verlustfreien Kanal:
 *   - jede Nachricht wird als JSON-Text (wenn möglich deflate-komprimiert,
 *     base64) in Stücke geteilt; jedes Stück hat eine laufende Nummer
 *   - der Empfänger bestätigt die höchste lückenlos erhaltene Nummer
 *   - nicht bestätigte Stücke werden wiederholt
 * Adressiert wird mit dem `peer`-Kürzel der Plattform (ein offenes Dokument).
 */

/** Thema der Raum-Momente (muss im Artefakt für «interact» freigegeben sein). */
export const LINK_TOPIC = 'kr';

const PIECE = 2800; // Zeichen pro Stück (JSON-Hülle bleibt unter 4 KiB)
const WINDOW = 24; // höchstens so viele unbestätigte Stücke pro Gegenüber
const RESEND_MS = 800;
const TICK_MS = 50;
const RATE_PER_S = 20; // eigene Sendungen pro Sekunde (Plattform: ~40 für alle)

/** @param {Uint8Array} bytes */
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** @param {string} b64 */
function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** @param {string} text @returns {Promise<string>} «z» + base64 oder «t» + Text */
async function pack(text) {
  if (!canZip || text.length < 400) return `t${text}`;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `z${toB64(new Uint8Array(await new Response(stream).arrayBuffer()))}`;
}

/** @param {string} packed @returns {Promise<string>} */
async function unpack(packed) {
  if (packed[0] === 't') return packed.slice(1);
  const stream = new Blob([fromB64(packed.slice(1))]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/**
 * @typedef {{s: number, p: string, e: boolean, sentAt: number}} Packet
 * @typedef {{out: Packet[], next: number, acked: number, chain: Promise<void>,
 *   expect: number, buf: Map<number, {p: string, e: boolean}>, partial: string,
 *   inChain: Promise<void>, ackDue: boolean}} PeerState
 */

/**
 * Baut den Kanal auf einem Raum (oder einem benannten Raum) auf.
 * @param {any} room Namensraum aus `await claude.use("room")`
 * @returns {{
 *   me: () => string | null,
 *   sendTo: (peer: string, msg: any) => void,
 *   onMessage: (fn: (from: string, msg: any) => void) => () => void,
 *   sendRaw: (peer: string, msg: any) => void,
 *   onRaw: (fn: (from: string, msg: any) => void) => () => void,
 *   forget: (peer: string) => void,
 *   close: () => void,
 * }}
 */
export function createLink(room) {
  /** @type {Map<string, PeerState>} */
  const peers = new Map();
  /** @type {Set<(from: string, msg: any) => void>} */
  const handlers = new Set();
  /** @type {Set<(from: string, msg: any) => void>} kurze Momente ohne Wiederholung (Uhr) */
  const rawHandlers = new Set();
  /** @type {string | null} */
  let myPeer = null;
  let tokens = RATE_PER_S;

  /** @param {string} peer */
  const state = (peer) => {
    let st = peers.get(peer);
    if (!st) {
      st = { out: [], next: 1, acked: 0, chain: Promise.resolve(), expect: 1, buf: new Map(),
        partial: '', inChain: Promise.resolve(), ackDue: false };
      peers.set(peer, st);
    }
    return st;
  };

  /** @param {any} data */
  const emit = (data) => {
    tokens -= 1;
    room.emit(LINK_TOPIC, data).catch(() => {});
  };

  const unPeers = room.onPeers((/** @type {any} */ ch) => {
    for (const p of ch.peers) if (p.sameTab) myPeer = p.peer;
    for (const p of ch.left) peers.delete(p.peer);
  });

  const unMsg = room.on(LINK_TOPIC, (/** @type {any} */ m) => {
    if (m.sameTab || !myPeer) return;
    const d = m.data;
    if (!d || d.to !== myPeer) return;
    if (d.r !== undefined) {
      for (const h of rawHandlers) h(m.peer, d.r);
      return;
    }
    const st = state(m.peer);
    if (typeof d.a === 'number') {
      if (d.a > st.acked) {
        st.acked = d.a;
        st.out = st.out.filter((x) => x.s > st.acked);
      }
      return;
    }
    if (typeof d.s !== 'number' || typeof d.p !== 'string') return;
    st.ackDue = true;
    if (d.s < st.expect || st.buf.has(d.s)) return;
    st.buf.set(d.s, { p: d.p, e: !!d.e });
    while (st.buf.has(st.expect)) {
      const piece = /** @type {{p: string, e: boolean}} */ (st.buf.get(st.expect));
      st.buf.delete(st.expect);
      st.expect += 1;
      st.partial += piece.p;
      if (piece.e) {
        const packed = st.partial;
        st.partial = '';
        const from = m.peer;
        // Reihenfolge halten, auch wenn das Entpacken asynchron ist
        st.inChain = st.inChain.then(async () => {
          let msg;
          try { msg = JSON.parse(await unpack(packed)); } catch { return; }
          for (const h of handlers) {
            try { h(from, msg); } catch (err) { console.error(err); }
          }
        });
      }
    }
  });

  const timer = setInterval(() => {
    tokens = Math.min(RATE_PER_S, tokens + (RATE_PER_S * TICK_MS) / 1000);
    const now = Date.now();
    for (const [peer, st] of peers) {
      if (st.ackDue && tokens >= 1) {
        st.ackDue = false;
        emit({ to: peer, a: st.expect - 1 });
      }
      for (const pk of st.out) {
        if (tokens < 1) return;
        if (pk.s > st.acked + WINDOW) break;
        if (now - pk.sentAt < RESEND_MS) continue;
        pk.sentAt = now;
        emit({ to: peer, s: pk.s, p: pk.p, e: pk.e });
      }
    }
  }, TICK_MS);

  return {
    me: () => myPeer,
    sendTo(peer, msg) {
      const st = state(peer);
      const text = JSON.stringify(msg);
      st.chain = st.chain.then(async () => {
        const packed = await pack(text);
        for (let i = 0; i < packed.length || i === 0; i += PIECE) {
          const e = i + PIECE >= packed.length;
          st.out.push({ s: st.next++, p: packed.slice(i, i + PIECE), e, sentAt: 0 });
        }
      }).catch(() => {});
    },
    onMessage(fn) {
      handlers.add(fn);
      return () => handlers.delete(fn);
    },
    sendRaw(peer, msg) {
      if (tokens >= 1) emit({ to: peer, r: msg });
    },
    onRaw(fn) {
      rawHandlers.add(fn);
      return () => rawHandlers.delete(fn);
    },
    forget(peer) { peers.delete(peer); },
    close() {
      clearInterval(timer);
      unPeers();
      unMsg();
      peers.clear();
    },
  };
}
