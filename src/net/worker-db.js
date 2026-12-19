/**
 * Datenbank über eine Worker-Grenze (Prompt 21): Fake-Bots laufen in
 * eigenen Workern. Mit Firebase verbindet sich jeder Worker selbst; im
 * Offline-Testmodus liegt die Datenbank (MemoryHub) aber im Hauptprogramm.
 * Dann spricht der Worker über Nachrichten mit ihr:
 *   remoteDb(self, uid)      im Worker: NetDb, deren Aufrufe als Nachricht
 *                            {ch: 'db', …} hinausgehen
 *   serveDb(worker, client)  im Hauptprogramm: führt sie auf einem
 *                            MemoryClient aus und meldet Listener zurück
 * Transaktionen laufen als «vergleichen und setzen» (im Hauptprogramm gibt
 * es nur einen Faden, also reicht das).
 */

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
const TIMESTAMP = Object.freeze({ '.sv': 'timestamp' });

/**
 * @param {{postMessage: (m: any) => void, addEventListener: (t: string, f: (e: any) => void) => void}} port
 * @param {string} uid
 * @returns {import('./db.js').NetDb}
 */
export function remoteDb(port, uid) {
  let next = 1;
  /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
  const calls = new Map();
  /** @type {Map<number, (...a: any[]) => void>} */
  const subs = new Map();
  port.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.ch !== 'db') return;
    if (m.id) {
      const c = calls.get(m.id);
      calls.delete(m.id);
      if (m.error) c?.reject(new Error(m.error));
      else c?.resolve(m.value);
    } else if (m.sub) {
      const cb = subs.get(m.sub);
      if (cb) { if (m.child) cb(m.k, m.v); else cb(m.v); }
    }
  });
  /** @param {string} op @param {Record<string, any>} [a] @returns {Promise<any>} */
  const call = (op, a = {}) => new Promise((resolve, reject) => {
    const id = next++;
    calls.set(id, { resolve, reject });
    port.postMessage({ ch: 'db', id, op, ...a });
  });
  /** @param {'value' | 'child'} op @param {string} path @param {(...a: any[]) => void} cb */
  const listen = (op, path, cb) => {
    const sub = next++;
    subs.set(sub, cb);
    port.postMessage({ ch: 'db', op, sub, path });
    return () => { subs.delete(sub); port.postMessage({ ch: 'db', op: 'off', sub }); };
  };
  // push-Schlüssel: Zeit + eigenes Kürzel + Zähler (nie gleich wie die des Hubs)
  const tag = Array.from({ length: 4 }, () => PUSH_CHARS[1 + Math.floor(Math.random() * 63)]).join('');
  let count = 0;
  const newKey = () => {
    let t = Date.now();
    let key = '';
    for (let i = 0; i < 8; i++) { key = PUSH_CHARS[t % 64] + key; t = Math.floor(t / 64); }
    let n = count++;
    let tail = '';
    for (let i = 0; i < 8; i++) { tail = PUSH_CHARS[n % 64] + tail; n = Math.floor(n / 64); }
    return key + tag + tail;
  };
  return {
    uid,
    offline: true,
    ref: (path) => path,
    set: (path, value) => call('set', { path, value }),
    update: (path, values) => call('update', { path, value: values }),
    remove: (path) => call('remove', { path }),
    get: (path) => call('get', { path }),
    push: async (path, value) => {
      const key = newKey();
      await call('set', { path: `${path}/${key}`, value });
      return key;
    },
    newKey: (_path) => newKey(),
    onValue: (path, cb) => listen('value', path, cb),
    onChildAdded: (path, cb) => listen('child', path, cb),
    onDisconnect: (path) => ({
      set: (v) => call('od', { path, kind: 'set', value: v }),
      update: (v) => call('od', { path, kind: 'update', value: v }),
      remove: () => call('od', { path, kind: 'remove' }),
      cancel: () => call('od', { path, kind: 'cancel' }),
    }),
    serverTimestamp: () => TIMESTAMP,
    transaction: async (path, fn) => {
      for (let i = 0; i < 10; i++) {
        const cur = await call('get', { path });
        const value = fn(cur);
        if (value === undefined) return { committed: false, value: cur };
        const r = await call('cas', { path, expect: JSON.stringify(cur), value });
        if (r.ok) return { committed: true, value: r.value };
      }
      return { committed: false, value: null };
    },
    serverNow: () => Date.now(),
    onConnected: (cb) => listen('value', '.info/connected', cb),
    goOffline: () => port.postMessage({ ch: 'db', op: 'offline' }),
    goOnline: () => port.postMessage({ ch: 'db', op: 'online' }),
  };
}

/**
 * Im Hauptprogramm: Aufrufe eines Workers auf einem MemoryClient ausführen.
 * @param {{postMessage: (m: any) => void, addEventListener: (t: string, f: (e: any) => void) => void,
 *   removeEventListener: (t: string, f: (e: any) => void) => void}} port
 * @param {import('./memory-db.js').MemoryClient} client
 * @returns {() => void} beenden
 */
export function serveDb(port, client) {
  /** @type {Map<number, () => void>} */
  const subs = new Map();
  /** @param {number} id @param {any} [value] @param {string} [error] */
  const reply = (id, value, error) => port.postMessage({ ch: 'db', id, value, error });
  /** @param {any} e */
  const onMsg = async (e) => {
    const m = e.data;
    if (m?.ch !== 'db' || !m.op) return;
    try {
      switch (m.op) {
        case 'set': await client.set(m.path, m.value); reply(m.id); break;
        case 'update': await client.update(m.path, m.value); reply(m.id); break;
        case 'remove': await client.remove(m.path); reply(m.id); break;
        case 'get': reply(m.id, await client.get(m.path)); break;
        case 'cas': {
          const cur = await client.get(m.path);
          if (JSON.stringify(cur) !== m.expect) { reply(m.id, { ok: false }); break; }
          await client.set(m.path, m.value);
          reply(m.id, { ok: true, value: await client.get(m.path) });
          break;
        }
        case 'od': {
          const od = /** @type {any} */ (client.onDisconnect(m.path));
          await od[m.kind](m.value);
          reply(m.id);
          break;
        }
        case 'value': subs.set(m.sub, client.onValue(m.path, (v) => port.postMessage({ ch: 'db', sub: m.sub, v }))); break;
        case 'child':
          subs.set(m.sub, client.onChildAdded(m.path, (k, v) => port.postMessage({ ch: 'db', sub: m.sub, child: true, k, v })));
          break;
        case 'off': subs.get(m.sub)?.(); subs.delete(m.sub); break;
        case 'offline': client.goOffline(); break;
        case 'online': client.goOnline(); break;
        default: break;
      }
    } catch (err) {
      if (m.id) reply(m.id, undefined, String(/** @type {any} */ (err)?.message ?? err));
    }
  };
  port.addEventListener('message', onMsg);
  return () => {
    port.removeEventListener('message', onMsg);
    for (const s of subs.values()) s();
    subs.clear();
    client.goOffline();
  };
}
