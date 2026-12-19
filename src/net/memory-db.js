/**
 * Datenbank im Speicher (Prompt 19): dieselbe Schnittstelle wie firebase.js
 * (NetDb), damit Lobby und Tests ohne Firebase laufen. Ein «Hub» ist der
 * Server; jeder Spieler ist ein Client mit eigener uid. Nachgebaut werden:
 * Werte und Kinder-Listener, push-Schlüssel (zeitlich sortiert),
 * Transaktionen, Server-Zeitstempel, onDisconnect, .info/connected und
 * .info/serverTimeOffset. Sicherheitsregeln werden NICHT geprüft.
 */
import { joinPath } from './db.js';

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
const TIMESTAMP = Object.freeze({ '.sv': 'timestamp' });

/** @param {any} v */
const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

/** @param {string} path */
const split = (path) => joinPath(path).split('/').filter((p) => p.length > 0);

/** Leere Objekte gibt es in der Datenbank nicht (wie bei Firebase). @param {any} v */
function prune(v) {
  if (v === null || typeof v !== 'object') return v;
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const p = prune(x);
    if (p !== null && p !== undefined) out[k] = p;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export class MemoryHub {
  /**
   * @param {{now?: () => number, serverOffset?: number}} [o]
   *   now: Uhr des Servers (Tests), serverOffset: um so viel geht die lokale Uhr falsch
   */
  constructor(o = {}) {
    this.now = o.now ?? (() => Date.now());
    this.serverOffset = o.serverOffset ?? 0;
    /** @type {any} */
    this.data = null;
    /** @type {Set<MemoryClient>} */
    this.clients = new Set();
    this.pushCount = 0;
    this.lastPushTime = -1;
  }

  /** Neuer Client. @param {string} uid */
  client(uid) {
    const c = new MemoryClient(this, uid);
    this.clients.add(c);
    return c;
  }

  /** @param {string} path */
  read(path) {
    let node = this.data;
    for (const k of split(path)) {
      if (node === null || typeof node !== 'object') return null;
      node = node[k] ?? null;
    }
    return clone(node);
  }

  /** Platzhalter für Server-Zeit ersetzen. @param {any} v @returns {any} */
  resolve(v) {
    if (v === null || typeof v !== 'object') return v;
    if (v['.sv'] === 'timestamp') return this.now();
    /** @type {Record<string, any>} */
    const out = Array.isArray(v) ? /** @type {any} */ ([]) : {};
    for (const [k, x] of Object.entries(v)) out[k] = this.resolve(x);
    return out;
  }

  /**
   * Mehrere Pfade auf einmal schreiben, danach alle Listener benachrichtigen.
   * @param {Array<[string, any]>} writes
   */
  write(writes) {
    for (const [path, value] of writes) {
      const keys = split(path);
      const v = prune(clone(this.resolve(value)));
      if (keys.length === 0) { this.data = v; continue; }
      if (v === null) { this.removeAt(keys); continue; }
      this.data = this.data && typeof this.data === 'object' ? this.data : {};
      let node = this.data;
      for (const k of keys.slice(0, -1)) {
        if (!node[k] || typeof node[k] !== 'object') node[k] = {};
        node = node[k];
      }
      node[keys[keys.length - 1]] = v;
    }
    // nur Listener benachrichtigen, deren Pfad betroffen ist (schnell bei langen Listen)
    const paths = writes.map(([p]) => split(p).join('/'));
    for (const c of this.clients) c.notify(paths);
  }

  /**
   * Wert löschen und leer gewordene Eltern entfernen (wie Firebase).
   * @param {string[]} keys
   */
  removeAt(keys) {
    /** @type {Array<[any, string]>} */
    const stack = [];
    let node = this.data;
    for (const k of keys) {
      if (!node || typeof node !== 'object' || !(k in node)) return;
      stack.push([node, k]);
      node = node[k];
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      const [parent, k] = stack[i];
      if (i === stack.length - 1 || Object.keys(parent[k]).length === 0) delete parent[k];
      else break;
    }
    if (this.data && Object.keys(this.data).length === 0) this.data = null;
  }

  /** Zeitlich sortierter Schlüssel wie bei Firebase. */
  pushKey() {
    let t = this.now();
    const same = t === this.lastPushTime;
    this.lastPushTime = t;
    this.pushCount = same ? this.pushCount + 1 : 0;
    let key = '';
    for (let i = 0; i < 8; i++) { key = PUSH_CHARS[t % 64] + key; t = Math.floor(t / 64); }
    let n = this.pushCount;
    let tail = '';
    for (let i = 0; i < 12; i++) { tail = PUSH_CHARS[n % 64] + tail; n = Math.floor(n / 64); }
    return key + tail;
  }
}

export class MemoryClient {
  /** @param {MemoryHub} hub @param {string} uid */
  constructor(hub, uid) {
    this.hub = hub;
    this.uid = uid;
    this.offline = true;
    this.connected = true;
    /** @type {Array<{path: string, cb: (v: any) => void, last: string}>} */
    this.valueListeners = [];
    /** @type {Array<{path: string, cb: (k: string, v: any) => void, seen: Set<string>}>} */
    this.childListeners = [];
    /** @type {Array<(c: boolean) => void>} */
    this.connectedListeners = [];
    /** @type {Map<string, Array<[string, any]>>} onDisconnect-Schreibvorgänge je Pfad */
    this.onDisconnectOps = new Map();
  }

  /** @param {string} path */
  ref(path) {
    return joinPath(path);
  }

  /** @param {string} path @param {any} value */
  async set(path, value) {
    this.guard();
    this.hub.write([[path, value]]);
  }

  /** @param {string} path @param {Record<string, any>} values */
  async update(path, values) {
    this.guard();
    this.hub.write(Object.entries(values).map(([k, v]) => [joinPath(path, k), v]));
  }

  /** @param {string} path */
  async remove(path) {
    this.guard();
    this.hub.write([[path, null]]);
  }

  /** @param {string} path */
  async get(path) {
    this.guard();
    return this.hub.read(path);
  }

  /** @param {string} path @param {any} value */
  async push(path, value) {
    const key = this.hub.pushKey();
    await this.set(joinPath(path, key), value);
    return key;
  }

  /** Neuer push-Schlüssel ohne zu schreiben. @param {string} _path */
  newKey(_path) {
    return this.hub.pushKey();
  }

  /** @param {string} path @param {(v: any) => void} cb */
  onValue(path, cb) {
    if (path === '.info/connected') {
      this.connectedListeners.push(cb);
      cb(this.connected);
      return () => { this.connectedListeners = this.connectedListeners.filter((x) => x !== cb); };
    }
    if (path === '.info/serverTimeOffset') { cb(this.hub.serverOffset); return () => {}; }
    const l = { path: joinPath(path), cb, last: '\u0000' };
    this.valueListeners.push(l);
    this.deliver(l);
    return () => { this.valueListeners = this.valueListeners.filter((x) => x !== l); };
  }

  /** @param {string} path @param {(k: string, v: any) => void} cb */
  onChildAdded(path, cb) {
    const l = { path: joinPath(path), cb, seen: new Set() };
    this.childListeners.push(l);
    this.deliverChildren(l);
    return () => { this.childListeners = this.childListeners.filter((x) => x !== l); };
  }

  /** @param {string} path */
  onDisconnect(path) {
    const p = joinPath(path);
    const add = (/** @type {Array<[string, any]>} */ ops) => {
      this.onDisconnectOps.set(p, [...(this.onDisconnectOps.get(p) ?? []), ...ops]);
      return Promise.resolve();
    };
    return {
      set: (/** @type {any} */ v) => add([[p, v]]),
      update: (/** @type {Record<string, any>} */ v) => add(Object.entries(v).map(([k, x]) => [joinPath(p, k), x])),
      remove: () => add([[p, null]]),
      cancel: () => { this.onDisconnectOps.delete(p); return Promise.resolve(); },
    };
  }

  serverTimestamp() {
    return TIMESTAMP;
  }

  /** @param {string} path @param {(cur: any) => any} fn */
  async transaction(path, fn) {
    this.guard();
    const next = fn(this.hub.read(path));
    if (next === undefined) return { committed: false, value: this.hub.read(path) };
    this.hub.write([[path, next]]);
    return { committed: true, value: this.hub.read(path) };
  }

  serverNow() {
    return this.hub.now();
  }

  /** @param {(c: boolean) => void} cb */
  onConnected(cb) {
    return this.onValue('.info/connected', cb);
  }

  /** Verbindung weg: Server führt die onDisconnect-Aufträge aus. */
  goOffline() {
    if (!this.connected) return;
    this.connected = false;
    const ops = [...this.onDisconnectOps.values()].flat();
    this.onDisconnectOps.clear();
    for (const cb of this.connectedListeners) cb(false);
    if (ops.length > 0) this.hub.write(ops);
  }

  goOnline() {
    if (this.connected) return;
    this.connected = true;
    for (const cb of this.connectedListeners) cb(true);
    this.notify();
  }

  guard() {
    if (!this.connected) throw new Error('offline');
  }

  /**
   * Nach jedem Schreiben im Hub. paths = geschriebene Pfade (null = alle prüfen).
   * Kinder-Listener: ein neues Kind unter dem Listener-Pfad wird einzeln
   * gemeldet, ohne die ganze Liste zu lesen.
   * @param {string[] | null} [paths]
   */
  notify(paths = null) {
    if (!this.connected) return;
    /** @param {string} a @param {string} b a liegt auf/über b */
    const above = (a, b) => a === '' || a === b || b.startsWith(`${a}/`);
    for (const l of [...this.valueListeners]) {
      if (!paths || paths.some((p) => above(l.path, p) || above(p, l.path))) this.deliver(l);
    }
    for (const l of [...this.childListeners]) {
      if (!paths) { this.deliverChildren(l); continue; }
      for (const p of paths) {
        if (above(p, l.path)) this.deliverChildren(l);
        else if (p.startsWith(`${l.path}/`)) this.deliverChild(l, p.slice(l.path.length + 1).split('/')[0]);
      }
    }
  }

  /** @param {{path: string, cb: (k: string, v: any) => void, seen: Set<string>}} l @param {string} k */
  deliverChild(l, k) {
    if (l.seen.has(k)) return;
    const v = this.hub.read(`${l.path}/${k}`);
    if (v === null) return;
    l.seen.add(k);
    l.cb(k, v);
  }

  /** @param {{path: string, cb: (v: any) => void, last: string}} l */
  deliver(l) {
    const v = this.hub.read(l.path);
    const s = JSON.stringify(v);
    if (s === l.last) return;
    l.last = s;
    l.cb(v);
  }

  /** @param {{path: string, cb: (k: string, v: any) => void, seen: Set<string>}} l */
  deliverChildren(l) {
    const v = this.hub.read(l.path);
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v).sort()) {
      if (l.seen.has(k)) continue;
      l.seen.add(k);
      l.cb(k, v[k]);
    }
  }
}

/** Ein Hub pro Seite: alle Fake-Spieler im selben Browser teilen ihn. */
let shared = /** @type {MemoryHub | null} */ (null);
export function sharedHub() {
  shared ??= new MemoryHub();
  return shared;
}
