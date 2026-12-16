/**
 * Gemeinsames Bauen im 2vs2 (Prompt 21, SPEC 11). Hängt an der Bau-Szene
 * und benutzt eine TeamLink (src/net/team.js):
 *   - Sperren: wer ein Gebäude zum Verschieben aufnimmt, sperrt es; vom
 *     Partner gesperrte Gebäude leuchten in seiner Farbe und sind nicht
 *     anfassbar. Gelöst beim Loslassen, nach 10 s oder bei Abbruch.
 *   - Partner-Cursor: kleine Hand, wo der Partner gerade tippt (≤ 5/s)
 *   - «Du ✓ / Partner …»: wer schon bereit ist
 *   - Schnell-Chat: 6 feste Nachrichten, als Blase über dem Namen
 * Alles andere (Käufe, Live-Ansicht) läuft über actions/ und die vom Host
 * geschriebene gemeinsame Seite.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { fieldToIso, screenToWorld } from '../render/iso.js';
import { TEAM } from '../render/palette.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';

const NET = CONFIG.net;

/**
 * @typedef {object} CoopInfo
 * @property {import('../net/team.js').TeamLink} team
 * @property {'blau' | 'rot'} color      Seitenfarbe
 * @property {number} slot               eigener Platz (0 = helle, 1 = dunkle Farbe)
 * @property {number} playerId
 * @property {Array<{uid: string, playerId: number, name: string, slot: number}>} partners
 */

/** Farbe eines Platzes (wie die Ringe im Kampf). @param {'blau' | 'rot'} color @param {number} slot */
export function slotColor(color, slot) {
  return TEAM[color][slot === 0 ? 0 : 2];
}

export class BuildCoop {
  /** @param {CoopInfo} info */
  constructor(info) {
    this.info = info;
    this.team = info.team;
    this.chatOpen = false;
    this.chatButton = new PixelButton('Chat', () => { this.chatOpen = !this.chatOpen; }, { fill: '#3a4a6a', light: '#7a8aba' });
    this.chatButtons = NET.quickChat.map((text, i) => new PixelButton(text, () => {
      this.team.say(i);
      this.chatOpen = false;
    }, { fill: '#3a4a6a', light: '#7a8aba' }));
  }

  /** Partner-Farbe (für Leuchten und Cursor). @param {string} uid */
  colorOf(uid) {
    const p = this.info.partners.find((x) => x.uid === uid);
    return slotColor(this.info.color, p ? p.slot : 1 - this.info.slot);
  }

  /** Pro Tick: abgelaufene eigene Sperren lösen, nach dem Loslassen alle. @param {any} scene */
  tick(scene) {
    this.team.expire();
    const held = scene.placer.held;
    if ((!held || held.kind !== 'move') && this.team.mine.size > 0) this.team.releaseAll();
  }

  /**
   * Vom Partner gehalten? Dann Hinweis und nicht anfassen.
   * @param {number} id @param {any} scene
   */
  blocked(id, scene) {
    if (!this.team.lockedByOther(id)) return false;
    scene.toasts.show('Dein Partner verschiebt das gerade.');
    return true;
  }

  /**
   * Gebäude zum Verschieben aufnehmen: sofort (optimistisch), die Sperre
   * kommt per Transaktion nach. Schlägt sie fehl, wird das Ziehen abgebrochen.
   * @param {number[]} ids @param {any} scene
   * @returns {boolean} darf aufgenommen werden
   */
  grab(ids, scene) {
    if (ids.some((id) => this.blocked(id, scene))) return false;
    this.team.lock(ids).then((ok) => {
      if (ok) return;
      if (scene.placer.held?.kind === 'move') scene.placer.cancelDrag();
      scene.capture = null;
      scene.toasts.show('Dein Partner war schneller.');
    });
    return true;
  }

  /**
   * Chat-Knopf und -Menü; meldet ausserdem die Fingerposition als Cursor.
   * @param {import('./pointer.js').GamePointerEvent} e @param {any} scene
   * @returns {boolean} verarbeitet
   */
  handle(e, scene) {
    if (this.chatButton.handle(e)) return true;
    if (this.chatOpen) {
      for (const b of this.chatButtons) if (b.handle(e)) return true;
      if (e.type === 'down') { this.chatOpen = false; return true; }
    }
    if ((e.type === 'down' || e.type === 'move') && scene.renderer.camera.fingers.size < 2) {
      const f = screenToWorld(e.x, e.y, scene.renderer.camera);
      this.team.cursor(f.x - BORDER, f.y - BORDER);
    }
    return false;
  }

  /**
   * Im Dorf (Welt-Koordinaten): Partner-Sperren leuchten, Partner-Cursor.
   * @param {CanvasRenderingContext2D} c @param {any} village @param {number} now
   */
  drawWorld(c, village, now) {
    for (const id of this.team.partnerLocks()) {
      const b = village.buildings.find((/** @type {any} */ x) => x.id === id);
      if (!b || b.x === null) continue;
      const uid = this.team.locks[String(id)].uid;
      glowTiles(c, b.x, b.y, CONFIG.buildings[b.type].size, this.colorOf(uid), now);
    }
    for (const cur of this.team.partnerCursors()) {
      const p = fieldToIso(cur.x + BORDER, cur.y + BORDER);
      const fade = 1 - cur.age / (NET.cursorShowSeconds * 1000);
      drawHand(c, p.x, p.y, this.colorOf(cur.uid), Math.max(0.2, fade));
    }
  }

  /**
   * Team-Leiste: «Du ✓ / Partner …», Chat-Blasen, Chat-Knopf und -Menü.
   * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view
   * @param {any} side eigene Seite (ready) @param {number} now
   */
  drawHud(ctx, view, side, now) {
    const t = minTouch(view);
    const me = { uid: this.team.uid, playerId: this.info.playerId, name: 'Du', slot: this.info.slot };
    const people = [me, ...this.info.partners];
    const y = Math.round(view.height * 0.3);
    let x = 8;
    for (const p of people) {
      const ready = Boolean(side.ready[String(p.playerId)]);
      const label = `${p.name.slice(0, 10)} ${ready ? '✓' : '…'}`;
      const w = Math.max(44, label.length * 6 + 12);
      pixelPanel(ctx, x, y, w, 16, UI.panel, slotColor(this.info.color, p.slot));
      ctx.fillStyle = slotColor(this.info.color, p.slot);
      ctx.fillRect(x + 3, y + 5, 5, 6);
      pixelText(ctx, label, x + 12, y + 9, { size: 6, color: ready ? UI.green : UI.text });
      const bubble = this.team.bubble(p.uid);
      if (bubble) drawBubble(ctx, x + w / 2, y - 4, bubble, now);
      x += w + 6;
    }
    this.chatButton.place(8 + 30, y + 22 + t / 2, 60, t * 0.8);
    this.chatButton.render(ctx);
    if (!this.chatOpen) return;
    const bw = 150;
    const bh = Math.max(18, t * 0.62);
    const top = Math.min(y + 24 + t, view.height - (bh + 3) * this.chatButtons.length - 8);
    this.chatButtons.forEach((b, i) => {
      b.place(72 + bw / 2, top + i * (bh + 3) + bh / 2, bw, bh);
      b.render(ctx);
    });
  }
}

/**
 * Felder eines gesperrten Gebäudes pulsierend in Partnerfarbe.
 * @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {number} size
 * @param {string} color @param {number} now
 */
function glowTiles(c, x, y, size, color, now) {
  const pts = [[0, 0], [size, 0], [size, size], [0, size]].map(([dx, dy]) => fieldToIso(x + BORDER + dx, y + BORDER + dy));
  c.save();
  c.globalAlpha = 0.35 + 0.25 * Math.sin(now / 160);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.closePath();
  c.fill();
  c.globalAlpha = 1;
  c.stroke();
  c.restore();
}

/** Pixel-Hand (Zeigefinger nach oben) mit dunkler Kontur. */
const HAND = ['..oo....', '.o#o....', '.o#o....', '.o#ooo..', 'oo#o#ooo', 'o#######o', 'o#######o', '.o#####o.', '..ooooo..'];

/**
 * Partner-Cursor: Hand mit der Fingerspitze auf dem Punkt.
 * @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {string} color @param {number} alpha
 */
function drawHand(c, x, y, color, alpha) {
  c.save();
  c.globalAlpha = alpha;
  const s = 1;
  HAND.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === '.') continue;
      c.fillStyle = ch === 'o' ? '#120c08' : color;
      c.fillRect(Math.round(x - 2 + rx * s), Math.round(y + ry * s), s, s);
    }
  });
  c.restore();
}

/**
 * Sprechblase über einem Namen.
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} bottom @param {string} text @param {number} now
 */
function drawBubble(ctx, cx, bottom, text, now) {
  const w = Math.max(40, text.length * 6 + 10);
  const h = 14;
  const x = Math.max(4, Math.round(cx - w / 2));
  const y = Math.round(bottom - h - 4 - (Math.floor(now / 400) % 2));
  pixelPanel(ctx, x, y, w, h, '#f3e2c0', '#ffffff');
  ctx.fillStyle = '#f3e2c0';
  ctx.fillRect(Math.round(cx) - 2, y + h, 5, 2);
  ctx.fillRect(Math.round(cx) - 1, y + h + 2, 3, 2);
  pixelText(ctx, text, x + w / 2, y + h / 2 + 1, { size: 6, align: 'center', color: UI.ink });
}
