/**
 * Raum-Ansicht der Lobby (Prompt 19): Code gross oben, darunter Blau und
 * Rot mit ihren Plätzen (2vs2: zwei pro Team), Name, Host-Krone und
 * Verbindungspunkt (grün = verbunden, grau = getrennt). Nur Zeichnen und
 * Treffer-Prüfung; die Szene entscheidet, was ein Tipp bewirkt.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { UI, drawHeart, pixelPanel } from './pixel-ui.js';
import { seatsPerSide } from '../net/room.js';

const TEAM = [
  { name: 'Blau', fill: '#1f3a6e', light: '#5d8ee8', text: '#9cc0ff' },
  { name: 'Rot', fill: '#6e1f1f', light: '#e85d5d', text: '#ffb0a8' },
];

/**
 * @typedef {object} RoomHits
 * @property {{side: number, x: number, y: number, w: number, h: number}[]} teams
 * @property {{uid: string, x: number, y: number, w: number, h: number}[]} rows
 */

/**
 * Spieler nach Team und Platz.
 * @param {Record<string, import('../net/room.js').PlayerEntry>} players
 * @param {string} mode
 * @returns {Array<Array<{uid: string, p: import('../net/room.js').PlayerEntry} | null>>}
 */
export function seatTable(players, mode) {
  const seats = seatsPerSide(mode);
  /** @type {Array<Array<{uid: string, p: any} | null>>} */
  const table = [Array(seats).fill(null), Array(seats).fill(null)];
  for (const [uid, p] of Object.entries(players ?? {})) {
    if ((p.side === 0 || p.side === 1) && p.slot !== null && p.slot >= 0 && p.slot < seats) table[p.side][p.slot] = { uid, p };
  }
  return table;
}

/**
 * Zeichnet die Raum-Ansicht.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, w: number, h: number}} box
 * @param {{code: string, meta: any, players: Record<string, any>}} room
 * @param {string} me eigene uid
 * @param {(uid: string) => boolean} isBot
 * @param {number} touch
 * @returns {RoomHits}
 */
export function renderRoom(ctx, box, room, me, isBot, touch) {
  const { meta } = room;
  /** @type {RoomHits} */
  const hits = { teams: [], rows: [] };
  // Kopf: Code, Modus, Leben, Tutorial
  pixelText(ctx, 'Raum', box.x + box.w / 2, box.y + 6, { size: 6, align: 'center', color: UI.dim });
  pixelText(ctx, room.code, box.x + box.w / 2, box.y + 24, { size: 24, align: 'center', color: UI.gold });
  const info = `${meta.mode === '2v2' ? '2 gegen 2' : '1 gegen 1'} · Tutorial ${meta.tutorial}`;
  pixelText(ctx, info, box.x + box.w / 2, box.y + 46, { size: 6, align: 'center', color: UI.dim });
  for (let i = 0; i < CONFIG.match.lives.max; i++) {
    drawHeart(ctx, box.x + box.w / 2 + (i - (CONFIG.match.lives.max - 1) / 2) * 14, box.y + 58, 2, i < meta.lives);
  }
  // Teams
  const top = box.y + 70;
  const gap = 10;
  const cw = (box.w - gap) / 2;
  const table = seatTable(room.players, meta.mode);
  const mySide = room.players[me]?.side;
  const rowH = Math.max(touch, 26);
  table.forEach((seats, side) => {
    const t = TEAM[side];
    const x = box.x + side * (cw + gap);
    const h = 22 + seats.length * (rowH + 4) + 18;
    pixelPanel(ctx, x, top, cw, h, t.fill, t.light);
    pixelText(ctx, t.name, x + cw / 2, top + 12, { size: 8, align: 'center', color: t.text });
    hits.teams.push({ side, x, y: top, w: cw, h });
    seats.forEach((s, slot) => {
      const ry = top + 22 + slot * (rowH + 4);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x + 6, ry, cw - 12, rowH);
      if (!s) {
        pixelText(ctx, 'frei', x + cw / 2, ry + rowH / 2, { size: 6, align: 'center', color: UI.dim });
        return;
      }
      const host = s.uid === meta.hostId;
      drawDot(ctx, x + 16, ry + rowH / 2, s.p.connected);
      const name = s.p.name + (s.uid === me ? ' (du)' : '');
      pixelText(ctx, name, x + 26, ry + rowH / 2, { size: 8, color: s.uid === me ? UI.gold : UI.text });
      if (host) pixelText(ctx, 'Host', x + cw - 10, ry + rowH / 2, { size: 6, align: 'right', color: UI.gold });
      else if (isBot(s.uid)) pixelText(ctx, 'Bot', x + cw - 10, ry + rowH / 2, { size: 6, align: 'right', color: UI.energy });
      hits.rows.push({ uid: s.uid, x: x + 6, y: ry, w: cw - 12, h: rowH });
    });
    const hint = mySide === side ? 'dein Team' : 'antippen zum Wechseln';
    pixelText(ctx, hint, x + cw / 2, top + h - 9, { size: 6, align: 'center', color: mySide === side ? t.text : UI.dim });
  });
  return hits;
}

/**
 * Verbindungspunkt. @param {CanvasRenderingContext2D} ctx
 * @param {number} cx @param {number} cy @param {boolean} on
 */
function drawDot(ctx, cx, cy, on) {
  ctx.fillStyle = UI.ink;
  ctx.fillRect(cx - 4, cy - 4, 8, 8);
  ctx.fillStyle = on ? UI.green : '#6a6058';
  ctx.fillRect(cx - 3, cy - 3, 6, 6);
  if (on) {
    ctx.fillStyle = '#8fe39a';
    ctx.fillRect(cx - 2, cy - 2, 2, 2);
  }
}

/**
 * Was liegt unter dem Finger? Bot-Zeile vor Team.
 * @param {RoomHits | null} hits @param {number} x @param {number} y
 * @returns {{kind: 'row', uid: string} | {kind: 'team', side: number} | null}
 */
export function hitRoom(hits, x, y) {
  if (!hits) return null;
  const inside = (/** @type {{x: number, y: number, w: number, h: number}} */ r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const row = hits.rows.find(inside);
  if (row) return { kind: 'row', uid: row.uid };
  const team = hits.teams.find(inside);
  return team ? { kind: 'team', side: team.side } : null;
}

/**
 * Code teilen: System-Teilen-Menü, sonst in die Zwischenablage.
 * @param {string} code @param {{show: (text: string, error?: boolean) => void}} toasts
 */
export async function shareCode(code, toasts) {
  const loc = globalThis.location;
  const url = loc ? `${loc.origin}${loc.pathname}?raum=${code}` : '';
  const text = `Komm in meinen Kobold-Raid-Raum! Code: ${code}`;
  const nav = /** @type {any} */ (globalThis.navigator);
  try {
    if (nav?.share) { await nav.share({ title: 'Kobold-Raid', text, url }); return; }
    await nav.clipboard.writeText(`${text}\n${url}`);
    toasts.show('Code kopiert!', false);
  } catch (err) {
    if (/** @type {any} */ (err)?.name === 'AbortError') return;
    toasts.show(`Code: ${code}`, false);
  }
}
