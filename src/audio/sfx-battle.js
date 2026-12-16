/**
 * Kampf-Sounds (Prompt 23), alle per Synthese. Jede Funktion bekommt eine
 * Stimme (voice) und einen Tonhöhen-Faktor p (kleine zufällige Variation)
 * und gibt ihre Länge in Sekunden zurück. Zusätzliche Werte (Mörser-
 * Flugzeit, Mauer-Material, Explosionsgrösse) kommen über opt.
 */
import { noise, tone } from './synth.js';

/** @typedef {import('./engine.js').Voice} Voice */

/** Absetzen: Portal-Zischen. @param {Voice} v @param {number} p */
export function deploy(v, p) {
  noise(v, { dur: 0.35, gain: 0.22, attack: 0.04, filter: { type: 'bandpass', freq: 700 * p, to: 3200 * p, q: 3 } });
  return tone(v, { type: 'sine', freq: 900 * p, to: 260 * p, dur: 0.3, gain: 0.12 });
}

/** Schwert-Hieb: Luftzug + metallischer Klang. @param {Voice} v @param {number} p */
export function swordHit(v, p) {
  noise(v, { dur: 0.08, gain: 0.25, filter: { type: 'highpass', freq: 2500 * p } });
  tone(v, { type: 'square', freq: 1900 * p, to: 1100 * p, dur: 0.07, gain: 0.08, at: 0.02, filter: { type: 'bandpass', freq: 2200, q: 6 } });
  return 0.12;
}

/** Bogen-Sehne. @param {Voice} v @param {number} p */
export function bowString(v, p) {
  noise(v, { dur: 0.02, gain: 0.15, filter: { type: 'highpass', freq: 3000 } });
  return tone(v, { type: 'triangle', freq: 260 * p, to: 190 * p, dur: 0.14, gain: 0.25, vibrato: { rate: 40, depth: 40 } });
}

/** Pfeil-Einschlag: kurzer dumpfer Treffer. @param {Voice} v @param {number} p */
export function arrowHit(v, p) {
  noise(v, { dur: 0.05, gain: 0.25, filter: { type: 'bandpass', freq: 1400 * p, q: 2 } });
  return tone(v, { type: 'square', freq: 320 * p, to: 140 * p, dur: 0.05, gain: 0.08, filter: { type: 'lowpass', freq: 900 } });
}

/** Kanonenschuss. @param {Voice} v @param {number} p */
export function cannon(v, p) {
  tone(v, { type: 'sine', freq: 140 * p, to: 38, dur: 0.35, gain: 0.6 });
  noise(v, { dur: 0.3, gain: 0.35, filter: { type: 'lowpass', freq: 1800 * p, to: 200 } });
  return 0.4;
}

/**
 * Mörser: dumpfer Abschuss, dann Pfeifen beim Fallen.
 * @param {Voice} v @param {number} p @param {{flight?: number}} [opt] Flugzeit (s)
 */
export function mortar(v, p, opt = {}) {
  const flight = Math.max(0.6, Math.min(2.5, opt.flight ?? 1.2));
  tone(v, { type: 'sine', freq: 95 * p, to: 45, dur: 0.3, gain: 0.55 });
  noise(v, { dur: 0.25, gain: 0.25, filter: { type: 'lowpass', freq: 700 } });
  const fall = flight * 0.55;
  return tone(v, { type: 'sine', freq: 2100 * p, to: 700 * p, at: flight - fall, dur: fall, gain: 0.07, attack: fall * 0.6 });
}

/** Ballista: Sehne + Wumms. @param {Voice} v @param {number} p */
export function ballista(v, p) {
  tone(v, { type: 'sawtooth', freq: 120 * p, to: 80 * p, dur: 0.12, gain: 0.2, filter: { type: 'lowpass', freq: 1400 } });
  tone(v, { type: 'sine', freq: 90 * p, to: 40, dur: 0.3, gain: 0.5, at: 0.05 });
  noise(v, { dur: 0.12, gain: 0.18, at: 0.04, filter: { type: 'lowpass', freq: 900 } });
  return 0.36;
}

/** Luftabwehr-Rakete: zischender Aufstieg. @param {Voice} v @param {number} p */
export function rocket(v, p) {
  noise(v, { dur: 0.45, gain: 0.25, attack: 0.02, filter: { type: 'bandpass', freq: 500 * p, to: 4200 * p, q: 2 } });
  return tone(v, { type: 'sawtooth', freq: 200 * p, to: 1200 * p, dur: 0.4, gain: 0.06, filter: { type: 'lowpass', freq: 2500 } });
}

/** Flammenwerfer: gefiltertes Rauschen. @param {Voice} v @param {number} p */
export function flame(v, p) {
  noise(v, { dur: 0.45, gain: 0.3, attack: 0.05, filter: { type: 'lowpass', freq: 1300 * p, to: 600 } });
  return noise(v, { dur: 0.4, gain: 0.1, attack: 0.05, filter: { type: 'bandpass', freq: 300 * p, q: 1 } });
}

/** Blitz: Knistern + Zisch. @param {Voice} v @param {number} p */
export function lightning(v, p) {
  for (let i = 0; i < 6; i++) {
    noise(v, { at: i * 0.035 + Math.random() * 0.02, dur: 0.025, gain: 0.3, filter: { type: 'highpass', freq: 2500 + Math.random() * 3000 } });
  }
  tone(v, { type: 'sawtooth', freq: 3200 * p, to: 180, dur: 0.22, gain: 0.08 });
  return 0.28;
}

/**
 * Explosion, klein oder gross.
 * @param {Voice} v @param {number} p @param {{big?: boolean}} [opt]
 */
export function explosion(v, p, opt = {}) {
  const big = Boolean(opt.big);
  const dur = big ? 1.1 : 0.45;
  noise(v, { dur, gain: big ? 0.6 : 0.4, filter: { type: 'lowpass', freq: (big ? 2600 : 3200) * p, to: big ? 120 : 300 } });
  tone(v, { type: 'sine', freq: (big ? 75 : 110) * p, to: 28, dur: dur * 0.8, gain: big ? 0.7 : 0.4 });
  if (big) noise(v, { at: 0.08, dur: 0.5, gain: 0.25, filter: { type: 'bandpass', freq: 400, q: 0.7 } });
  return dur;
}

/**
 * Mauer bricht: Holz knackt, Stein kracht, Gold klingt.
 * @param {Voice} v @param {number} p @param {{material?: 'holz' | 'stein' | 'gold'}} [opt]
 */
export function wallBreak(v, p, opt = {}) {
  const m = opt.material ?? 'stein';
  if (m === 'holz') {
    for (let i = 0; i < 3; i++) noise(v, { at: i * 0.05, dur: 0.04, gain: 0.3, filter: { type: 'bandpass', freq: (900 + i * 250) * p, q: 4 } });
    return tone(v, { type: 'triangle', freq: 320 * p, to: 180, dur: 0.15, gain: 0.15 });
  }
  if (m === 'gold') {
    tone(v, { type: 'triangle', freq: 1760 * p, dur: 0.6, gain: 0.15 });
    tone(v, { type: 'sine', freq: 2637 * p, dur: 0.5, gain: 0.1, at: 0.01 });
    tone(v, { type: 'sine', freq: 3951 * p, dur: 0.35, gain: 0.06, at: 0.02 });
    noise(v, { dur: 0.15, gain: 0.2, filter: { type: 'highpass', freq: 3000 } });
    return 0.6;
  }
  noise(v, { dur: 0.35, gain: 0.45, filter: { type: 'lowpass', freq: 1600 * p, to: 300 } });
  for (let i = 0; i < 4; i++) noise(v, { at: 0.05 + i * 0.06, dur: 0.05, gain: 0.15, filter: { type: 'bandpass', freq: 600 + Math.random() * 900, q: 3 } });
  tone(v, { type: 'sine', freq: 90 * p, to: 50, dur: 0.25, gain: 0.3 });
  return 0.4;
}

/** Gebäude zerstört: Grollen und Krachen. @param {Voice} v @param {number} p */
export function buildingDestroyed(v, p) {
  noise(v, { dur: 0.9, gain: 0.4, attack: 0.02, filter: { type: 'lowpass', freq: 500 * p, to: 120 } });
  noise(v, { dur: 0.2, gain: 0.3, filter: { type: 'highpass', freq: 1800 } });
  tone(v, { type: 'triangle', freq: 70 * p, to: 35, dur: 0.8, gain: 0.35 });
  return 0.9;
}

/** Heilen: Glitzern. @param {Voice} v @param {number} p */
export function heal(v, p) {
  [1568, 1976, 2349, 3136].forEach((f, i) => tone(v, { type: 'sine', freq: f * p, at: i * 0.05, dur: 0.22, gain: 0.07 }));
  return 0.4;
}

/** Steingolem zerfällt: Bröckeln. @param {Voice} v @param {number} p */
export function golemCrumble(v, p) {
  for (let i = 0; i < 7; i++) {
    noise(v, { at: i * 0.07 + Math.random() * 0.03, dur: 0.08, gain: 0.25, filter: { type: 'lowpass', freq: 700 + Math.random() * 900 } });
  }
  tone(v, { type: 'triangle', freq: 110 * p, to: 40, dur: 0.6, gain: 0.3 });
  return 0.65;
}

/** Federfalle: Boing. @param {Voice} v @param {number} p */
export function spring(v, p) {
  return tone(v, { type: 'sine', freq: 160 * p, to: 640 * p, dur: 0.4, gain: 0.35, vibrato: { rate: 16, depth: 260 } });
}

/** Bombe: Klick + Knall. @param {Voice} v @param {number} p */
export function bomb(v, p) {
  tone(v, { type: 'square', freq: 1500, dur: 0.02, gain: 0.08 });
  explosion(v, p, { big: false });
  return 0.5;
}

/** Luftmine: hoher Pfiff + Knall in der Luft. @param {Voice} v @param {number} p */
export function airMine(v, p) {
  tone(v, { type: 'sine', freq: 1200 * p, to: 2400 * p, dur: 0.12, gain: 0.1 });
  noise(v, { at: 0.1, dur: 0.35, gain: 0.35, filter: { type: 'bandpass', freq: 1400 * p, to: 400, q: 1 } });
  tone(v, { type: 'sine', freq: 160 * p, to: 50, dur: 0.3, at: 0.1, gain: 0.3 });
  return 0.45;
}
