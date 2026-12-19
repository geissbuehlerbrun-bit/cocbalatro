/**
 * Kleine Pixel-Symbole für Knöpfe (Hammer, Schwert, Kolben, Häkchen …),
 * per Code aus Bitmaps. «o» = Kontur, Buchstaben = Farben aus PALETTE.
 */
import { drawBitmap } from './pixel-ui.js';

const PALETTE = Object.freeze({
  o: '#120c08', w: '#8a5a2b', W: '#c08a4a', m: '#b8c0c8', M: '#ffffff', g: '#4fbf5a', G: '#a8f0a0',
  r: '#e8453c', R: '#ffb0a8', b: '#9b7bff', B: '#d8c8ff', y: '#ffd23f', s: '#6a5a4a',
});

/** @type {Record<string, string[]>} */
export const ICONS = Object.freeze({
  hammer: [
    '.oooooo...', 'ommMmmmo..', 'ommmmmmo..', '.ooowooo..', '...owo....', '...owo....',
    '...owo....', '...owo....', '...oWo....', '....o.....'],
  sword: [
    '........oo', '.......omo', '......omo.', '.....omo..', '.o..omo...', '.ooomo....',
    '..owo.....', '.owoo.....', 'owo.o.....', 'oo........'],
  flask: [
    '...oooo...', '...omMo...', '...omMo...', '..omMMmo..', '.omMmmmmo.', 'obbbbbbbbo',
    'obBbbbbbbo', 'obbbbbBbbo', '.obbbbbbo.', '..oooooo..'],
  check: [
    '.........o', '........og', '.......ogo', 'o.....ogo.', 'go...ogo..', 'ogo.ogo...',
    '.ogogo....', '..ogo.....', '...o......'],
  cross: [
    'oo.....oo', 'oro...oro', '.oro.oro.', '..orooo..', '...oro...', '..orooo..',
    '.oro.oro.', 'oro...oro', 'oo.....oo'],
  undo: [
    '..o.......', '.oyoooo...', 'oyyyyyyo..', '.oyoooyo..', '..o...oyo.', '......oyo.',
    '......oyo.', '..ooooyo..', '..oyyyo...', '..oooo....'],
  layout: [
    'oooooooooo', 'oyyoMMMMMo', 'oyyoMMMMMo', 'oooooooooo', 'oMMMoyyyyo', 'oMMMoyyyyo',
    'oooooooooo'],
  minus: ['ooooooo', 'oMMMMMo', 'ooooooo'],
  info: ['.ooo.', '.oMo.', '.ooo.', 'oMMo.', '.oMo.', '.oMo.', 'oMMMo', 'ooooo'],
});

/**
 * Symbol zentriert zeichnen.
 * @param {CanvasRenderingContext2D} ctx
 * @param {keyof typeof ICONS} name
 * @param {number} cx @param {number} cy @param {number} s Pixelgrösse
 */
export function drawIcon(ctx, name, cx, cy, s) {
  const rows = ICONS[name];
  drawBitmap(ctx, rows, cx - (rows[0].length * s) / 2, cy - (rows.length * s) / 2, s, PALETTE);
}
