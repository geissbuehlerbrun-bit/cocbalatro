/**
 * Farbpalette der Pixel-Art (Prompt 13). Jedes Material hat genau 4 Töne:
 *   [0] Oberseite (am hellsten) · [1] linke Fläche (hell)
 *   [2] rechte Fläche (dunkel)  · [3] Schatten/Fugen (am dunkelsten)
 * Licht kommt von oben links. Dazu ein gemeinsamer dunkler Umriss.
 *
 * Gold ist im ganzen Spiel gelb, Energie blau-violett.
 */

/** @typedef {readonly [string, string, string, string]} Tones */

/** @type {Readonly<Record<string, Tones>>} */
export const MAT = Object.freeze({
  wood: ['#d09a5c', '#b07a42', '#8a5a2e', '#5e3a1c'],
  woodDark: ['#9a6a3c', '#7e5430', '#603c20', '#402512'],
  rope: ['#e2cf98', '#c9b276', '#a48d55', '#76633a'],
  canvas: ['#efe2c2', '#d9c9a2', '#b5a27a', '#8a7955'],
  stone: ['#c8c3b6', '#a9a395', '#858073', '#5e5a50'],
  fieldstone: ['#b9b6ac', '#9c988c', '#7b776c', '#57544b'],
  basalt: ['#6a6772', '#55525c', '#403e47', '#2b2a31'],
  metal: ['#c9ced6', '#a3aab5', '#7c8390', '#545a66'],
  darkMetal: ['#6e7480', '#555b66', '#3e434d', '#2a2e35'],
  gold: ['#fff2a8', '#f2c94c', '#cf9a2a', '#8f6214'],
  roofRed: ['#d9694a', '#b94f35', '#923a26', '#632617'],
  roofSlate: ['#7f8fa8', '#65758e', '#4d5b72', '#36404f'],
  grass: ['#93bb57', '#76a141', '#5d8433', '#435f24'],
  dirt: ['#a98457', '#8b6a3e', '#6e5230', '#4f3a21'],
  fur: ['#b59a74', '#957a56', '#73593b', '#4f3d27'],
  bone: ['#f3ecd6', '#ddd3b6', '#b9ad8c', '#8c8263'],
  energy: ['#cbb8ff', '#8f7cf2', '#5c56d6', '#3a2f9a'],
  water: ['#9fd8f0', '#6cb8dc', '#4a90bc', '#2f6690'],
  fire: ['#fff1a8', '#ffb347', '#f2662e', '#b5321c'],
  leaf: ['#6fa04a', '#4f8a3d', '#37672f', '#244a21'],
});

/** Dunkler Umriss (nicht ganz schwarz, warm). */
export const OUTLINE = '#1e140c';
/** Glanzpixel auf Gold und Metall. */
export const SHINE = '#fffdf0';

/** Spielerfarben für Banner: Seite 0 blau, Seite 1 rot, Kobolde giftgrün. */
export const TEAM = Object.freeze({
  blau: ['#7fb4ff', '#3d7be0', '#2a58a8', '#1a3770'],
  rot: ['#ff8a7a', '#e0453d', '#a82e2a', '#701c1a'],
  kobold: ['#c6ff6a', '#8fe03a', '#5fa824', '#3b6e14'],
});

/** @typedef {'blau'|'rot'|'kobold'} TeamColor */

/**
 * Teamfarbe aus der Seite (0 blau, 1 rot) oder 'kobold'.
 * @param {number | 'kobold'} side
 * @returns {TeamColor}
 */
export function teamOf(side) {
  return side === 'kobold' ? 'kobold' : side === 1 ? 'rot' : 'blau';
}

/** Leuchtfarben (Effekte, nicht im Sprite): Energie, Gold, Feuer, Runen, Blitz. */
export const GLOW = Object.freeze({
  energy: 'rgba(150, 120, 255, 0.55)',
  gold: 'rgba(255, 220, 90, 0.5)',
  fire: 'rgba(255, 140, 40, 0.5)',
  rune: 'rgba(120, 230, 255, 0.85)',
  spark: '#e8f4ff',
  smoke: 'rgba(70, 64, 58, 0.5)',
});
