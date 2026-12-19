/**
 * Audio-Motor (Prompt 23): ein AudioContext für das ganze Spiel.
 *
 * - Handy-Regel: Der Context entsteht erst bei der ersten Berührung
 *   (unlock), vorher ist alles still. Danach wird er bei jeder Berührung
 *   wieder geweckt, falls das System ihn angehalten hat.
 * - Kanäle Musik, Effekte (sfx) und UI mit eigener Lautstärke, darüber ein
 *   Master mit Stumm-Schalter. Einstellungen bleiben im Browser.
 * - Stimmen-Begrenzung: höchstens maxVoices Effekte gleichzeitig, gleicher
 *   Sound innerhalb mergeMs nur einmal (40 Bogenschützen übersteuern nicht).
 * - Stereo: pan −1 … 1 aus der Bildschirmposition (StereoPanner).
 * Nur Ton; die Spiellogik (src/core) kennt kein Audio.
 */
import { CONFIG } from '../config.js';

const A = CONFIG.audio;
const KEY = 'koboldraid.audio';

/** @typedef {'music' | 'sfx' | 'ui'} Channel */
/**
 * @typedef {object} AudioSettings
 * @property {number} music @property {number} sfx @property {number} ui Lautstärke 0 … 1
 * @property {boolean} muted @property {boolean} haptics Vibration
 */
/**
 * Eine Stimme: hier hängt ein Sound seine Knoten an (out), ab Zeit t.
 * @typedef {object} Voice
 * @property {BaseAudioContext} ctx
 * @property {AudioNode} out Eingang (→ Panner → Kanal)
 * @property {number} t Startzeit (ctx.currentTime)
 * @property {(seconds: number) => void} end Länge melden (für die Begrenzung)
 */

/** @returns {AudioSettings} */
export function loadAudioSettings(storage = globalThis.localStorage) {
  /** @type {AudioSettings} */
  const s = { ...A.volumes, muted: false, haptics: true };
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      for (const ch of /** @type {Channel[]} */ (['music', 'sfx', 'ui'])) {
        if (typeof raw[ch] === 'number' && raw[ch] >= 0 && raw[ch] <= 1) s[ch] = raw[ch];
      }
      if (typeof raw.muted === 'boolean') s.muted = raw.muted;
      if (typeof raw.haptics === 'boolean') s.haptics = raw.haptics;
    }
  } catch {
    // kein Speicher: Standard
  }
  return s;
}

/** Bildschirm-x (0 … Breite) → pan (−panWidth … panWidth). @param {number} x @param {number} width */
export function panFor(x, width) {
  if (!(width > 0) || !Number.isFinite(x)) return 0;
  const p = (x / width) * 2 - 1;
  return Math.max(-1, Math.min(1, p)) * A.panWidth;
}

export class AudioEngine {
  /**
   * @param {{create?: () => BaseAudioContext | null, storage?: Storage | null, now?: () => number}} [o]
   *   create: AudioContext bauen (Tests: Attrappe); now: ms für das Zusammenfassen
   */
  constructor(o = {}) {
    this.create = o.create ?? defaultContext;
    this.storage = o.storage === undefined ? globalThis.localStorage ?? null : o.storage;
    this.now = o.now ?? (() => globalThis.performance?.now?.() ?? 0);
    this.settings = loadAudioSettings(this.storage);
    /** @type {BaseAudioContext | null} */
    this.ctx = null;
    /** @type {GainNode | null} */
    this.master = null;
    /** @type {Record<Channel, GainNode> | null} */
    this.channels = null;
    /** @type {Map<string, number>} Sound → ms des letzten Starts */
    this.lastPlayed = new Map();
    /** @type {Record<'sfx' | 'ui', number[]>} Endzeiten laufender Stimmen */
    this.active = { sfx: [], ui: [] };
    this.stats = { played: 0, merged: 0, dropped: 0 };
    /** @type {Array<() => void>} wird nach dem Entsperren aufgerufen (z. B. Musik starten) */
    this.onUnlock = [];
  }

  /** Erste Berührung: Context anlegen bzw. wecken. */
  unlock() {
    if (!this.ctx) {
      const ctx = this.create();
      if (!ctx) return;
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      const ch = () => { const g = ctx.createGain(); g.connect(/** @type {GainNode} */ (this.master)); return g; };
      this.channels = { music: ch(), sfx: ch(), ui: ch() };
      this.apply();
      for (const fn of this.onUnlock) fn();
    }
    const ctx = /** @type {any} */ (this.ctx);
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch?.(() => {});
  }

  /** Darf jetzt Ton spielen? */
  get ready() {
    return Boolean(this.ctx) && /** @type {any} */ (this.ctx).state !== 'closed';
  }

  /** Lautstärken auf die Knoten übertragen. */
  apply() {
    if (!this.ctx || !this.master || !this.channels) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : A.masterGain, t, 0.02);
    for (const ch of /** @type {Channel[]} */ (['music', 'sfx', 'ui'])) {
      this.channels[ch].gain.setTargetAtTime(this.settings[ch] ** 2, t, 0.02); // Ohr: quadratisch
    }
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // egal
    }
  }

  /** @param {Channel} ch @param {number} v 0 … 1 */
  setVolume(ch, v) {
    this.settings[ch] = Math.max(0, Math.min(1, v));
    this.apply();
    this.save();
  }

  /** Lautstärke-Stufe weiterschalten (Einstellungen). @param {Channel} ch */
  cycleVolume(ch) {
    const steps = A.volumeSteps;
    const i = steps.findIndex((s) => s >= this.settings[ch] - 0.001);
    this.setVolume(ch, steps[(i + 1) % steps.length]);
    return this.settings[ch];
  }

  /** @param {boolean} [on] */
  toggleMute(on = !this.settings.muted) {
    this.settings.muted = on;
    this.apply();
    this.save();
    return on;
  }

  toggleHaptics() {
    this.settings.haptics = !this.settings.haptics;
    this.save();
    return this.settings.haptics;
  }

  /** Kanal-Knoten (Musik hängt sich hier an). @param {Channel} ch */
  channel(ch) {
    return this.channels?.[ch] ?? null;
  }

  /**
   * Eine Stimme für einen Effekt reservieren. null = still (noch gesperrt,
   * stumm, zusammengefasst oder zu viele Stimmen).
   * @param {string} name Sound (zum Zusammenfassen)
   * @param {{channel?: 'sfx' | 'ui', pan?: number}} [o]
   * @returns {Voice | null}
   */
  voice(name, o = {}) {
    const ctx = this.ctx;
    const ch = o.channel ?? 'sfx';
    if (!ctx || !this.channels || this.settings.muted || this.settings[ch] <= 0) return null;
    const nowMs = this.now();
    const last = this.lastPlayed.get(name);
    if (last !== undefined && nowMs - last < A.mergeMs) { this.stats.merged++; return null; }
    const t = ctx.currentTime;
    const list = this.active[ch].filter((end) => end > t);
    this.active[ch] = list;
    if (list.length >= (ch === 'ui' ? A.maxUiVoices : A.maxVoices)) { this.stats.dropped++; return null; }
    this.lastPlayed.set(name, nowMs);
    this.stats.played++;
    const input = ctx.createGain();
    let tail = /** @type {AudioNode} */ (input);
    const pan = o.pan ?? 0;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      input.connect(p);
      tail = p;
    }
    tail.connect(this.channels[ch]);
    const slot = list.length;
    list.push(t + 0.05);
    return {
      ctx, out: input, t,
      end: (seconds) => {
        list[slot] = t + seconds;
        // Knoten nach dem Ende abhängen (sonst sammelt der Graph Leichen)
        const h = setTimeout(() => { try { input.disconnect(); tail.disconnect(); } catch { /* schon weg */ } }, (seconds + 0.2) * 1000);
        /** @type {any} */ (h)?.unref?.();
      },
    };
  }
}

/** @returns {BaseAudioContext | null} */
function defaultContext() {
  const w = /** @type {any} */ (globalThis);
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

/** Der Motor des Spiels. */
export const AUDIO = new AudioEngine();
