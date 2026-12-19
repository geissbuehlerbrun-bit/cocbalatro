/**
 * Die Musikstücke (Prompt 23) als Notendaten für den Sequencer (music.js).
 * Kein Zufall: jedes Stück wird aus Melodie-Zeilen, Akkordfolge und festen
 * Mustern (Laute, Bass, Trommeln) gebaut und läuft nahtlos im Kreis.
 *
 *   dorf     Bauphase, 90 BPM, D-Mixolydisch, Laute + Flöte (32 Takte ≈ 85 s)
 *   titel    Dorf-Thema mit voller Besetzung (Flächen, leise Trommeln)
 *   raid     Kampf, 140 BPM, treibend, Trommeln (40 Takte ≈ 69 s)
 *   blutmond dunkle Moll-Variante von Raid (ab Ante 4)
 *
 * Notenzeilen: ein Wort pro Schritt; «D5», «F#4», «Bb3» = Note, «.» = die
 * vorige Note klingt weiter, «-» = Pause, «|» = nur zur Lesbarkeit.
 */
import { CONFIG } from '../config.js';

/** @typedef {{s: number, i: string, n: number, l: number, v: number}} NoteEvent Schritt, Instrument, MIDI, Länge (Schritte), Stärke 0 … 1 */
/** @typedef {{name: string, bpm: number, stepsPerBeat: number, steps: number, events: NoteEvent[]}} Track */

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** «F#4» → MIDI. @param {string} name */
export function midi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Note «${name}»?`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PC[/** @type {keyof typeof PC} */ (m[1])] + acc;
}

/**
 * Notenzeile → Ereignisse.
 * @param {string} line @param {number} start erster Schritt @param {number} unit Schritte pro Wort
 * @param {string} inst @param {number} vel
 * @returns {NoteEvent[]}
 */
export function parseLine(line, start, unit, inst, vel) {
  /** @type {NoteEvent[]} */
  const out = [];
  let step = start;
  /** @type {NoteEvent | null} */
  let last = null;
  for (const w of line.split(/\s+/).filter((x) => x && x !== '|')) {
    if (w === '.') { if (last) last.l += unit; } else if (w === '-') { last = null; } else {
      last = { s: step, i: inst, n: midi(w), l: unit, v: vel };
      out.push(last);
    }
    step += unit;
  }
  return out;
}

/** Akkord: Grundton-Name + «m» für Moll, z. B. «Bm». @param {string} c @returns {[number, number, number]} */
function triad(c, octave = 3) {
  const minor = c.endsWith('m');
  const root = midi(`${minor ? c.slice(0, -1) : c}${octave}`);
  return [root, root + (minor ? 3 : 4), root + 7];
}

// ─────────────────────────────── Dorf ───────────────────────────────
const DORF_A = [
  'D5 . . E5 F#5 . A5 .', 'G5 . F#5 E5 D5 . . -', 'C5 . . D5 E5 . G5 .', 'D5 . B4 . G4 . . -',
  'A4 . D5 . F#5 . E5 D5', 'E5 . C5 . G4 . A4 B4', 'C5 . E5 . A4 . C#5 E5', 'D5 . . . . . - -',
];
const DORF_A2 = [...DORF_A.slice(0, 6), 'C5 B4 A4 G4 A4 . C#5 .', 'D5 . A4 . D5 . . -'];
const DORF_B = [
  'B4 . D5 . G5 . F#5 G5', 'A5 . G5 . D5 . B4 .', 'A4 . D5 . F#5 . A5 .', 'F#5 . E5 . D5 . . -',
  'E5 . G5 . C6 . B5 A5', 'G5 . E5 . C5 . . -', 'A4 . C#5 . E5 . G5 .', 'F#5 . E5 . C#5 . A4 .',
];
const DORF_CH_A = ['D', 'D', 'C', 'G', 'D', 'C', 'A', 'D'];
const DORF_CH_B = ['G', 'G', 'D', 'D', 'C', 'C', 'A', 'A'];

/** @param {boolean} full Titel-Fassung (volle Besetzung) @returns {Track} */
function buildDorf(full) {
  const bar = 8; // Achtel
  const sections = [[DORF_A, DORF_CH_A], [DORF_A2, DORF_CH_A], [DORF_B, DORF_CH_B], [DORF_A, DORF_CH_A]];
  /** @type {NoteEvent[]} */
  const ev = [];
  let b = 0;
  for (const [mel, chords] of sections) {
    mel.forEach((line, k) => {
      const s0 = (b + k) * bar;
      ev.push(...parseLine(line, s0, 1, 'flute', 0.55));
      if (full) ev.push(...parseLine(line, s0, 1, 'lead', 0.12).map((e) => ({ ...e, n: e.n - 12 })));
      const [r, t, f] = triad(chords[k]);
      // Laute: gezupftes Arpeggio
      [r, f, r + 12, t + 12, f + 12, r + 12, f, t].forEach((n, j) => ev.push({ s: s0 + j, i: 'lute', n, l: 2, v: j === 0 ? 0.45 : 0.32 }));
      ev.push({ s: s0, i: 'bass', n: r - 12, l: 3, v: 0.5 }, { s: s0 + 4, i: 'bass', n: f - 12, l: 3, v: 0.4 });
      if (full) {
        for (const n of [r, t, f]) ev.push({ s: s0, i: 'pad', n: n + 12, l: bar, v: 0.18 });
        ev.push({ s: s0, i: 'kick', n: 36, l: 1, v: 0.4 }, { s: s0 + 4, i: 'tom', n: 45, l: 1, v: 0.25 });
        for (let j = 1; j < bar; j += 2) ev.push({ s: s0 + j, i: 'hat', n: 0, l: 1, v: 0.12 });
      }
    });
    b += mel.length;
  }
  return { name: full ? 'titel' : 'dorf', bpm: CONFIG.audio.bpm.dorf, stepsPerBeat: 2, steps: b * bar, events: ev };
}

// ─────────────────────────────── Raid ───────────────────────────────
const RAID_A = [
  'A4 . D5 . F#5 . E5 D5', 'E5 . . . C5 . G4 .', 'B4 . D5 . G5 . F#5 E5', 'C#5 . E5 . A5 . . -',
  'A5 . F#5 . D5 . A4 .', 'G4 . C5 . E5 . G5 .', 'F#5 . G5 . D5 . B4 .', 'A4 . C#5 . E5 . . -',
];
const RAID_B = [
  'B4 . . D5 F#5 . B5 .', 'B5 . A5 . G5 . D5 .', 'F#5 . . E5 D5 . A4 .', 'C#5 . E5 . A5 . G5 .',
  'F#5 . B5 . F#5 . D5 .', 'G5 . . . D5 . B4 .', 'C#5 . E5 . A5 . . .', 'A5 . G5 . F#5 . E5 .',
];
const RAID_CH_A = ['D', 'C', 'G', 'A', 'D', 'C', 'G', 'A'];
const RAID_CH_B = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'A', 'A'];
const BREAK_CH = ['Bm', 'G', 'D', 'A'];

/**
 * Trommeln für einen Takt (16 Sechzehntel).
 * @param {NoteEvent[]} ev @param {number} s0 @param {'intro' | 'full' | 'half'} kind @param {boolean} fill Wirbel am Ende
 */
function drums(ev, s0, kind, fill) {
  const kicks = kind === 'half' ? [0, 8] : [0, 6, 8, 11];
  for (const k of kicks) ev.push({ s: s0 + k, i: 'kick', n: 36, l: 1, v: 0.8 });
  if (kind !== 'intro') for (const k of kind === 'half' ? [8] : [4, 12]) ev.push({ s: s0 + k, i: 'snare', n: 38, l: 1, v: 0.6 });
  for (let j = 0; j < 16; j += 2) ev.push({ s: s0 + j, i: 'hat', n: 0, l: 1, v: j % 4 === 0 ? 0.22 : 0.14 });
  if (fill) [12, 13, 14, 15].forEach((j, k) => ev.push({ s: s0 + j, i: 'tom', n: 50 - k * 3, l: 1, v: 0.5 }));
}

/** @returns {Track} */
function buildRaid() {
  const bar = 16;
  /** @type {NoteEvent[]} */
  const ev = [];
  let b = 0;
  // Intro: 4 Takte, erst Trommeln, dann Bass
  for (let k = 0; k < 4; k++) {
    drums(ev, b * bar, k < 2 ? 'intro' : 'full', k === 3);
    if (k >= 2) for (let j = 0; j < 16; j += 2) ev.push({ s: b * bar + j, i: 'bass', n: midi('D2') + (j % 8 === 6 ? 12 : 0), l: 2, v: 0.55 });
    b++;
  }
  /** @param {string[]} mel @param {string[]} chords */
  const section = (mel, chords) => {
    mel.forEach((line, k) => {
      const s0 = (b + k) * bar;
      ev.push(...parseLine(line, s0, 2, 'lead', 0.4));
      const [r, , f] = triad(chords[k], 2);
      for (let j = 0; j < 16; j += 2) ev.push({ s: s0 + j, i: 'bass', n: r + (j % 8 === 6 ? 12 : 0), l: 2, v: 0.55 });
      ev.push({ s: s0, i: 'pad', n: r + 24, l: 8, v: 0.1 }, { s: s0 + 8, i: 'pad', n: f + 24, l: 8, v: 0.1 });
      drums(ev, s0, 'full', k === mel.length - 1);
    });
    b += mel.length;
  };
  section(RAID_A, RAID_CH_A);
  section(RAID_B, RAID_CH_B);
  section(RAID_A, RAID_CH_A);
  // Pause: halbes Tempo, gezupfte Sechzehntel
  BREAK_CH.forEach((c, k) => {
    const s0 = (b + k) * bar;
    const [r, t, f] = triad(c, 4);
    for (let j = 0; j < 16; j++) ev.push({ s: s0 + j, i: 'lute', n: [r, t, f, t][j % 4] + (j >= 8 ? 12 : 0), l: 1, v: 0.28 });
    ev.push({ s: s0, i: 'bass', n: r - 24, l: 16, v: 0.5 });
    drums(ev, s0, 'half', k === BREAK_CH.length - 1);
  });
  b += BREAK_CH.length;
  section(RAID_B, RAID_CH_B);
  return { name: 'raid', bpm: CONFIG.audio.bpm.raid, stepsPerBeat: 4, steps: b * bar, events: ev };
}

/** Dur-Töne von D → D-Moll (F# → F, C# → C, B → Bb). @param {number} n */
function toMinor(n) {
  const pc = ((n - 2) % 12 + 12) % 12; // relativ zu D
  return pc === 4 || pc === 9 || pc === 11 ? n - 1 : n;
}

/** Blutmond: Raid in Moll, dunkler (Sägezahn-Lead, Bordun, weniger Becken). @param {Track} raid @returns {Track} */
function buildBlutmond(raid) {
  /** @type {NoteEvent[]} */
  const ev = [];
  for (const e of raid.events) {
    if (e.i === 'hat' && e.v < 0.2) continue;
    if (e.i === 'kick' || e.i === 'snare' || e.i === 'hat' || e.i === 'tom') { ev.push(e); continue; }
    ev.push({ ...e, i: e.i === 'lead' ? 'dark' : e.i, n: toMinor(e.n) - (e.i === 'bass' ? 0 : 12 * Number(e.i === 'pad')) });
  }
  for (let s = 0; s < raid.steps; s += 64) ev.push({ s, i: 'drone', n: midi('D2'), l: 64, v: 0.25 });
  return { ...raid, name: 'blutmond', events: ev };
}

const RAID = buildRaid();

/** Alle Stücke. @type {Record<string, Track>} */
export const TRACKS = {
  dorf: buildDorf(false),
  titel: buildDorf(true),
  raid: RAID,
  blutmond: buildBlutmond(RAID),
};

/** Länge eines Durchlaufs in Sekunden. @param {Track} t @param {number} [tempo] Faktor */
export function trackSeconds(t, tempo = 1) {
  return (t.steps * 60) / (t.bpm * t.stepsPerBeat * tempo);
}
