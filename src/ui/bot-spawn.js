/**
 * Fake-Bots erzeugen (Prompt 21, ?fake=N): jeder Bot in einem eigenen
 * Worker (bot-worker.js). Geht das nicht (alter Browser, Node-Tests), läuft
 * der Bot im Hauptprogramm (BotRunner). Beide haben dieselbe Schnittstelle
 * (BotHandle in src/net/fake-players.js).
 */
import { connectFake, hasFirebase } from '../net/net.js';
import { sharedHub } from '../net/memory-db.js';
import { serveDb } from '../net/worker-db.js';
import { BotRunner } from './bot-runner.js';

/** Worker meldet sich nach so vielen ms bereit, sonst läuft der Bot im Hauptprogramm. */
const READY_MS = 4000;

/** @param {number} i */
const logTo = (i) => (/** @type {string} */ msg) => console.info(`[Bot ${i + 1}] ${msg}`);

/**
 * @param {number} i
 * @returns {Promise<import('../net/fake-players.js').BotHandle>}
 */
export async function spawnBot(i) {
  if (typeof Worker !== 'undefined') {
    const bot = new WorkerBot(i);
    if (await bot.wait('ready', READY_MS).then(() => true, () => false)) return bot;
    bot.worker.terminate();
    console.warn(`[Bot ${i + 1}] Worker nicht verfügbar – Bot läuft im Hauptprogramm.`);
  }
  return new BotRunner(await connectFake(i), logTo(i));
}

/** Bot in einem eigenen Worker. */
class WorkerBot {
  /** @param {number} i */
  constructor(i) {
    this.index = i;
    this.uid = '';
    this.worker = new Worker(new URL('./bot-worker.js', import.meta.url), { type: 'module' });
    /** @type {Map<string, (m: any) => void>} */
    this.waiting = new Map();
    /** @type {(() => void) | null} */
    this.unserve = null;
    const log = logTo(i);
    this.worker.addEventListener('message', (e) => {
      const m = e.data;
      if (!m || m.ch === 'db') return;
      if (m.t === 'log') log(m.msg);
      const w = this.waiting.get(m.t);
      if (w) { this.waiting.delete(m.t); w(m); }
    });
    this.worker.addEventListener('error', (e) => log(`Worker-Fehler: ${e.message ?? e}`));
  }

  /** Auf eine Antwort warten. @param {string} t @param {number} ms @returns {Promise<any>} */
  wait(t, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(t); reject(new Error(`keine Antwort: ${t}`)); }, ms);
      this.waiting.set(t, (m) => { clearTimeout(timer); resolve(m); });
    });
  }

  /** @param {string} code @param {string} name */
  async join(code, name) {
    let memoryUid = '';
    if (!hasFirebase()) {
      memoryUid = `fake-${this.index}-${Math.random().toString(36).slice(2, 7)}`;
      this.unserve = serveDb(/** @type {any} */ (this.worker), sharedHub().client(memoryUid));
    }
    const answer = this.wait('joined', 20000);
    this.worker.postMessage({ t: 'join', code, name, index: this.index, memoryUid });
    const r = await answer.catch((err) => ({ ok: false, reason: String(err), uid: '' }));
    this.uid = r.uid ?? '';
    return { ok: Boolean(r.ok), reason: r.reason };
  }

  toggle() {
    this.worker.postMessage({ t: 'toggle' });
  }

  async leave() {
    const done = this.wait('left', 3000).catch(() => null);
    this.worker.postMessage({ t: 'leave' });
    await done;
    this.worker.terminate();
    this.unserve?.();
  }
}
