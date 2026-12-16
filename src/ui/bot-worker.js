/**
 * Worker eines Fake-Bots (Prompt 21, ?fake=N): jeder Bot rechnet in seinem
 * eigenen Faden, damit seine Kämpfe (Lockstep in Echtzeit, Nachrechnen)
 * das Spiel des Menschen nicht bremsen. Mit Firebase verbindet sich der
 * Worker selbst (eigene App, eigener anonymer Benutzer); im
 * Offline-Testmodus benutzt er die Datenbank des Hauptprogramms über
 * Nachrichten (src/net/worker-db.js).
 * Nachrichten vom Hauptprogramm: join {code, name, index, memoryUid?},
 * toggle, leave. Antworten: ready, joined {ok, uid, reason}, left, log.
 */
import { connectFake } from '../net/net.js';
import { remoteDb } from '../net/worker-db.js';
import { BotRunner } from './bot-runner.js';

/** @type {any} */
const scope = globalThis;
/** @type {BotRunner | null} */
let runner = null;

scope.addEventListener('message', async (/** @type {MessageEvent} */ e) => {
  const m = e.data;
  if (!m || m.ch === 'db') return;
  try {
    if (m.t === 'join') {
      const db = m.memoryUid ? remoteDb(scope, m.memoryUid) : await connectFake(m.index);
      runner = new BotRunner(db, (msg) => scope.postMessage({ t: 'log', msg }));
      const r = await runner.join(m.code, m.name);
      scope.postMessage({ t: 'joined', ok: r.ok, reason: r.ok ? '' : r.reason, uid: db.uid });
    } else if (m.t === 'toggle') {
      runner?.toggle();
    } else if (m.t === 'leave') {
      await runner?.leave();
      scope.postMessage({ t: 'left' });
    }
  } catch (err) {
    scope.postMessage({ t: m.t === 'join' ? 'joined' : 'log', ok: false, reason: String(err), msg: String(err), uid: '' });
  }
});

scope.postMessage({ t: 'ready' });
