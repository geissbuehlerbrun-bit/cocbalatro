/**
 * Auflösung der Spielgrafik (HD-Grafik): wie viele echte Pixel pro
 * «Kunst-Pixel» die Sprites bekommen. 1 = klassische Pixel-Art (scharfe
 * Blöcke), 2–3 = HD: dieselben Figuren und Gebäude, aber mit glatten Kanten,
 * weichem Licht und feinem Umriss. Hängt an der Grafikqualität
 * (CONFIG.menus.quality[…].artRes). In Node-Tests bleibt sie 1.
 */

export const ART_RES = { value: 1 };

/** Wird bei jeder Änderung aufgerufen (Caches leeren). @type {Array<() => void>} */
const listeners = [];

/** @param {() => void} fn */
export function onArtResChange(fn) {
  listeners.push(fn);
}

/** @param {number} res 1..4 */
export function setArtRes(res) {
  const v = Math.max(1, Math.min(4, res || 1));
  if (v === ART_RES.value) return;
  ART_RES.value = v;
  for (const fn of listeners) fn();
}

/** @returns {boolean} HD-Grafik an */
export function isHd() {
  return ART_RES.value > 1;
}

/**
 * Bild-Glättung passend zur Grafik setzen (HD glatt, Pixel scharf).
 * @param {CanvasRenderingContext2D} ctx
 */
export function smoothFor(ctx) {
  const hd = ART_RES.value > 1;
  ctx.imageSmoothingEnabled = hd;
  if (hd) ctx.imageSmoothingQuality = 'high';
}
