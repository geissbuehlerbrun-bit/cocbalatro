/**
 * Pixel-Schrift für die Kampf-Oberfläche: «Press Start 2P» (SIL OFL 1.1,
 * Lizenz in LICENSES/OFL-PressStart2P.txt), lokal aus assets/fonts/.
 * Bis die Schrift geladen ist, wird eine Monospace-Ersatzschrift benutzt.
 * Die Schrift ist auf ein 8er-Raster gebaut; Grössen als Vielfache von 4.
 */

const FAMILY = 'PressStart2P';
const FALLBACK = 'ui-monospace, monospace';
let loaded = false;

/** Startet das Laden (einmal; ohne DOM, z. B. in Node-Tests, nichts tun). */
export function loadPixelFont() {
  if (loaded || typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  loaded = true;
  const face = new FontFace(FAMILY, 'url(assets/fonts/press-start-2p-latin.woff2)');
  face.load().then((f) => document.fonts.add(f)).catch(() => { /* Ersatzschrift bleibt */ });
}

/**
 * CSS-Schriftangabe.
 * @param {number} size in Spieleinheiten
 * @returns {string}
 */
export function pixelFont(size) {
  return `${size}px ${FAMILY}, ${FALLBACK}`;
}

/**
 * Text mit 1px-Kontur (lesbar auf jedem Untergrund).
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {{size?: number, color?: string, outline?: string, align?: CanvasTextAlign,
 *   baseline?: CanvasTextBaseline}} [o]
 */
export function pixelText(ctx, text, x, y, o = {}) {
  text = glyphs(text);
  const size = o.size ?? 8;
  ctx.font = pixelFont(size);
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'middle';
  const d = Math.max(1, Math.round(size / 8));
  ctx.fillStyle = o.outline ?? '#120c08';
  for (const [dx, dy] of [[-d, 0], [d, 0], [0, -d], [0, d], [d, d]]) ctx.fillText(text, x + dx, y + dy);
  ctx.fillStyle = o.color ?? '#f3e2c0';
  ctx.fillText(text, x, y);
}

/**
 * Breite eines Texts in der Pixel-Schrift.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} size
 */
export function pixelWidth(ctx, text, size) {
  ctx.font = pixelFont(size);
  return ctx.measureText(glyphs(text)).width;
}

/**
 * Zeichen, die Press Start 2P nicht kennt, durch ähnliche ersetzen.
 * @param {string} text
 */
function glyphs(text) {
  return text.replace(/→/g, '>').replace(/−/g, '-');
}
