/**
 * Bausteine für synthetisierte Töne (Prompt 23): Oszillator mit Hüllkurve
 * und Tonhöhen-Rampe, gefiltertes Rauschen, Vibrato. Alles mit Web Audio,
 * keine Dateien – 16-Bit-Stil aus Rechteck, Dreieck, Sägezahn und Rauschen.
 * Zeiten in Sekunden ab voice.t, Frequenzen in Hz.
 */
import { CONFIG } from '../config.js';

/** @typedef {import('./engine.js').Voice} Voice */
/**
 * @typedef {object} FilterSpec
 * @property {BiquadFilterType} type @property {number} freq @property {number} [to] Ziel-Frequenz
 * @property {number} [q]
 */
/**
 * @typedef {object} ToneSpec
 * @property {OscillatorType} [type] @property {number} freq @property {number} [to] Ziel-Frequenz (Rampe)
 * @property {number} [at] Start (s nach voice.t) @property {number} dur Länge (s)
 * @property {number} [gain] Spitze (0 … 1) @property {number} [attack] s
 * @property {number} [detune] Cent @property {FilterSpec} [filter]
 * @property {{rate: number, depth: number}} [vibrato] Hz, Cent
 */

/** Zufällige Tonhöhen-Variation (Faktor um 1). @param {number} [amount] */
export function vary(amount = CONFIG.audio.pitchVariation) {
  return 1 + (Math.random() * 2 - 1) * amount;
}

/** MIDI-Note → Hz. @param {number} n */
export function hz(n) {
  return 440 * 2 ** ((n - 69) / 12);
}

/** @type {WeakMap<BaseAudioContext, AudioBuffer>} */
const NOISE = new WeakMap();

/** 1 s weisses Rauschen (einmal pro Context). @param {BaseAudioContext} ctx */
function noiseBuffer(ctx) {
  let b = NOISE.get(ctx);
  if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  NOISE.set(ctx, b);
  return b;
}

/**
 * Hüllkurve: schnell hoch, exponentiell aus.
 * @param {AudioParam} p @param {number} t0 @param {number} peak @param {number} attack @param {number} dur
 */
export function envelope(p, t0, peak, attack, dur) {
  p.setValueAtTime(0.0001, t0);
  p.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
  p.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.005, dur));
}

/**
 * Filter einfügen (oder durchreichen).
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {FilterSpec | undefined} f @param {number} t0 @param {number} dur
 * @returns {AudioNode} Eingang
 */
function filterInto(ctx, dest, f, t0, dur) {
  if (!f) return dest;
  const bq = ctx.createBiquadFilter();
  bq.type = f.type;
  bq.frequency.setValueAtTime(f.freq, t0);
  if (f.to) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f.to), t0 + dur);
  if (f.q !== undefined) bq.Q.value = f.q;
  bq.connect(dest);
  return bq;
}

/**
 * Ein Ton.
 * @param {Voice} v @param {ToneSpec} s
 * @param {AudioNode} [dest] Ziel (Standard: v.out)
 * @returns {number} Ende (s nach voice.t)
 */
export function tone(v, s, dest = v.out) {
  const { ctx } = v;
  const t0 = v.t + (s.at ?? 0);
  const osc = ctx.createOscillator();
  osc.type = s.type ?? 'square';
  osc.frequency.setValueAtTime(s.freq, t0);
  if (s.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, s.to), t0 + s.dur);
  if (s.detune) osc.detune.value = s.detune;
  if (s.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = s.vibrato.rate;
    depth.gain.value = s.vibrato.depth;
    lfo.connect(depth).connect(osc.detune);
    lfo.start(t0);
    lfo.stop(t0 + s.dur + 0.05);
  }
  const g = ctx.createGain();
  envelope(g.gain, t0, s.gain ?? 0.3, s.attack ?? 0.005, s.dur);
  osc.connect(g).connect(filterInto(ctx, dest, s.filter, t0, s.dur));
  osc.start(t0);
  osc.stop(t0 + s.dur + 0.05);
  return (s.at ?? 0) + s.dur;
}

/**
 * Gefiltertes Rauschen.
 * @param {Voice} v
 * @param {{at?: number, dur: number, gain?: number, attack?: number, filter?: FilterSpec}} s
 * @param {AudioNode} [dest]
 * @returns {number} Ende
 */
export function noise(v, s, dest = v.out) {
  const { ctx } = v;
  const t0 = v.t + (s.at ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const g = ctx.createGain();
  envelope(g.gain, t0, s.gain ?? 0.3, s.attack ?? 0.003, s.dur);
  src.connect(g).connect(filterInto(ctx, dest, s.filter, t0, s.dur));
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + s.dur + 0.05);
  return (s.at ?? 0) + s.dur;
}

/**
 * Mehrere Töne nacheinander (Arpeggio).
 * @param {Voice} v @param {number[]} freqs @param {number} step s je Ton @param {Omit<ToneSpec, 'freq'>} s
 * @returns {number} Ende
 */
export function arp(v, freqs, step, s) {
  let end = 0;
  freqs.forEach((f, i) => { end = tone(v, { ...s, freq: f, at: (s.at ?? 0) + i * step }); });
  return end;
}
