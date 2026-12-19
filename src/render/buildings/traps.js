/**
 * Fallen (Prompt 13): nur für den Besitzer sichtbar, als dezente Markierung.
 * Beim Auslösen eine kurze Animation (Live-Effekt aus den Kampf-Ereignissen):
 *   Bombe: Zündfunke, dann Explosion · Federfalle: Brett klappt hoch ·
 *   Luftmine: Blitz in der Luft
 */
import { MAT } from '../palette.js';

/** @typedef {import('./index.js').ArtDef} ArtDef */

/** Dauer der Auslöse-Animationen in ms. */
export const TRAP_FX_MS = Object.freeze({ fuse: 600, bombe: 550, federfalle: 700, luftmine: 500 });

/** @type {Record<string, ArtDef>} */
export const TRAPS = {
  bombe: {
    top: 16,
    height: () => 4,
    draw(k, L) {
      k.ellipse(0, 1, 6, 3, 'rgba(60, 40, 20, 0.6)');
      k.ellipse(0, -2, 3, 3, L >= 4 ? MAT.darkMetal[2] : '#2b2b30');
      k.px(-1, -4, '#8a8a96');
      k.line(1, -5, 3, -8, MAT.rope[1]);
      k.px(3, -8, L >= 5 ? MAT.gold[0] : '#ff6a2a');
    },
  },
  federfalle: {
    top: 14,
    height: () => 3,
    draw(k, L) {
      const t = L >= 4 ? MAT.woodDark : MAT.wood;
      k.poly([[-9, 0], [0, -4.5], [9, 0], [0, 4.5]], t[1]);
      k.line(-9, 0, 0, 4.5, t[3]);
      k.line(0, 4.5, 9, 0, t[3]);
      for (let i = -5; i <= 5; i += 5) k.line(i - 2, i / 2 - 1, i + 2, i / 2 + 1, t[2]);
      k.px(0, 0, L >= 5 ? MAT.gold[1] : MAT.metal[1]);
    },
  },
  luftmine: {
    top: 22,
    height: () => 14,
    draw(k, L) {
      k.line(0, 0, 0, -10, MAT.woodDark[1]);
      const c = L >= 5 ? MAT.gold : MAT.roofRed;
      k.ellipse(0, -12, 3, 3, c[1]);
      k.rect(0, -14, 3, 4, c[2]);
      for (const [x, y] of [[0, -16], [-4, -12], [4, -12], [0, -8]]) k.px(x, y, MAT.metal[0]);
    },
  },
};

/**
 * Auslöse-Animation einer Falle (Welt-Koordinaten, Kunst-Pixel).
 * @param {CanvasRenderingContext2D} ctx
 * @param {'bombe' | 'federfalle' | 'luftmine'} type
 * @param {'fuse' | 'explode' | 'spring'} phase
 * @param {number} x @param {number} y Bodenpunkt der Falle
 * @param {number} age ms seit dem Ereignis
 * @param {number} [r] Wirkradius in Kunst-Pixeln (Bombe)
 */
export function drawTrapFx(ctx, type, phase, x, y, age, r = 24) {
  x = Math.round(x);
  y = Math.round(y);
  if (type === 'bombe' && phase === 'fuse') {
    // Bombe taucht auf, Zündschnur glimmt
    ctx.fillStyle = '#2b2b30';
    ctx.fillRect(x - 3, y - 5, 6, 5);
    ctx.fillStyle = Math.floor(age / 80) % 2 ? '#fff1a8' : '#ff6a2a';
    ctx.fillRect(x + 2, y - 8, 2, 2);
    return;
  }
  if (type === 'bombe') {
    const k = Math.min(1, age / TRAP_FX_MS.bombe);
    const rr = r * (0.4 + 0.6 * k);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = k < 0.3 ? '#fff1a8' : '#ffb347';
    ctx.beginPath();
    ctx.ellipse(x, y, rr, rr / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2662e';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.fillRect(Math.round(x + Math.cos(a) * rr * 0.9), Math.round(y + Math.sin(a) * rr * 0.45 - k * 8), 2, 2);
    }
    ctx.globalAlpha = 1;
    return;
  }
  if (type === 'federfalle') {
    // Brett klappt hoch (Höhe wächst schnell, fällt langsam zurück)
    const k = Math.min(1, age / TRAP_FX_MS.federfalle);
    const lift = Math.sin(Math.min(1, k * 2.5) * Math.PI / 2) * (1 - Math.max(0, k - 0.6) * 2.5) * 16;
    ctx.fillStyle = MAT.wood[2];
    ctx.beginPath();
    ctx.moveTo(x - 9, y);
    ctx.lineTo(x + 9, y);
    ctx.lineTo(x + 9 - lift * 0.3, y - lift);
    ctx.lineTo(x - 9 - lift * 0.3, y - lift);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = MAT.wood[0];
    ctx.fillRect(Math.round(x - 9 - lift * 0.3), Math.round(y - lift), 18, 1);
    ctx.fillStyle = MAT.metal[1];
    for (let i = 0; i < 3; i++) ctx.fillRect(x - 1, Math.round(y - (lift * i) / 3), 2, 1);
    return;
  }
  // Luftmine: Blitz in der Luft
  const k = Math.min(1, age / TRAP_FX_MS.luftmine);
  const h = 18;
  ctx.globalAlpha = 1 - k;
  ctx.fillStyle = '#ffffff';
  const s = Math.round(3 + k * 10);
  ctx.fillRect(x - s, y - h, 2 * s, 1);
  ctx.fillRect(x, y - h - s, 1, 2 * s);
  ctx.fillStyle = '#ffd060';
  ctx.beginPath();
  ctx.arc(x, y - h, 2 + k * 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
