/**
 * Farben und Zeichenhelfer für die Bedienoberfläche (Platzhalter-Stil).
 */

export const THEME = Object.freeze({
  background: '#1a1410',
  backgroundLight: '#2a2018',
  text: '#f3e2c0',
  textDim: '#a8957a',
  accent: '#e8a33d',
  button: '#3b7d4f',
  buttonDown: '#2c5e3b',
  shadow: 'rgba(0, 0, 0, 0.35)',
  font: 'system-ui, sans-serif',
});

/**
 * Zeichnet ein abgerundetes Feld mit Schatten.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string} color
 */
export function drawPanel(ctx, x, y, w, h, color) {
  const r = Math.min(8, h / 4);
  ctx.fillStyle = THEME.shadow;
  ctx.beginPath();
  ctx.roundRect(x, y + 3, w, h, r);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
