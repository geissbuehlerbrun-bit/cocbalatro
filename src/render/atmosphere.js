/**
 * Atmosphäre der Iso-Ansicht: Vignette und warmer Dunst am Bildrand, einmal
 * pro Ansichtsgrösse in Geräte-Pixeln vorgezeichnet und danach 1:1 kopiert
 * (Prompt 25: kein weiches Hochskalieren pro Bild). Dazu die Farben der
 * Angreifer (teamStyle).
 */
import { makeCanvas } from './sprites.js';

/**
 * Atmosphäre über die Ansicht legen.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, w: number, h: number}} v Ansicht (Spielkoordinaten)
 * @param {{key: string, canvas: any} | null} cache letzter Stand
 * @param {boolean} enabled aus bei Grafik «Sparsam»
 * @returns {{key: string, canvas: any} | null} neuer Stand
 */
export function drawAtmosphere(ctx, v, cache, enabled) {
  let atmosphere = cache;
  if (!enabled) return atmosphere;
  // in Geräte-Pixeln vorgezeichnet: 1:1 kopieren statt weich hochskalieren
  const scale = Math.max(1, Math.min(8, ctx.getTransform().a || 1));
  const key = `${Math.round(v.w)}x${Math.round(v.h)}@${scale}`;
  if (!atmosphere || atmosphere.key !== key) {
    const { canvas, ctx: a } = makeCanvas(v.w * scale, v.h * scale);
    a.scale(scale, scale);
    const g = a.createRadialGradient(v.w / 2, v.h / 2, Math.min(v.w, v.h) * 0.35, v.w / 2, v.h / 2, Math.hypot(v.w, v.h) * 0.6);
    g.addColorStop(0, 'rgba(40, 22, 6, 0)');
    g.addColorStop(1, 'rgba(40, 22, 6, 0.5)');
    a.fillStyle = g;
    a.fillRect(0, 0, v.w, v.h);
    for (const [y0, y1] of [[0, v.h * 0.16], [v.h, v.h * 0.84]]) {
      const haze = a.createLinearGradient(0, y0, 0, y1);
      haze.addColorStop(0, 'rgba(255, 214, 150, 0.2)');
      haze.addColorStop(1, 'rgba(255, 214, 150, 0)');
      a.fillStyle = haze;
      a.fillRect(0, Math.min(y0, y1), v.w, Math.abs(y1 - y0));
    }
    atmosphere = { key, canvas };
  }
  ctx.drawImage(atmosphere.canvas, v.x, v.y, v.w, v.h);
  return atmosphere;
}

/**
 * Farben der Angreifer: Seitenfarbe und (2vs2) heller/dunkler Ring je Spieler.
 * @param {'blau'|'rot'} color @param {number[]} [players]
 * @returns {import('./troops/troop-artist.js').TeamStyle}
 */
export function teamStyle(color, players) {
  return {
    colorOf: () => color,
    ringOf: (team) => {
      if (!players || players.length < 2) return null;
      const i = players.indexOf(team);
      return i < 0 ? null : i === 0 ? 'hell' : 'dunkel';
    },
  };
}
