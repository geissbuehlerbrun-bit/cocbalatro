/**
 * Tests für den Artefakt-Modus (room-link.js, room-db.js): ein nachgebauter
 * Artefakt-Raum, der Nachrichten verzögert, vertauscht und verliert.
 * Geprüft: Zentrale wird gewählt, Werte und Listener kommen an, grosse Werte
 * (Stücke, Kompression), Transaktion, onDisconnect beim Verlassen, Server-Uhr.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { connectRoom, ROOM_STATUS } from '../src/net/room-db.js';

console.log('src/net Artefakt-Modus (room) – Tests');

/** Zufall mit Startwert. @param {number} seed */
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

/** Nachgebauter Raum: alle Seiten sehen dieselben Momente (mit Verlust). */
class FakeBus {
  /** @param {number} dropRate */
  constructor(dropRate) {
    this.rand = seeded(7);
    this.dropRate = dropRate;
    /** @type {any[]} */
    this.pages = [];
    this.n = 0;
  }

  /** Neue offene Seite; liefert den Namensraum wie claude.use('room'). */
  page() {
    const bus = this;
    const self = { peer: `p${String(++this.n).padStart(3, '0')}`, presence: {}, on: new Map(), peerFns: new Set(), gone: false };
    this.pages.push(self);
    const view = (/** @type {any} */ p) => ({ peer: p.peer, presence: p.presence, sameTab: p === self, isMe: p === self,
      kind: 'viewer', by: null, guest: false, updatedAt: 0 });
    const all = () => bus.pages.filter((p) => !p.gone).map(view);
    queueMicrotask(() => bus.announce({ joined: [self], left: [] }));
    self.ns = {
      emit: async (/** @type {string} */ topic, /** @type {any} */ data) => {
        if (self.gone) return;
        if (JSON.stringify(data).length > 4096) throw new Error('zu gross');
        for (const p of bus.pages) {
          if (p.gone || (p !== self && bus.rand() < bus.dropRate)) continue;
          const copy = JSON.parse(JSON.stringify(data));
          setTimeout(() => { if (!p.gone) for (const fn of p.on.get(topic) ?? []) fn({ ...view(self), sameTab: p === self, topic, data: copy }); },
            1 + Math.floor(bus.rand() * 15));
        }
      },
      on: (/** @type {string} */ topic, /** @type {Function} */ fn) => {
        if (!self.on.has(topic)) self.on.set(topic, new Set());
        self.on.get(topic).add(fn);
        return () => self.on.get(topic).delete(fn);
      },
      presence: async (/** @type {any} */ patch) => {
        self.presence = { ...self.presence, ...patch };
        for (const [k, v] of Object.entries(patch)) if (v === null) delete self.presence[k];
        bus.announce({ joined: [], left: [] });
      },
      onPeers: (/** @type {Function} */ fn) => {
        self.peerFns.add(fn);
        queueMicrotask(() => fn({ peers: all(), joined: all(), left: [], updated: [] }));
        return () => self.peerFns.delete(fn);
      },
      peers: all,
    };
    self.leave = () => { self.gone = true; bus.announce({ joined: [], left: [self] }); };
    return self;
  }

  /** @param {{joined: any[], left: any[]}} ch */
  announce(ch) {
    for (const p of this.pages) {
      if (p.gone) continue;
      const v = (/** @type {any} */ x) => ({ peer: x.peer, presence: x.presence, sameTab: x === p, isMe: x === p, kind: 'viewer', by: null, guest: false });
      const peers = this.pages.filter((x) => !x.gone).map(v);
      for (const fn of p.peerFns) fn({ peers, joined: ch.joined.map(v), left: ch.left.map(v), updated: [] });
    }
  }
}

/** @param {any} page */
async function connectAs(page) {
  /** @type {any} */ (globalThis).claude = { use: async () => page.ns };
  return connectRoom();
}

/** @param {() => boolean} cond @param {number} [ms] */
async function until(cond, ms = 8000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('Zeit abgelaufen');
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 20));
  }
}

const bus = new FakeBus(0.25);
const pageA = bus.page();
const dbA = await connectAs(pageA);
test('Erste Seite wird Zentrale', () => assertEqual(ROOM_STATUS.role, 'hub', 'Rolle'));
const pageB = bus.page();
const dbB = await connectAs(pageB);
test('Zweite Seite wird Mitspieler', () => assertEqual(ROOM_STATUS.role, 'client', 'Rolle'));

/** @type {any} */
let seenByA = null;
dbA.onValue('rooms/ABCD/players', (v) => { seenByA = v; });
await dbB.set('rooms/ABCD/players/b', { name: 'Marius', side: 1 });
await until(() => seenByA?.b?.name === 'Marius');
test('Wert vom Mitspieler kommt bei der Zentrale an (25 % Verlust)', () => assert(true, ''));

/** @type {any} */
let seenByB = null;
dbB.onValue('rooms/ABCD/match/public', (v) => { seenByB = v; });
const big = { state: JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ id: i, x: i * 7 % 26, hp: 570 + i }))) };
await dbA.set('rooms/ABCD/match/public', big);
await until(() => seenByB?.state === big.state, 15000);
test(`Grosser Wert (${Math.round(big.state.length / 1024)} KiB) kommt vollständig an`, () => assert(true, ''));

const r = await dbB.transaction('rooms/ABCD/meta', (cur) => (cur === null ? { host: 'b' } : undefined));
test('Transaktion beim Mitspieler', () => assert(r.committed && r.value.host === 'b', JSON.stringify(r)));

const order = [];
dbA.onChildAdded('rooms/ABCD/actions', (k, v) => order.push(v.n));
for (let i = 0; i < 20; i++) dbB.push('rooms/ABCD/actions', { n: i });
await until(() => order.length === 20);
test('20 Aktionen kommen in Reihenfolge an', () => assertEqual(order.join(','), Array.from({ length: 20 }, (_, i) => i).join(','), 'Reihenfolge'));

test('Server-Uhr des Mitspielers nahe an der Zentrale', () => assert(Math.abs(dbB.serverNow() - Date.now()) < 200, `${dbB.serverNow() - Date.now()} ms`));

await dbB.onDisconnect('rooms/ABCD/players/b/connected').set(false);
await dbB.set('rooms/ABCD/players/b/connected', true);
await until(() => seenByA?.b?.connected === true);
pageB.leave();
await until(() => seenByA?.b?.connected === false);
test('Mitspieler verlässt den Raum: onDisconnect bei der Zentrale', () => assert(true, ''));

summary();
process.exit(0);
