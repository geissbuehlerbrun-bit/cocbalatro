/**
 * Platzhalter-Grafik für Truppen (Prompt 12): farbige Kugeln. Die Gebäude
 * haben seit Prompt 13 echte Pixel-Art (src/render/buildings/); die Truppen
 * folgen später und ersetzen nur diese Datei.
 */
import { CONFIG } from '../config.js';

export const TROOP_COLORS = Object.freeze({
  krieger: '#f2d16b', bogenschuetze: '#f29bd0', pluenderer: '#f5a25d', sprengmeister: '#ff6a3d',
  schildtraeger: '#9ad0ff', katapult: '#c9a27e', magier: '#b38cff', bombenballon: '#ff9f9f',
  heiler: '#ffffff', greif: '#7fe3d0', steingolem: '#9b9b9b', miniGolem: '#bdbdbd',
});
/** Flughöhe für Lufttruppen (Kunst-Pixel). */
export const AIR_HEIGHT = 18;

/**
 * Farbe heller/dunkler (Faktor in Prozent).
 * @param {string} hex '#rrggbb'
 * @param {number} pct z. B. 120 = 20 % heller
 */
export function shade(hex, pct) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round((v * pct) / 100))));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Radius einer Truppe in Kunst-Pixeln (nach Plätzen). @param {string} type */
export function troopRadius(type) {
  const slots = CONFIG.troops[type]?.slots ?? 1;
  return slots >= 10 ? 8 : slots >= 4 ? 6 : slots >= 2 ? 5 : 4;
}

/**
 * Zeichenfunktion für eine Truppen-Kugel (für den Sprite-Cache).
 * @param {string} type
 * @returns {(ctx: CanvasRenderingContext2D, w: number, h: number) => void}
 */
export function drawTroopFn(type) {
  return (ctx, w, h) => {
    const r = troopRadius(type);
    const color = TROOP_COLORS[type] ?? '#ffffff';
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = shade(color.length === 7 ? color : '#ffffff', 55);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(Math.round(cx - r / 2), Math.round(cy - r / 2), 2, 2);
  };
}
