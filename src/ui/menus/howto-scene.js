/**
 * «Wie spielt man?» (Prompt 24): 6 Seiten zum Durchwischen (je ein Bild
 * und 2 Sätze, Texte aus texts.js, Bilder aus howto-pages.js) und der
 * Bereich «Nachschlagen» mit allen Truppen- und Gebäude-Werten, automatisch
 * aus CONFIG erzeugt (lookup-data.js). Wischen, Pfeile oder Tastatur
 * (← →) blättern; im Nachschlagen scrollt man lange Tabellen per Ziehen.
 */
import { CONFIG } from '../../config.js';
import { SceneRenderer } from '../../render/scene-renderer.js';
import { pixelFont, pixelText } from '../pixel-font.js';
import { UI, minTouch } from '../pixel-ui.js';
import { TEXT } from '../texts.js';
import { lookupTables } from './lookup-data.js';
import { PAGE_ART } from './howto-pages.js';
import { BTN, MenuButton, PARCHMENT, drawMenuBackground, inkText, parchment, woodPanel, wrapText } from './menu-style.js';

const H = TEXT.howto;
const PAGES = H.pages.length;

export class HowtoScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.renderer = new SceneRenderer(3);
    this.page = 0;
    /** sichtbare Verschiebung beim Blättern (Seitenbreiten, gleitet auf 0) */
    this.slide = 0;
    /** @type {'guide' | 'lookup'} */
    this.mode = 'guide';
    this.tables = lookupTables();
    this.tab = 0;
    this.scroll = 0;
    /** @type {{id: number, x: number, y: number, scroll: number} | null} */
    this.drag = null;
    this.prevButton = new MenuButton('<', () => this.turn(-1));
    this.nextButton = new MenuButton('>', () => this.turn(1));
    this.modeButton = new MenuButton(H.lookup, () => this.setMode(this.mode === 'guide' ? 'lookup' : 'guide'), BTN.gold);
    this.backButton = new MenuButton(TEXT.common.back, () => scenes.go('title'));
    this.tabButtons = this.tables.map((t, i) => new MenuButton(t.title, () => { this.tab = i; this.scroll = 0; }));
    /** @type {((e: KeyboardEvent) => void) | null} */
    this.keys = null;
  }

  enter() {
    this.page = 0;
    this.slide = 0;
    this.setMode('guide');
    for (const b of this.all()) b.pressedBy = null;
    if (typeof window !== 'undefined') {
      this.keys = (e) => {
        if (e.key === 'ArrowRight') this.turn(1);
        else if (e.key === 'ArrowLeft') this.turn(-1);
        else if (e.key === 'Escape') this.scenes.go('title');
      };
      window.addEventListener('keydown', this.keys);
    }
  }

  exit() {
    if (this.keys && typeof window !== 'undefined') window.removeEventListener('keydown', this.keys);
    this.keys = null;
  }

  /** @param {'guide' | 'lookup'} mode */
  setMode(mode) {
    this.mode = mode;
    this.modeButton.label = mode === 'guide' ? H.lookup : H.guide;
    this.scroll = 0;
  }

  /** Blättern. @param {number} dir */
  turn(dir) {
    if (this.mode !== 'guide') return;
    const next = Math.max(0, Math.min(PAGES - 1, this.page + dir));
    if (next === this.page) return;
    this.slide = dir; // neue Seite kommt von der Seite herein
    this.page = next;
  }

  all() {
    return [this.prevButton, this.nextButton, this.modeButton, this.backButton, ...this.tabButtons];
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    const active = [this.modeButton, this.backButton, ...(this.mode === 'guide' ? [this.prevButton, this.nextButton] : this.tabButtons)];
    for (const b of active) if (b.handle(e)) return;
    if (e.type === 'down') { this.drag = { id: e.id, x: e.x, y: e.y, scroll: this.scroll }; return; }
    if (!this.drag || e.id !== this.drag.id) return;
    if (e.type === 'move' && this.mode === 'lookup') this.scroll = Math.max(0, this.drag.scroll - (e.y - this.drag.y));
    if (e.type === 'up' || e.type === 'cancel') {
      const dx = e.x - this.drag.x;
      if (e.type === 'up' && this.mode === 'guide' && Math.abs(dx) >= CONFIG.menus.swipeMinPx) this.turn(dx < 0 ? 1 : -1);
      this.drag = null;
    }
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) {
    if (this.mode === 'lookup') this.scroll = Math.max(0, this.scroll + e.deltaY * 0.5);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    const now = performance.now();
    this.renderer.frame();
    drawMenuBackground(ctx, view);
    const panel = { x: 10, y: 14, w: width - 20, h: height - t - 30 };
    woodPanel(ctx, panel.x, panel.y, panel.w, panel.h, { title: H.title });
    const inner = { x: panel.x + 10, y: panel.y + 14, w: panel.w - 20, h: panel.h - 22 };
    if (this.mode === 'guide') this.renderGuide(ctx, inner, now);
    else this.renderLookup(ctx, inner, t);
    // untere Leiste
    const by = height - t / 2 - 8;
    const guide = this.mode === 'guide';
    this.prevButton.visible = guide;
    this.nextButton.visible = guide;
    this.prevButton.enabled = this.page > 0;
    this.nextButton.enabled = this.page < PAGES - 1;
    this.prevButton.place(10 + t / 2, by, t, t);
    this.nextButton.place(18 + t * 1.5, by, t, t);
    this.backButton.place(width - 10 - 55, by, 110, t);
    this.modeButton.place(width - 10 - 110 - 8 - 70, by, 140, t);
    for (const b of [this.prevButton, this.nextButton, this.modeButton, this.backButton]) b.render(ctx);
    if (guide) this.drawDots(ctx, 26 + t * 2 + 30, by);
  }

  /** Seitenpunkte und «3 / 6». @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y */
  drawDots(ctx, x, y) {
    for (let i = 0; i < PAGES; i++) {
      ctx.fillStyle = UI.ink;
      ctx.fillRect(Math.round(x + i * 12) - 1, Math.round(y) - 4, 8, 8);
      ctx.fillStyle = i === this.page ? UI.gold : '#6a5a4a';
      ctx.fillRect(Math.round(x + i * 12), Math.round(y) - 3, 6, 6);
    }
    pixelText(ctx, TEXT.common.page(this.page + 1, PAGES), x + PAGES * 12 + 8, y, { size: 6, color: UI.dim });
  }

  /** @param {CanvasRenderingContext2D} ctx @param {{x: number, y: number, w: number, h: number}} box @param {number} now */
  renderGuide(ctx, box, now) {
    this.slide *= 0.78;
    if (Math.abs(this.slide) < 0.01) this.slide = 0;
    const dx = Math.round(this.slide * box.w * 0.6);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.translate(dx, 0);
    ctx.globalAlpha = 1 - Math.min(0.8, Math.abs(this.slide));
    const p = H.pages[this.page];
    pixelText(ctx, p.title, box.x + box.w / 2, box.y + 8, { size: 12, align: 'center', color: UI.gold });
    const lines = p.lines().flatMap((s) => wrapText(ctx, s, box.w - 28, 8));
    const textH = lines.length * 12 + 12;
    const pic = { x: box.x, y: box.y + 20, w: box.w, h: box.h - textH - 26 };
    PAGE_ART[this.page](ctx, pic, { renderer: this.renderer, now });
    const ty = box.y + box.h - textH;
    parchment(ctx, box.x + 4, ty, box.w - 8, textH);
    lines.forEach((l, i) => inkText(ctx, l, box.x + 14, ty + 12 + i * 12, { size: 8 }));
    ctx.restore();
    pixelText(ctx, H.swipe, box.x + box.w - 4, box.y + 8, { size: 6, align: 'right', color: UI.dim });
  }

  /** @param {CanvasRenderingContext2D} ctx @param {{x: number, y: number, w: number, h: number}} box @param {number} t */
  renderLookup(ctx, box, t) {
    const tabH = Math.max(24, Math.min(t, 30));
    const tw = Math.min(120, (box.w - 6 * (this.tabButtons.length - 1)) / this.tabButtons.length);
    this.tabButtons.forEach((b, i) => {
      Object.assign(b, i === this.tab ? BTN.gold : BTN.wood);
      b.place(box.x + tw / 2 + i * (tw + 6), box.y + tabH / 2, tw, tabH);
      b.render(ctx);
    });
    const table = this.tables[this.tab];
    const top = box.y + tabH + 8;
    const area = { x: box.x, y: top, w: box.w, h: box.h - tabH - 8 };
    const size = 6;
    const rowH = 14;
    // Spaltenbreiten aus dem breitesten Eintrag
    ctx.font = pixelFont(size);
    const widths = table.cols.map((c, ci) => Math.max(ctx.measureText(c).width,
      ...table.rows.map((r) => ctx.measureText(r.cells[ci]).width)) + 10);
    const sum = widths.reduce((a, b) => a + b, 0) + 26;
    const k = Math.max(1, (area.w - 8) / sum);
    const contentH = (table.rows.length + 1) * rowH + 12 + table.notes.length * 12 + 12;
    this.scroll = Math.min(this.scroll, Math.max(0, contentH - area.h));
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    const y0 = area.y - this.scroll;
    parchment(ctx, area.x + 4, y0, area.w - 8, contentH);
    let x = area.x + 10;
    const icons = table.key === 'troops' ? 22 : 0;
    table.cols.forEach((c, ci) => {
      const cx = ci === 0 ? x + icons : x;
      inkText(ctx, c, cx, y0 + 10, { size, color: PARCHMENT.red });
      table.rows.forEach((r, ri) => {
        const ry = y0 + 10 + (ri + 1) * rowH;
        if (ci === 0 && ri % 2 === 1) { ctx.fillStyle = 'rgba(120, 90, 40, 0.12)'; ctx.fillRect(area.x + 6, ry - rowH / 2, area.w - 12, rowH); }
        inkText(ctx, r.cells[ci], cx, ry, { size });
      });
      x += widths[ci] * k + (ci === 0 ? icons : 0);
    });
    if (icons) {
      table.rows.forEach((r, ri) => this.renderer.troops.icon(ctx, r.id, 1, 'blau', area.x + 18, y0 + 10 + (ri + 1) * rowH + 6, 0.55));
    }
    const ny = y0 + 10 + (table.rows.length + 1) * rowH;
    [...table.notes, TEXT.lookup.generated].forEach((n, i) => inkText(ctx, n, area.x + 12, ny + i * 12, { size, color: PARCHMENT.inkDim }));
    ctx.restore();
  }
}
