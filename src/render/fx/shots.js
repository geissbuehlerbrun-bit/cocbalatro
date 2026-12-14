/**
 * Geschosse (Prompt 14): Pfeil, Kanonenkugel (kleiner Bogen), Mörserkugel
 * (hoher Bogen mit Schatten am Einschlagpunkt), Ballista-Bolzen, Rakete
 * der Luftabwehr (mit Rauchspur), Katapult-Stein, Magier-Feuerball, Bombe
 * des Ballons. Flug in Logik-Ticks, interpoliert mit alpha.
 */
import { MAT } from '../palette.js';
import { fieldToIso } from '../iso.js';
import { puff } from './bursts.js';

/** @typedef {import('./particles.js').ParticlePool} ParticlePool */
/** @typedef {'arrow'|'ball'|'mortar'|'bolt'|'rocket'|'stone'|'fireball'|'bomb'} ShotKind */

/**
 * @typedef {object} Shot
 * @property {ShotKind} kind
 * @property {{x: number, y: number, h: number}} from Feld + Höhe
 * @property {{x: number, y: number, h: number}} to Feld + Höhe (folgt targetId, solange bekannt)
 * @property {number | null} targetId Truppe, der das Geschoss folgt
 * @property {number} t0 @property {number} t1 Abschuss- und Einschlag-Tick
 * @property {number} arc Bogenhöhe
 * @property {((s: Shot) => void) | null} land nur Grafik: was beim Aufschlag passiert
 * @property {number} trailAt letzte Rauchspur (ms)
 */

/** Bogenhöhe und Grösse je Art. */
export const SHOT_STYLE = Object.freeze({
  arrow: { arc: 6 }, ball: { arc: 12 }, mortar: { arc: 80 }, bolt: { arc: 5 }, rocket: { arc: 8 },
  stone: { arc: 45 }, fireball: { arc: 8 }, bomb: { arc: 0 },
});

/**
 * Feld-Position und Höhe bei Fortschritt k (0..1).
 * @param {Shot} s @param {number} k
 */
export function shotPoint(s, k) {
  const x = s.from.x + (s.to.x - s.from.x) * k;
  const y = s.from.y + (s.to.y - s.from.y) * k;
  const h = s.from.h + (s.to.h - s.from.h) * k + Math.sin(Math.PI * k) * s.arc;
  return { x, y, h };
}

/**
 * Fortschritt des Geschosses (0..1) zur Zeit now (Tick + alpha).
 * @param {Shot} s @param {number} now
 */
export function shotProgress(s, now) {
  return Math.min(1, Math.max(0, (now - s.t0) / Math.max(0.5, s.t1 - s.t0)));
}

/**
 * Geschoss zeichnen (Welt-Koordinaten).
 * @param {CanvasRenderingContext2D} ctx @param {Shot} s @param {number} now @param {ParticlePool} pool
 * @param {number} ms Echtzeit (für die Rauchspur)
 */
export function drawShot(ctx, s, now, pool, ms) {
  const k = shotProgress(s, now);
  const a = shotPoint(s, k);
  const b = shotPoint(s, Math.max(0, k - 0.06));
  const p = fieldToIso(a.x, a.y, a.h);
  const q = fieldToIso(b.x, b.y, b.h);
  let dx = p.x - q.x;
  let dy = p.y - q.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  if (s.kind === 'mortar' || s.kind === 'stone') {
    // Schatten am Einschlagpunkt wächst, je näher die Kugel kommt
    const g = fieldToIso(s.to.x, s.to.y);
    const r = Math.round(2 + k * 5);
    ctx.fillStyle = `rgba(20, 12, 4, ${0.15 + k * 0.3})`;
    ctx.fillRect(Math.round(g.x - r), Math.round(g.y - r / 2), 2 * r, Math.max(1, r));
    ctx.fillRect(Math.round(g.x - r * 0.7), Math.round(g.y - r * 0.7), Math.round(r * 1.4), Math.round(r * 1.4));
  }
  switch (s.kind) {
    case 'arrow':
    case 'bolt': {
      const n = s.kind === 'bolt' ? 7 : 4;
      ctx.fillStyle = s.kind === 'bolt' ? MAT.woodDark[1] : MAT.wood[2];
      for (let i = 1; i < n; i++) ctx.fillRect(Math.round(x - dx * i), Math.round(y - dy * i), 1, 1);
      ctx.fillStyle = s.kind === 'bolt' ? MAT.metal[0] : '#e9e6dc';
      ctx.fillRect(x, y, 1, 1);
      if (s.kind === 'bolt') ctx.fillRect(Math.round(x - dx), Math.round(y - dy), 1, 1);
      ctx.fillStyle = '#f3ecd6';
      ctx.fillRect(Math.round(x - dx * n), Math.round(y - dy * n), 1, 1);
      break;
    }
    case 'ball':
    case 'mortar':
    case 'stone':
    case 'bomb': {
      const r = s.kind === 'ball' ? 1 : s.kind === 'bomb' ? 1 : 2;
      const c = s.kind === 'stone' ? MAT.fieldstone : ['#5a5a62', '#3c3c44', '#2a2a30', '#18181c'];
      ctx.fillStyle = '#1e140c';
      ctx.fillRect(x - r - 1, y - r, 2 * r + 2, 2 * r);
      ctx.fillRect(x - r, y - r - 1, 2 * r, 2 * r + 2);
      ctx.fillStyle = c[1];
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.fillStyle = c[0];
      ctx.fillRect(x - r, y - r, 1, 1);
      if (s.kind === 'bomb' || s.kind === 'mortar') {
        ctx.fillStyle = ms % 200 < 100 ? MAT.fire[0] : MAT.fire[2];
        ctx.fillRect(x, y - r - 2, 1, 1);
      }
      break;
    }
    case 'rocket': {
      ctx.fillStyle = MAT.metal[1];
      for (let i = 0; i < 4; i++) ctx.fillRect(Math.round(x - dx * i), Math.round(y - dy * i), 1, 1);
      ctx.fillStyle = '#e0453d';
      ctx.fillRect(x, y, 1, 1);
      ctx.fillStyle = ms % 120 < 60 ? MAT.fire[0] : MAT.fire[1];
      ctx.fillRect(Math.round(x - dx * 4), Math.round(y - dy * 4), 2, 2);
      if (ms - s.trailAt > 30) {
        s.trailAt = ms;
        const w = fieldToIso(a.x, a.y);
        puff(pool, w.x - dx * 5, w.y, a.h - dy * 5);
      }
      break;
    }
    case 'fireball': {
      ctx.fillStyle = MAT.fire[2];
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = MAT.fire[1];
      ctx.fillRect(x - 2, y - 1, 4, 2);
      ctx.fillRect(x - 1, y - 2, 2, 4);
      ctx.fillStyle = MAT.fire[0];
      ctx.fillRect(x - 1, y - 1, 2, 2);
      if (ms - s.trailAt > 40) {
        s.trailAt = ms;
        const w = fieldToIso(a.x, a.y);
        pool.spawn({ kind: 0, x: w.x - dx * 3, y: w.y, z: a.h, vz: 6, life: 260, size: 2, grow: -4,
          color: MAT.fire[1], color2: MAT.fire[2] });
      }
      break;
    }
    default:
      break;
  }
}
