/**
 * Platzhalter-Grafik für die Iso-Ansicht (Prompt 12): Gebäude als farbige
 * Iso-Quader in Gebäudegrösse, Truppen als farbige Kugeln. Die richtigen
 * Grafiken kommen später (Prompt 13/14) und ersetzen nur diese Datei.
 *
 * Alles wird über den Sprite-Cache einmal gezeichnet; Licht kommt von
 * oben links (Oberseite hell, rechte Seite dunkel), Schatten weich nach
 * unten rechts.
 */
import { CONFIG } from '../config.js';
import { TILE_H, TILE_W } from './iso.js';

/** Grundfarbe je Kategorie bzw. Typ (warm). */
const COLORS = Object.freeze({
  defense: '#c4553f', wall: '#9c8a6a', trap: '#d9b84a', main: '#c99a5b', economy: '#d7b45a', other: '#a3825c',
  rathaus: '#d58a3c', kaserne: '#b0683f', armeelager: '#8f7a4a', labor: '#7e8fb0',
  goldmine: '#e0b84a', energiegenerator: '#5fb0c8', goldlager: '#e7c45a', energiespeicher: '#6cc0d8',
  kanone: '#7d7f86', bogenturm: '#a9743f', moerser: '#6f6a5f', luftabwehr: '#5c8fbf',
  flammenwerfer: '#d0603a', blitzturm: '#8e7cd6', ballista: '#8c5f3a',
  kobold_rathaus: '#8d6f3f', kobold_goldlager: '#c9a548', kobold_energiespeicher: '#5aa3b5', kobold_huette: '#8a6b47',
});
/** Höhe des Quaders je Kategorie (Kunst-Pixel). */
const HEIGHTS = Object.freeze({ defense: 18, wall: 9, trap: 1, main: 22, economy: 14, other: 12 });
export const TROOP_COLORS = Object.freeze({
  krieger: '#f2d16b', bogenschuetze: '#f29bd0', pluenderer: '#f5a25d', sprengmeister: '#ff6a3d',
  schildtraeger: '#9ad0ff', katapult: '#c9a27e', magier: '#b38cff', bombenballon: '#ff9f9f',
  heiler: '#ffffff', greif: '#7fe3d0', steingolem: '#9b9b9b', miniGolem: '#bdbdbd',
});
/** Flughöhe für Lufttruppen (Kunst-Pixel). */
export const AIR_HEIGHT = 18;
/** Rand für Schatten rechts/unten im Sprite. */
const PAD = 10;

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

/** @param {string} type */
export function buildingColor(type) {
  const def = CONFIG.buildings[type];
  return COLORS[type] ?? COLORS[def.category] ?? '#999';
}

/** @param {string} type */
export function buildingHeight(type) {
  const def = CONFIG.buildings[type];
  const base = HEIGHTS[def.category] ?? 14;
  return type === 'rathaus' || type === 'kobold_rathaus' ? base + 8 : base;
}

/**
 * Masse des Gebäude-Sprites: Breite, Höhe und Anker (hintere Ecke der
 * Grundfläche) in Kunst-Pixeln.
 * @param {string} type
 */
export function buildingSpriteSize(type) {
  const size = CONFIG.buildings[type].size;
  const height = buildingHeight(type);
  return {
    w: size * TILE_W + PAD,
    h: size * TILE_H + height + PAD,
    ax: size * (TILE_W / 2),
    ay: height,
  };
}

/**
 * Zeichenfunktion für einen Gebäude-Quader (für den Sprite-Cache).
 * @param {string} type
 * @param {number} level
 * @param {boolean} ruin zerstört: nur Trümmer
 * @returns {(ctx: CanvasRenderingContext2D) => void}
 */
export function drawBuildingFn(type, level, ruin) {
  return (ctx) => {
    const size = CONFIG.buildings[type].size;
    const { ax, ay } = buildingSpriteSize(type);
    const hw = size * (TILE_W / 2);
    const hh = size * (TILE_H / 2);
    const H = ruin ? 2 : buildingHeight(type);
    const base = buildingColor(type);
    // Bodenpunkte der Grundfläche (hinten, rechts, vorne, links)
    const back = { x: ax, y: ay };
    const right = { x: ax + hw, y: ay + hh };
    const front = { x: ax, y: ay + 2 * hh };
    const left = { x: ax - hw, y: ay + hh };
    // weicher Schatten nach rechts unten
    const g = ctx.createRadialGradient(front.x + 4, front.y - hh + 3, 2, front.x + 4, front.y - hh + 3, hw + 6);
    g.addColorStop(0, 'rgba(25, 15, 5, 0.38)');
    g.addColorStop(1, 'rgba(25, 15, 5, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(front.x + 4, front.y - hh + 3, hw + 6, hh + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (ruin) {
      ctx.fillStyle = '#4b3f33';
      poly(ctx, [back, right, front, left], 0);
      ctx.fillStyle = '#7a6a58';
      for (let i = 0; i < size * 3; i++) {
        const t = (i * 37) % 17;
        ctx.fillRect(Math.round(left.x + 4 + ((i * 11) % (2 * hw - 8))), Math.round(back.y + 3 + t % (2 * hh - 4)), 2, 2);
      }
      return;
    }
    // Seiten und Deckel
    ctx.fillStyle = shade(base, 82);
    poly(ctx, [left, front, { x: front.x, y: front.y - H }, { x: left.x, y: left.y - H }], 0);
    ctx.fillStyle = shade(base, 62);
    poly(ctx, [front, right, { x: right.x, y: right.y - H }, { x: front.x, y: front.y - H }], 0);
    ctx.fillStyle = shade(base, 112);
    poly(ctx, [back, right, front, left], H);
    // Kanten-Licht (Pixel-Linie oben links) und Stufen-Punkte
    ctx.strokeStyle = shade(base, 145);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y - H);
    ctx.lineTo(back.x, back.y - H);
    ctx.lineTo(right.x, right.y - H);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.85)';
    for (let i = 0; i < Math.min(level, 5); i++) {
      ctx.fillRect(Math.round(front.x - 2 * Math.min(level, 5) + i * 4), Math.round(front.y - H - hh + 1), 2, 2);
    }
  };
}

/**
 * Gefülltes Polygon, um h nach oben versetzt.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{x: number, y: number}>} pts
 * @param {number} h
 */
function poly(ctx, pts, h) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y - h) : ctx.lineTo(p.x, p.y - h)));
  ctx.closePath();
  ctx.fill();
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
