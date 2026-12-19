/**
 * Alle Soundeffekte (Prompt 23): UI-Sounds hier, Kampf-Sounds in
 * sfx-battle.js. Jeder Sound ist eine Funktion (voice, p, opt) → Länge (s);
 * p ist eine kleine zufällige Tonhöhen-Variation. playSfx() holt die
 * Stimme beim Motor (Begrenzung, Zusammenfassen, Stereo) und spielt.
 */
import { AUDIO } from './engine.js';
import { arp, hz, noise, tone, vary } from './synth.js';
import * as B from './sfx-battle.js';

/** @typedef {import('./engine.js').Voice} Voice */

/** Tippen. @param {Voice} v @param {number} p */
export function tap(v, p) {
  return tone(v, { type: 'square', freq: 1250 * p, to: 900 * p, dur: 0.035, gain: 0.12, filter: { type: 'lowpass', freq: 3500 } });
}

/** Kaufen: Münz-Klimpern. @param {Voice} v @param {number} p */
export function buy(v, p) {
  tone(v, { type: 'square', freq: 1976 * p, dur: 0.07, gain: 0.1, filter: { type: 'lowpass', freq: 5000 } });
  tone(v, { type: 'square', freq: 2637 * p, at: 0.06, dur: 0.22, gain: 0.1, filter: { type: 'lowpass', freq: 6000 } });
  tone(v, { type: 'triangle', freq: 3951 * p, at: 0.07, dur: 0.18, gain: 0.05 });
  return 0.3;
}

/**
 * Upgrade: aufsteigendes Arpeggio, ab Stufe 5 länger und mit Glanz.
 * @param {Voice} v @param {number} p @param {{level?: number}} [opt]
 */
export function upgrade(v, p, opt = {}) {
  const top = (opt.level ?? 2) >= 5;
  const notes = top ? [60, 64, 67, 72, 76, 79, 84] : [60, 64, 67, 72];
  const step = top ? 0.07 : 0.06;
  let end = arp(v, notes.map((n) => hz(n + 7) * p), step, { type: 'square', dur: 0.14, gain: 0.1, filter: { type: 'lowpass', freq: 4000 } });
  if (top) {
    end = tone(v, { type: 'triangle', freq: hz(91) * p, at: end - 0.05, dur: 0.9, gain: 0.08, vibrato: { rate: 7, depth: 25 } });
    noise(v, { at: 0.3, dur: 0.8, gain: 0.05, attack: 0.3, filter: { type: 'highpass', freq: 7000 } });
  }
  return end;
}

/** Fehler: dumpfer Doppelton. @param {Voice} v @param {number} p */
export function error(v, p) {
  tone(v, { type: 'square', freq: 155 * p, dur: 0.1, gain: 0.2, filter: { type: 'lowpass', freq: 700 } });
  return tone(v, { type: 'square', freq: 130 * p, at: 0.13, dur: 0.16, gain: 0.2, filter: { type: 'lowpass', freq: 600 } });
}

/** Bereit. @param {Voice} v @param {number} p */
export function ready(v, p) {
  tone(v, { type: 'triangle', freq: hz(79) * p, dur: 0.1, gain: 0.2 });
  return tone(v, { type: 'triangle', freq: hz(86) * p, at: 0.09, dur: 0.22, gain: 0.2 });
}

/** Countdown-Tick (hoch = letzte Sekunden). @param {Voice} v @param {number} _p @param {{high?: boolean}} [opt] */
export function countdown(v, _p, opt = {}) {
  return tone(v, { type: 'square', freq: opt.high ? 1320 : 880, dur: 0.05, gain: 0.12 });
}

/** Stern n (1-2-3 aufsteigend). @param {Voice} v @param {number} _p @param {{n?: number}} [opt] */
export function star(v, _p, opt = {}) {
  const n = Math.max(1, Math.min(3, opt.n ?? 1));
  const base = [72, 76, 79][n - 1];
  tone(v, { type: 'square', freq: hz(base), dur: 0.18, gain: 0.12, filter: { type: 'lowpass', freq: 5000 } });
  tone(v, { type: 'triangle', freq: hz(base + 12), at: 0.04, dur: 0.35, gain: 0.08 });
  return tone(v, { type: 'sine', freq: hz(base + 24), at: 0.08, dur: 0.3, gain: 0.04 * n });
}

/** Leben verloren: tiefer Gong + Zerbrechen. @param {Voice} v @param {number} p */
export function lifeLost(v, p) {
  const f = 68 * p;
  tone(v, { type: 'sine', freq: f, dur: 2.2, gain: 0.5, attack: 0.01 });
  tone(v, { type: 'sine', freq: f * 2.76, dur: 1.4, gain: 0.18 });
  tone(v, { type: 'sine', freq: f * 5.4, dur: 0.8, gain: 0.08 });
  noise(v, { at: 0.18, dur: 0.4, gain: 0.3, filter: { type: 'highpass', freq: 2200 } });
  for (let i = 0; i < 5; i++) tone(v, { type: 'triangle', freq: 2000 + Math.random() * 2500, at: 0.2 + i * 0.04, dur: 0.12, gain: 0.05 });
  return 2.2;
}

/** Sieg-Fanfare. @param {Voice} v @param {number} _p */
export function victory(v, _p) {
  const lead = [[72, 0, 0.12], [72, 0.15, 0.12], [72, 0.3, 0.12], [79, 0.45, 0.5], [76, 1.0, 0.15], [79, 1.2, 0.15], [84, 1.4, 1.0]];
  for (const [n, at, d] of lead) {
    tone(v, { type: 'square', freq: hz(n), at, dur: d + 0.08, gain: 0.12, filter: { type: 'lowpass', freq: 4500 } });
    tone(v, { type: 'sawtooth', freq: hz(n - 5), at, dur: d + 0.08, gain: 0.05, filter: { type: 'lowpass', freq: 2500 } });
  }
  tone(v, { type: 'triangle', freq: hz(48), at: 0.45, dur: 0.5, gain: 0.25 });
  tone(v, { type: 'triangle', freq: hz(48), at: 1.4, dur: 1.0, gain: 0.25 });
  return 2.5;
}

/** Niederlage: langsam absteigend, dann tiefer Ton. @param {Voice} v @param {number} _p */
export function defeat(v, _p) {
  [67, 66, 65, 64].forEach((n, i) => tone(v, { type: 'sawtooth', freq: hz(n), at: i * 0.35, dur: 0.4, gain: 0.1, filter: { type: 'lowpass', freq: 1500 } }));
  tone(v, { type: 'triangle', freq: hz(40), at: 1.4, dur: 1.4, gain: 0.35 });
  return tone(v, { type: 'sawtooth', freq: hz(52), at: 1.4, dur: 1.4, gain: 0.06, filter: { type: 'lowpass', freq: 800 } });
}

/**
 * Münze kommt an (Beute-Flug): kurzes helles Pling, jede weitere Münze
 * einer Reihe einen Halbton höher (opt.step).
 * @param {Voice} v @param {number} p @param {{step?: number}} [opt]
 */
export function coin(v, p, opt = {}) {
  const n = 84 + Math.min(12, opt.step ?? 0);
  tone(v, { type: 'triangle', freq: hz(n) * p, dur: 0.09, gain: 0.07 });
  tone(v, { type: 'sine', freq: hz(n + 7) * p, at: 0.03, dur: 0.12, gain: 0.05 });
  return 0.16;
}

/**
 * Alle Sounds mit Kanal und Namen (für den Sound-Test).
 * @type {Record<string, {fn: (v: Voice, p: number, opt?: any) => number, ch: 'sfx' | 'ui', label: string}>}
 */
export const SFX = {
  tap: { fn: tap, ch: 'ui', label: 'Tippen' },
  buy: { fn: buy, ch: 'ui', label: 'Kaufen' },
  upgrade: { fn: upgrade, ch: 'ui', label: 'Upgrade' },
  error: { fn: error, ch: 'ui', label: 'Fehler' },
  ready: { fn: ready, ch: 'ui', label: 'Bereit' },
  countdown: { fn: countdown, ch: 'ui', label: 'Countdown' },
  star: { fn: star, ch: 'ui', label: 'Stern' },
  lifeLost: { fn: lifeLost, ch: 'ui', label: 'Leben weg' },
  victory: { fn: victory, ch: 'ui', label: 'Sieg' },
  defeat: { fn: defeat, ch: 'ui', label: 'Niederlage' },
  coin: { fn: coin, ch: 'ui', label: 'Münze' },
  deploy: { fn: B.deploy, ch: 'sfx', label: 'Absetzen' },
  swordHit: { fn: B.swordHit, ch: 'sfx', label: 'Schwert' },
  bowString: { fn: B.bowString, ch: 'sfx', label: 'Bogen' },
  arrowHit: { fn: B.arrowHit, ch: 'sfx', label: 'Pfeil trifft' },
  cannon: { fn: B.cannon, ch: 'sfx', label: 'Kanone' },
  mortar: { fn: B.mortar, ch: 'sfx', label: 'Mörser' },
  ballista: { fn: B.ballista, ch: 'sfx', label: 'Ballista' },
  rocket: { fn: B.rocket, ch: 'sfx', label: 'Rakete' },
  flame: { fn: B.flame, ch: 'sfx', label: 'Flamme' },
  lightning: { fn: B.lightning, ch: 'sfx', label: 'Blitz' },
  explosion: { fn: B.explosion, ch: 'sfx', label: 'Explosion' },
  wallBreak: { fn: B.wallBreak, ch: 'sfx', label: 'Mauer bricht' },
  buildingDestroyed: { fn: B.buildingDestroyed, ch: 'sfx', label: 'Gebäude weg' },
  heal: { fn: B.heal, ch: 'sfx', label: 'Heilen' },
  golemCrumble: { fn: B.golemCrumble, ch: 'sfx', label: 'Golem zerfällt' },
  spring: { fn: B.spring, ch: 'sfx', label: 'Federfalle' },
  bomb: { fn: B.bomb, ch: 'sfx', label: 'Bombe' },
  airMine: { fn: B.airMine, ch: 'sfx', label: 'Luftmine' },
};

/**
 * Sound spielen.
 * @param {string} name Schlüssel in SFX
 * @param {{pan?: number, key?: string, [k: string]: any}} [opt] pan −1 … 1; key: eigener Schlüssel zum Zusammenfassen
 * @param {import('./engine.js').AudioEngine} [engine]
 * @returns {boolean} gespielt?
 */
export function playSfx(name, opt = {}, engine = AUDIO) {
  const s = SFX[name];
  if (!s) return false;
  const v = engine.voice(opt.key ?? name, { channel: s.ch, pan: opt.pan });
  if (!v) return false;
  v.end(s.fn(v, vary(), opt));
  return true;
}
