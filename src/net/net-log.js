/**
 * Fehler-Log des Mehrspielers (Prompt 22): Desyncs, abgelehnte Aktionen,
 * Verbindungsprobleme, Host-Wechsel. Wird lokal gesammelt (im Speicher und,
 * wo vorhanden, in localStorage) und im Entwicklermenü mit «Log kopieren»
 * in die Zwischenablage gelegt. Nie Spiellogik.
 */
import { CONFIG } from '../config.js';

const KEY = 'koboldraid.netlog';

/** @typedef {{at: number, kind: string, msg: string}} LogEntry */

/** @returns {Storage | null} */
function store() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class NetLog {
  /** @param {Storage | null} [storage] */
  constructor(storage = store()) {
    this.storage = storage;
    /** @type {LogEntry[]} */
    this.entries = [];
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) this.entries = saved.filter((e) => e && typeof e.msg === 'string').slice(-CONFIG.net.logMax);
    } catch {
      this.entries = [];
    }
    /** @type {ReturnType<typeof setTimeout> | null} */
    this.saveTimer = null;
  }

  /**
   * Eintrag hinzufügen (gleiche Meldung direkt hintereinander nur einmal).
   * @param {'desync' | 'abgelehnt' | 'verbindung' | 'host' | 'lockstep' | 'fehler'} kind
   * @param {string} msg
   */
  add(kind, msg) {
    const last = this.entries[this.entries.length - 1];
    if (last && last.kind === kind && last.msg === msg) return;
    this.entries.push({ at: Date.now(), kind, msg: String(msg).slice(0, 500) });
    if (this.entries.length > CONFIG.net.logMax) this.entries.splice(0, this.entries.length - CONFIG.net.logMax);
    this.save();
  }

  /** Gebündelt speichern (höchstens einmal pro Sekunde). */
  save() {
    if (!this.storage || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.storage?.setItem(KEY, JSON.stringify(this.entries));
      } catch {
        // voll oder gesperrt: nur im Speicher behalten
      }
    }, 1000);
  }

  /** Anzahl je Art. */
  counts() {
    /** @type {Record<string, number>} */
    const out = {};
    for (const e of this.entries) out[e.kind] = (out[e.kind] ?? 0) + 1;
    return out;
  }

  /** Lesbarer Text zum Kopieren. */
  text() {
    const head = `Kobold-Raid ${CONFIG.net.gameVersion} – Netz-Log (${this.entries.length} Einträge)`;
    const lines = this.entries.map((e) => `${new Date(e.at).toISOString()} [${e.kind}] ${e.msg}`);
    return [head, ...lines].join('\n');
  }

  clear() {
    this.entries = [];
    try {
      this.storage?.removeItem(KEY);
    } catch {
      // egal
    }
  }
}

/** Das Log dieses Geräts. */
export const NETLOG = new NetLog();

/**
 * Text in die Zwischenablage (mit Rückfall für ältere Browser).
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyText(text) {
  try {
    const clip = globalThis.navigator?.clipboard;
    if (!clip) throw new Error('keine Zwischenablage');
    await clip.writeText(text);
    return true;
  } catch {
    const doc = globalThis.document;
    if (!doc) return false;
    const area = doc.createElement('textarea');
    area.value = text;
    doc.body.appendChild(area);
    area.select();
    const ok = doc.execCommand?.('copy') ?? false;
    area.remove();
    return ok;
  }
}
