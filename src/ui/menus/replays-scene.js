/**
 * Replay-Liste (Prompt 24): oben die letzten Matches (Datum, Gegner,
 * Ergebnis); antippen öffnet die Kämpfe dieses Matches mit «Abspielen» und
 * «Teilen» (Link mit komprimiertem Replay, replay-code.js). Lange Listen
 * scrollen per Ziehen oder Mausrad.
 */
import { CONFIG } from '../../config.js';
import { copyText } from '../../net/net-log.js';
import { pixelText } from '../pixel-font.js';
import { UI, drawStar, minTouch } from '../pixel-ui.js';
import { Toasts } from '../toast.js';
import { TEXT } from '../texts.js';
import { encodeReplay, shareLink } from '../replay-code.js';
import { loadReplays, removeReplay } from '../replay-store.js';
import { BTN, MenuButton, PARCHMENT, drawMenuBackground, inkText, parchment, woodPanel } from './menu-style.js';

const R = TEXT.replays;
const OUTCOME_COLOR = { win: PARCHMENT.green, loss: PARCHMENT.red, draw: PARCHMENT.inkDim, open: PARCHMENT.inkDim };

/** @returns {Storage | null} */
function store() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Datum kurz: «17.12. 14:05». @param {number} at */
export function shortDate(at) {
  const d = new Date(at);
  const two = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}. ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export class ReplaysScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    /** @type {import('../replay-store.js').ReplayMatch[]} */
    this.matches = [];
    /** @type {import('../replay-store.js').ReplayMatch | null} */
    this.open = null;
    this.scroll = 0;
    /** @type {{id: number, y: number, scroll: number, moved: boolean} | null} */
    this.drag = null;
    this.toasts = new Toasts();
    this.backButton = new MenuButton(TEXT.common.back, () => this.back());
    this.removeButton = new MenuButton(R.remove, () => this.remove(), BTN.red);
    /** @type {MenuButton[]} Knöpfe der sichtbaren Zeilen */
    this.rowButtons = [];
    this.rowH = 30;
    this.list = { x: 0, y: 0, w: 0, h: 0 };
  }

  /** @param {{open?: string}} [p] */
  enter(p = {}) {
    this.matches = loadReplays(store());
    this.open = this.matches.find((m) => m.id === p.open) ?? null;
    this.scroll = 0;
    this.drag = null;
    this.rebuild();
  }

  back() {
    if (this.open) { this.open = null; this.scroll = 0; this.rebuild(); } else this.scenes.go('title');
  }

  remove() {
    if (!this.open) return;
    removeReplay(store(), this.open.id);
    this.matches = loadReplays(store());
    this.open = null;
    this.scroll = 0;
    this.rebuild();
    this.toasts.show(R.removed, false);
  }

  /** Zeilen-Knöpfe neu anlegen (Matches bzw. Abspielen/Teilen je Kampf). */
  rebuild() {
    if (!this.open) {
      this.rowButtons = this.matches.map((m) => new MenuButton('>', () => { this.open = m; this.scroll = 0; this.rebuild(); }));
      return;
    }
    const match = this.open;
    this.rowButtons = match.battles.flatMap((b) => [
      new MenuButton(R.play, () => this.scenes.go('replay-player', { battle: b, back: 'replays', backParams: { open: match.id } }), BTN.green),
      new MenuButton(R.share, () => this.share(b, match.opponent), BTN.blue),
    ]);
  }

  /** @param {import('../replay-store.js').ReplayBattle} b @param {string} opponent */
  async share(b, opponent) {
    const code = await encodeReplay(b, { opponent });
    if (code.length > CONFIG.menus.shareMaxChars) { this.toasts.show(R.tooBig); return; }
    const ok = await copyText(shareLink(code));
    this.toasts.show(ok ? R.shared : R.shareFailed, !ok);
  }

  get rows() {
    return this.open ? this.open.battles.length : this.matches.length;
  }

  maxScroll() {
    return Math.max(0, this.rows * this.rowH - this.list.h + 8);
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.backButton.handle(e)) return;
    if (this.open && this.removeButton.handle(e)) return;
    const l = this.list;
    const inside = e.x >= l.x && e.x <= l.x + l.w && e.y >= l.y && e.y <= l.y + l.h;
    if (e.type === 'down' && inside) this.drag = { id: e.id, y: e.y, scroll: this.scroll, moved: false };
    if (this.drag && e.id === this.drag.id) {
      if (e.type === 'move' && Math.abs(e.y - this.drag.y) > 6) {
        this.drag.moved = true;
        for (const b of this.rowButtons) b.pressedBy = null; // Ziehen ist kein Tippen
      }
      if (this.drag.moved) this.scroll = Math.max(0, Math.min(this.maxScroll(), this.drag.scroll - (e.y - this.drag.y)));
      if (e.type === 'up' || e.type === 'cancel') {
        const moved = this.drag.moved;
        this.drag = null;
        if (moved) return;
      }
    }
    if (inside || e.type !== 'down') for (const b of this.rowButtons) if (b.visible && b.handle(e)) return;
    // Tippen auf eine Match-Zeile öffnet sie (nicht nur der Pfeil)
    if (!this.open && e.type === 'up' && inside) {
      const i = Math.floor((e.y - l.y - 4 + this.scroll) / this.rowH);
      if (this.matches[i]) { this.open = this.matches[i]; this.scroll = 0; this.rebuild(); }
    }
  }

  /** @param {{deltaY: number}} e */
  onWheel(e) {
    this.scroll = Math.max(0, Math.min(this.maxScroll(), this.scroll + e.deltaY * 0.5));
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    drawMenuBackground(ctx, view);
    this.rowH = Math.max(30, t + 6);
    const w = Math.min(width - 20, 520);
    const x = width / 2 - w / 2;
    const y = 16;
    const h = height - y - t - 18;
    const title = this.open ? `${R.title}: ${this.open.opponent} – ${shortDate(this.open.at)}` : R.title;
    woodPanel(ctx, x, y, w, h, { title });
    parchment(ctx, x + 9, y + 11, w - 18, h - 20);
    this.list = { x: x + 9, y: y + 13, w: w - 18, h: h - 24 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.list.x, this.list.y, this.list.w, this.list.h);
    ctx.clip();
    if (this.rows === 0) inkText(ctx, R.empty, width / 2, y + h / 2, { align: 'center', color: PARCHMENT.inkDim });
    else if (this.open) this.drawBattles(ctx);
    else this.drawMatches(ctx);
    ctx.restore();
    if (!this.open && this.rows > 0) {
      pixelText(ctx, R.kept(CONFIG.menus.replayMatches), x + w - 6, y + h + 8, { size: 8, align: 'right', color: UI.dim });
    }
    const by = height - t / 2 - 6;
    this.backButton.place(width / 2 - (this.open ? 80 : 0), by, 130, t);
    this.backButton.render(ctx);
    if (this.open) {
      this.removeButton.place(width / 2 + 80, by, 130, t);
      this.removeButton.render(ctx);
    }
    this.toasts.render(ctx, width / 2, 40);
  }

  /** Zeile i: obere Kante und ob sichtbar. @param {number} i */
  rowTop(i) {
    const top = this.list.y + 4 + i * this.rowH - this.scroll;
    return { top, visible: top + this.rowH > this.list.y && top < this.list.y + this.list.h };
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawMatches(ctx) {
    const l = this.list;
    this.matches.forEach((m, i) => {
      const { top, visible } = this.rowTop(i);
      const btn = this.rowButtons[i];
      btn.visible = visible;
      if (!visible) return;
      const cy = top + this.rowH / 2;
      if (i > 0) { ctx.fillStyle = PARCHMENT.shade; ctx.fillRect(l.x + 6, top, l.w - 12, 1); }
      inkText(ctx, shortDate(m.at), l.x + 10, cy, { color: PARCHMENT.inkDim });
      inkText(ctx, m.opponent, l.x + 130, cy);
      if (m.mode === 'net') inkText(ctx, R.net, l.x + 130, cy + 10, { size: 6, color: '#2a4a8a' });
      inkText(ctx, R.outcome[m.outcome] ?? '', l.x + l.w - 210, cy, { color: OUTCOME_COLOR[m.outcome] });
      inkText(ctx, R.battles(m.battles.length), l.x + l.w - 52, cy, { align: 'right', color: PARCHMENT.inkDim });
      btn.place(l.x + l.w - 24, cy, 30, this.rowH - 6);
      btn.render(ctx);
    });
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawBattles(ctx) {
    const l = this.list;
    const battles = /** @type {import('../replay-store.js').ReplayMatch} */ (this.open).battles;
    battles.forEach((b, i) => {
      const { top, visible } = this.rowTop(i);
      const [play, share] = this.rowButtons.slice(i * 2, i * 2 + 2);
      play.visible = visible;
      share.visible = visible;
      if (!visible) return;
      const cy = top + this.rowH / 2;
      if (i > 0) { ctx.fillStyle = PARCHMENT.shade; ctx.fillRect(l.x + 6, top, l.w - 12, 1); }
      inkText(ctx, R.ante(b.ante), l.x + 10, cy, { color: PARCHMENT.inkDim });
      const kind = /** @type {Record<string, string>} */ (R.kinds)[b.kind] ?? '';
      inkText(ctx, kind, l.x + 60, cy - 5);
      inkText(ctx, b.title, l.x + 60, cy + 6, { color: PARCHMENT.inkDim });
      for (let k = 0; k < 3; k++) drawStar(ctx, l.x + l.w - 226 + k * 11, cy, 1, k < b.stars);
      inkText(ctx, R.percent(b.percent), l.x + l.w - 146, cy, { align: 'right' });
      play.place(l.x + l.w - 108, cy, 70, this.rowH - 6);
      share.place(l.x + l.w - 38, cy, 60, this.rowH - 6);
      play.render(ctx);
      share.render(ctx);
    });
  }
}
