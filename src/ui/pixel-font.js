/**
 * Schrift der Spiel-Oberfläche. Grafikqualität «Sparsam»: Pixel-Schrift
 * «Press Start 2P» (SIL OFL 1.1, LICENSES/OFL-PressStart2P.txt). HD-Grafik
 * (Mittel/Hoch): runde, klare Schrift «Fredoka» (SIL OFL 1.1,
 * LICENSES/OFL-Fredoka.txt). Beide lokal aus assets/fonts/. Bis eine Schrift
 * geladen ist, wird eine Ersatzschrift benutzt.
 * Grössen sind in «Pixel-Schrift-Einheiten» angegeben; die HD-Schrift wird
 * so vergrössert, dass sie gleich hoch wirkt (sie ist schmaler).
 */
import { isHd } from '../render/art-res.js';

const FAMILY = 'PressStart2P';
const FALLBACK = 'ui-monospace, monospace';
const HD_FAMILY = 'Fredoka';
const HD_FALLBACK = 'system-ui, sans-serif';
/** HD-Schrift: Vergrösserung gegenüber der Pixel-Schrift (gleiche Grossbuchstaben-Höhe) */
const HD_SCALE = 1.4;
let loaded = false;

/** Startet das Laden (einmal; ohne DOM, z. B. in Node-Tests, nichts tun). */
export function loadPixelFont() {
  if (loaded || typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  loaded = true;
  const faces = [new FontFace(FAMILY, 'url(assets/fonts/press-start-2p-latin.woff2)'),
    new FontFace(HD_FAMILY, 'url(assets/fonts/fredoka-600-latin.woff2)', { weight: '600' })];
  for (const face of faces) face.load().then((f) => document.fonts.add(f)).catch(() => { /* Ersatzschrift bleibt */ });
}

/**
 * CSS-Schriftangabe.
 * @param {number} size in Spieleinheiten
 * @returns {string}
 */
export function pixelFont(size) {
  if (isHd()) return `600 ${Math.round(size * HD_SCALE * 2) / 2}px ${HD_FAMILY}, ${HD_FALLBACK}`;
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
  if (isHd()) {
    // Weiche, runde Kontur plus leichter Schatten nach unten
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, size * 0.42);
    ctx.strokeStyle = o.outline ?? '#120c08';
    ctx.strokeText(text, x, y + size * 0.14);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = o.color ?? '#f3e2c0';
    ctx.fillText(text, x, y);
    return;
  }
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
