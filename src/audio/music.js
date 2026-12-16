/**
 * Musik (Prompt 23): einfacher Sequencer für die Stücke aus tracks.js.
 * Plant Noten etwas im Voraus (lookahead) auf der Uhr des AudioContext,
 * darum bleibt der Takt auch bei ruckelndem Bild sauber. Jedes Stück läuft
 * nahtlos im Kreis; beim Wechsel wird 1 s überblendet. Im Raid erhöht
 * setTempo() in den letzten 10 s das Tempo um 10 %.
 * Die Instrumente sind kleine Synthesizer (16-Bit-Stil).
 */
import { CONFIG } from '../config.js';
import { AUDIO } from './engine.js';
import { hz, noise, tone } from './synth.js';
import { TRACKS } from './tracks.js';

const A = CONFIG.audio;

/** @typedef {import('./tracks.js').Track} Track */
/** @typedef {import('./tracks.js').NoteEvent} NoteEvent */
/** @typedef {{ctx: BaseAudioContext, out: AudioNode, t: number, end: () => void}} Slot */

/**
 * Instrumente: (Ziel, Startzeit, MIDI, Dauer s, Stärke).
 * @type {Record<string, (v: Slot, n: number, d: number, vel: number) => void>}
 */
export const INSTRUMENTS = {
  lute: (v, n, d, vel) => {
    tone(v, { type: 'triangle', freq: hz(n), dur: Math.min(0.9, d * 1.6), gain: 0.22 * vel });
    tone(v, { type: 'square', freq: hz(n), dur: Math.min(0.25, d), gain: 0.05 * vel, filter: { type: 'lowpass', freq: 1800, to: 600 } });
  },
  flute: (v, n, d, vel) => {
    tone(v, { type: 'sine', freq: hz(n), dur: d * 0.95, gain: 0.25 * vel, attack: 0.05, vibrato: { rate: 5.5, depth: 12 } });
    tone(v, { type: 'triangle', freq: hz(n + 12), dur: d * 0.9, gain: 0.03 * vel, attack: 0.06 });
  },
  lead: (v, n, d, vel) => {
    tone(v, { type: 'square', freq: hz(n), dur: d * 0.92, gain: 0.16 * vel, attack: 0.01, filter: { type: 'lowpass', freq: 3200 }, vibrato: { rate: 6, depth: 8 } });
  },
  dark: (v, n, d, vel) => {
    tone(v, { type: 'sawtooth', freq: hz(n), dur: d * 0.95, gain: 0.16 * vel, attack: 0.02, filter: { type: 'lowpass', freq: 1500, q: 4 } });
    tone(v, { type: 'square', freq: hz(n - 12), dur: d * 0.9, gain: 0.05 * vel, filter: { type: 'lowpass', freq: 800 } });
  },
  bass: (v, n, d, vel) => {
    tone(v, { type: 'triangle', freq: hz(n), dur: d * 0.9, gain: 0.45 * vel });
  },
  pad: (v, n, d, vel) => {
    tone(v, { type: 'sawtooth', freq: hz(n), dur: d, gain: 0.08 * vel, attack: Math.min(0.3, d / 3), detune: 7, filter: { type: 'lowpass', freq: 900 } });
  },
  drone: (v, n, d, vel) => {
    tone(v, { type: 'sawtooth', freq: hz(n), dur: d, gain: 0.12 * vel, attack: 1, filter: { type: 'lowpass', freq: 300, q: 6 } });
  },
  kick: (v, _n, _d, vel) => { tone(v, { type: 'sine', freq: 150, to: 40, dur: 0.18, gain: 0.8 * vel }); },
  snare: (v, _n, _d, vel) => {
    noise(v, { dur: 0.14, gain: 0.45 * vel, filter: { type: 'bandpass', freq: 1800, q: 0.8 } });
    tone(v, { type: 'triangle', freq: 220, to: 160, dur: 0.08, gain: 0.25 * vel });
  },
  hat: (v, _n, _d, vel) => { noise(v, { dur: 0.04, gain: 0.35 * vel, filter: { type: 'highpass', freq: 7000 } }); },
  tom: (v, n, _d, vel) => { tone(v, { type: 'sine', freq: hz(n), to: hz(n) * 0.6, dur: 0.2, gain: 0.6 * vel }); },
};

/** Ein laufendes Stück mit eigenem Lautstärke-Knoten (für das Überblenden). */
class Deck {
  /** @param {Track} track @param {BaseAudioContext} ctx @param {AudioNode} dest @param {number} at Startzeit */
  constructor(track, ctx, dest, at) {
    this.track = track;
    this.gain = ctx.createGain();
    this.gain.connect(dest);
    this.step = 0;
    this.time = at;
    /** @type {NoteEvent[][]} Ereignisse je Schritt */
    this.byStep = Array.from({ length: track.steps }, () => []);
    for (const e of track.events) this.byStep[e.s % track.steps].push(e);
    this.stopAt = Infinity;
  }

  /** Sekunden pro Schritt. @param {number} tempo */
  stepSeconds(tempo) {
    return 60 / (this.track.bpm * this.track.stepsPerBeat * tempo);
  }
}

export class MusicPlayer {
  /** @param {import('./engine.js').AudioEngine} [engine] */
  constructor(engine = AUDIO) {
    this.engine = engine;
    /** @type {Deck[]} */
    this.decks = [];
    /** @type {string | null} gewünschtes Stück */
    this.current = null;
    this.tempo = 1;
    /** @type {ReturnType<typeof setInterval> | null} */
    this.timer = null;
    this.scheduled = 0;
    engine.onUnlock.push(() => { if (this.current) this.start(this.current); });
  }

  /**
   * Stück spielen (überblendet). Vor dem Entsperren wird es gemerkt.
   * @param {keyof typeof TRACKS | string} name
   */
  play(name) {
    if (!TRACKS[name]) return;
    if (this.current === name && this.decks.some((d) => d.track.name === name && d.stopAt === Infinity)) return;
    this.current = name;
    this.tempo = 1;
    this.start(name);
  }

  /** @param {string} name */
  start(name) {
    const ctx = this.engine.ctx;
    const dest = this.engine.channel('music');
    if (!ctx || !dest) return;
    const t = ctx.currentTime;
    const fade = A.fadeSeconds;
    this.fadeOutAll(t);
    const deck = new Deck(TRACKS[name], ctx, dest, t + 0.05);
    deck.gain.gain.setValueAtTime(0.0001, t);
    deck.gain.gain.linearRampToValueAtTime(1, t + fade);
    this.decks.push(deck);
    this.run();
  }

  /** Musik ausblenden und anhalten. */
  stop() {
    this.current = null;
    const ctx = this.engine.ctx;
    if (ctx) this.fadeOutAll(ctx.currentTime);
  }

  /** @param {number} t */
  fadeOutAll(t) {
    for (const d of this.decks) {
      if (d.stopAt !== Infinity) continue;
      d.gain.gain.cancelScheduledValues(t);
      d.gain.gain.setValueAtTime(Math.max(0.0001, d.gain.gain.value), t);
      d.gain.gain.linearRampToValueAtTime(0.0001, t + A.fadeSeconds);
      d.stopAt = t + A.fadeSeconds;
    }
  }

  /** Tempo-Faktor (1 = normal; Raid in den letzten Sekunden 1,1). @param {number} f */
  setTempo(f) {
    this.tempo = f;
  }

  run() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), A.schedulerMs);
    /** @type {any} */ (this.timer)?.unref?.();
  }

  /** Noten bis «jetzt + lookahead» einplanen. */
  tick() {
    const ctx = this.engine.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const horizon = now + A.lookaheadSeconds;
    for (const d of this.decks) {
      const tempo = d.track.name === this.current ? this.tempo : 1;
      while (d.time < horizon && d.time < d.stopAt) {
        const sec = d.stepSeconds(tempo);
        for (const e of d.byStep[d.step]) {
          const slot = { ctx, out: d.gain, t: d.time, end: () => {} };
          INSTRUMENTS[e.i]?.(slot, e.n, e.l * sec, e.v);
          this.scheduled++;
        }
        d.time += sec;
        d.step = (d.step + 1) % d.track.steps;
      }
    }
    for (const d of this.decks.filter((x) => x.stopAt <= now)) d.gain.disconnect();
    this.decks = this.decks.filter((x) => x.stopAt > now);
    if (this.decks.length === 0 && this.timer) { clearInterval(this.timer); this.timer = null; }
  }
}

/** Die Musik des Spiels. */
export const MUSIC = new MusicPlayer();

/**
 * Welches Stück passt zum Kampf? Ab CONFIG.match.bloodMoonFromAnte «Blutmond».
 * @param {number} ante
 */
export function battleTrack(ante) {
  return ante >= CONFIG.match.bloodMoonFromAnte ? 'blutmond' : 'raid';
}

/**
 * Raid-Tempo: in den letzten raidSpeedupLastSeconds +raidSpeedupPct %.
 * @param {number} secondsLeft
 */
export function raidTempo(secondsLeft) {
  return secondsLeft > 0 && secondsLeft <= A.raidSpeedupLastSeconds ? 1 + A.raidSpeedupPct / 100 : 1;
}
