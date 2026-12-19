/**
 * Firebase Realtime Database (Prompt 19). Lädt firebase-app, firebase-auth
 * und firebase-database als ES-Module vom offiziellen CDN, alle in derselben,
 * fest gepinnten Version. Meldet beim Start anonym an und liefert die
 * Schnittstelle NetDb aus db.js.
 */

/** Fest gepinnt: alle drei Module immer in derselben Version. */
export const FIREBASE_VERSION = '10.12.2';
const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

/** @type {Promise<[any, any, any]> | null} */
let modules = null;

/** Die drei Module einmal laden. */
function loadModules() {
  modules ??= Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-database.js`),
  ]);
  return modules;
}

/**
 * Verbindet und meldet anonym an.
 * @param {Record<string, string>} config Web-Konfiguration aus firebase-config.js
 * @param {{appName?: string, separateUser?: boolean}} [o]
 *   appName/separateUser: eigene App-Instanz mit eigenem anonymem Benutzer
 *   (für Fake-Spieler im selben Browser)
 * @returns {Promise<import('./db.js').NetDb>}
 */
export async function connectFirebase(config, o = {}) {
  const [A, Au, D] = await loadModules();
  const name = o.appName ?? '[DEFAULT]';
  const existing = A.getApps().find((/** @type {any} */ x) => x.name === name);
  const app = existing ?? A.initializeApp(config, name);
  const auth = o.separateUser && !existing
    ? Au.initializeAuth(app, { persistence: Au.inMemoryPersistence })
    : Au.getAuth(app);
  const cred = auth.currentUser ? { user: auth.currentUser } : await Au.signInAnonymously(auth);
  const db = D.getDatabase(app);
  let offset = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (/** @type {any} */ s) => { offset = Number(s.val()) || 0; });
  const ref = (/** @type {string} */ path) => D.ref(db, path);

  /** @type {import('./db.js').NetDb} */
  const net = {
    uid: cred.user.uid,
    offline: false,
    ref,
    set: (path, value) => D.set(ref(path), value),
    update: (path, values) => D.update(ref(path), values),
    remove: (path) => D.remove(ref(path)),
    get: async (path) => (await D.get(ref(path))).val(),
    onValue: (path, cb) => D.onValue(ref(path), (/** @type {any} */ s) => cb(s.val())),
    onChildAdded: (path, cb) => D.onChildAdded(ref(path), (/** @type {any} */ s) => cb(s.key, s.val())),
    push: async (path, value) => {
      const r = D.push(ref(path));
      await D.set(r, value);
      return r.key;
    },
    newKey: (path) => /** @type {string} */ (D.push(ref(path)).key),
    onDisconnect: (path) => {
      const od = D.onDisconnect(ref(path));
      return {
        set: (v) => od.set(v),
        update: (v) => od.update(v),
        remove: () => od.remove(),
        cancel: () => od.cancel(),
      };
    },
    serverTimestamp: () => D.serverTimestamp(),
    transaction: async (path, fn) => {
      const r = await D.runTransaction(ref(path), fn);
      return { committed: r.committed, value: r.snapshot.val() };
    },
    serverNow: () => Date.now() + offset,
    onConnected: (cb) => D.onValue(ref('.info/connected'), (/** @type {any} */ s) => cb(s.val() === true)),
    goOffline: () => D.goOffline(db),
    goOnline: () => D.goOnline(db),
  };
  return net;
}
