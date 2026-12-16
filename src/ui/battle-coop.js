/**
 * Gemeinsamer Angriff im 2vs2 (Prompt 21): Pings. Feld lange drücken
 * (wo nicht abgesetzt werden kann, oder ohne gewählte Truppe) → Menü
 * «Hier angreifen» / «Vorsicht». Der Ping erscheint beim Partner und bei
 * einem selbst CONFIG.net.pingSeconds lang (src/net/team.js, PingLink).
 */
import { CONFIG } from '../config.js';
import { FIELD_SIZE } from '../core/grid.js';
import { fieldToIso, screenToWorld } from '../render/iso.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch } from './pixel-ui.js';

const NET = CONFIG.net;
const PING_COLORS = ['#ffd23f', '#ff6a5a'];

/**
 * Welt- → Bildschirmpunkt.
 * @param {any} cam @param {{x: number, y: number}} w
 */
function toScreen(cam, w) {
  const v = cam.viewport;
  return { x: v.x + v.w / 2 + (w.x - cam.x) * cam.zoom, y: v.y + v.h / 2 + (w.y - cam.y) * cam.zoom };
}

export class PingMenu {
  /** @param {import('../net/team.js').PingLink} link */
  constructor(link) {
    this.link = link;
    /** @type {{x: number, y: number, cellX: number, cellY: number} | null} */
    this.open = null;
    this.buttons = NET.pingKinds.map((label, i) => new PixelButton(label, () => {
      if (this.open) this.link.ping(i, this.open.cellX, this.open.cellY);
      this.open = null;
    }, { fill: i === 0 ? '#8a6a1e' : UI.redDark, light: i === 0 ? '#e0c060' : '#e88' }));
  }

  /**
   * Menü an einem Bildschirmpunkt öffnen (falls er im Kampffeld liegt).
   * @param {number} px @param {number} py @param {any} cam
   * @returns {boolean}
   */
  openAt(px, py, cam) {
    const f = screenToWorld(px, py, cam);
    const cellX = Math.floor(f.x);
    const cellY = Math.floor(f.y);
    if (cellX < 0 || cellY < 0 || cellX >= FIELD_SIZE || cellY >= FIELD_SIZE) return false;
    this.open = { x: px, y: py, cellX, cellY };
    return true;
  }

  /** @param {import('./pointer.js').GamePointerEvent} e @returns {boolean} verarbeitet */
  handle(e) {
    if (!this.open) return false;
    for (const b of this.buttons) if (b.handle(e)) return true;
    if (e.type === 'down') this.open = null;
    return true;
  }

  /**
   * Pings im Feld und (falls offen) das Menü zeichnen.
   * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view
   * @param {any} cam @param {string} myUid @param {number} now
   */
  render(ctx, view, cam, myUid, now) {
    for (const p of this.link.active()) {
      const s = toScreen(cam, fieldToIso(p.cellX + 0.5, p.cellY + 0.5));
      const color = PING_COLORS[p.kind] ?? UI.gold;
      const r = 6 + 10 * ((now / 600) % 1);
      ctx.save();
      ctx.globalAlpha = 1 - p.age;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r, r / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 22, 3, 14);
      ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 5, 3, 3);
      const who = p.uid === myUid ? '' : 'Partner: ';
      pixelText(ctx, `${who}${NET.pingKinds[p.kind] ?? ''}`, s.x, s.y - 30, { size: 6, align: 'center', color });
      ctx.restore();
    }
    if (!this.open) return;
    const t = minTouch(view);
    const w = 120;
    const x = Math.min(Math.max(this.open.x, w / 2 + 6), view.width - w / 2 - 6);
    const y0 = Math.min(Math.max(this.open.y - t, t / 2 + 40), view.height - t * 2 - 10);
    this.buttons.forEach((b, i) => {
      b.place(x, y0 + i * (t + 4), w, t);
      b.render(ctx);
    });
  }
}
