/**
 * Armee-Panel (Kaserne): Plätze belegt/maximal als Balken, alle 11 Truppen
 * als Karten (gesperrt: «Kaserne St. N»). Tippen bildet 1 aus, Halten
 * bildet schnell aus (5 pro Sekunde). Minus entlässt (mit Bestätigung, keine
 * Rückerstattung), «i» zeigt Werte, Ziel und Konter.
 */
import { CONFIG } from '../../config.js';
import { isUnlocked, slotsMax, slotsUsed } from '../../core/army.js';
import { trainableTroops, troopInfo } from '../build-info.js';
import { drawIcon } from '../pixel-icons.js';
import { pixelText } from '../pixel-font.js';
import { UI, drawResource, minTouch, pixelPanel } from '../pixel-ui.js';
import { CardRow, Sheet, inRect } from './sheet.js';

const BU = CONFIG.buildUi;

/**
 * @typedef {object} ArmyHost
 * @property {() => {village: import('../../core/village-base.js').Village, army: import('../../core/army.js').Army}} side
 * @property {import('./../action-sink.js').ActionSink} sink
 * @property {import('../../render/scene-renderer.js').SceneRenderer} renderer
 * @property {import('./dialog.js').Dialog} dialog
 * @property {(text: string, error?: boolean) => void} toast
 * @property {() => void} close
 */

export class ArmyPanel {
  /** @param {ArmyHost} host */
  constructor(host) {
    this.host = host;
    this.sheet = new Sheet('Armee', () => host.close());
    this.row = new CardRow();
    this.troops = trainableTroops();
    /** @type {{index: number, since: number, done: number} | null} */
    this.hold = null;
    /** Knopf-Flächen der letzten Zeichnung */
    /** @type {Array<{minus: any, info: any}>} */
    this.boxes = [];
  }

  /** @param {string} type @returns {boolean} */
  train(type) {
    const r = this.host.sink.apply({ type: 'train', troop: type, count: 1 });
    if (!r.ok) this.host.toast(r.reason ?? 'Geht nicht.');
    return r.ok;
  }

  /** @param {string} type */
  askDismiss(type) {
    const name = CONFIG.troops[type].name;
    this.host.dialog.show({
      title: `${name} entlassen?`,
      lines: ['Keine Rückerstattung:', 'die Energie ist verloren.'],
      buttons: [
        { label: 'Entlassen', fill: UI.redDark, onPress: () => {
          const r = this.host.sink.apply({ type: 'dismiss', troop: type, count: 1 });
          if (!r.ok) this.host.toast(r.reason ?? 'Geht nicht.');
          this.host.dialog.close();
        } },
      ],
    });
  }

  /** @param {string} type */
  showInfo(type) {
    const { village } = this.host.side();
    const level = village.research[type] ?? 1;
    this.host.dialog.show({
      title: CONFIG.troops[type].name,
      lines: troopInfo(type, level),
      width: 380,
      draw: (ctx, x, y, w) => {
        this.host.renderer.troops.icon(ctx, type, level, 'blau', x + w / 2, y + 56, 2.5);
        return 64;
      },
      buttons: [],
    });
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    if (this.sheet.closeButton.handle(e)) return true;
    if (e.type === 'down') {
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        if (!b) continue;
        if (b.minus && inRect(b.minus, e.x, e.y)) { this.askDismiss(this.troops[i]); return true; }
        if (inRect(b.info, e.x, e.y)) { this.showInfo(this.troops[i]); return true; }
      }
    }
    const used = this.row.handle(e, {
      tap: (i) => {
        // Halten hat schon ausgebildet: kein zusätzliches Tippen
        if (this.hold && this.hold.index === i && this.hold.done > 0) return;
        const type = this.troops[i];
        if (!isUnlocked(this.host.side().village, type)) {
          this.host.toast(`Braucht Kaserne Stufe ${CONFIG.troops[type].kaserneLevel}.`);
          return;
        }
        this.train(type);
      },
      release: () => { /* hold wird in update() beendet */ },
    });
    if (e.type === 'down' && used) this.hold = { index: this.row.heldIndex(), since: performance.now(), done: 0 };
    if ((e.type === 'up' || e.type === 'cancel') && used) setTimeout(() => { this.hold = null; }, 0);
    if (used) return true;
    return e.type === 'down' ? this.sheet.contains(e.x, e.y) : false;
  }

  /** Schnell ausbilden beim Halten. @param {number} now */
  update(now) {
    const h = this.hold;
    if (!h || h.index < 0 || this.row.heldIndex() !== h.index) return;
    const held = now - h.since - BU.trainHoldMs;
    if (held < 0) return;
    const want = 1 + Math.floor((held * BU.trainPerSecond) / 1000);
    while (h.done < want) {
      const type = this.troops[h.index];
      if (!isUnlocked(this.host.side().village, type) || !this.train(type)) { h.done = Infinity; break; }
      h.done += 1;
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  /** Bildschirm-Rechteck einer Truppenkarte (Tutorial-Spotlight). @param {string} type */
  cardRect(type) {
    const i = this.troops.indexOf(type);
    if (i < 0) return null;
    const r = this.row;
    return { x: r.cardX(i), y: r.area.y, w: r.cardW, h: r.area.h };
  }

  render(ctx, view) {
    this.update(performance.now());
    const t = minTouch(view);
    const h = Math.min(view.height * 0.55, 190);
    const { village, army } = this.host.side();
    this.sheet.draw(ctx, view, h);
    const r = this.sheet.rect;
    // Plätze-Balken
    const used = slotsUsed(army);
    const max = slotsMax(village);
    const bx = r.x + 80;
    const bw = Math.min(260, r.w - 80 - t - 120);
    ctx.fillStyle = UI.ink;
    ctx.fillRect(bx - 1, r.y + 6, bw + 2, 12);
    ctx.fillStyle = used >= max ? UI.red : UI.green;
    ctx.fillRect(bx, r.y + 7, Math.round(bw * Math.min(1, used / Math.max(1, max))), 10);
    pixelText(ctx, `Plätze ${used}/${max}`, bx + bw / 2, r.y + 12, { size: 6, align: 'center' });
    drawResource(ctx, 'energy', bx + bw + 14, r.y + 12, 1.4);
    pixelText(ctx, String(village.energy), bx + bw + 22, r.y + 12, { size: 6, color: UI.energy });

    const top = r.y + Math.max(t, 24) + 6;
    const area = { x: r.x + 8, y: top, w: r.w - 16, h: r.y + r.h - top - 10 };
    const cardW = Math.max(84, Math.min(104, t * 2.2));
    this.row.layout(area, cardW, this.troops.length);
    this.boxes = [];
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y - 2, area.w + 4, area.h + 4);
    ctx.clip();
    this.troops.forEach((type, i) => {
      const x = this.row.cardX(i);
      this.boxes[i] = this.drawCard(ctx, type, x, area.y, cardW, area.h, village, army, t, this.row.heldIndex() === i);
    });
    ctx.restore();
    this.row.drawScrollbar(ctx);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {string} type
   * @param {number} x @param {number} y @param {number} w @param {number} h
   * @param {any} village @param {any} army @param {number} t @param {boolean} pressed
   */
  drawCard(ctx, type, x, y, w, h, village, army, t, pressed) {
    const d = CONFIG.troops[type];
    const unlocked = isUnlocked(village, type);
    const level = village.research[type] ?? 1;
    const count = army.troops[type] ?? 0;
    pixelPanel(ctx, x, y + (pressed ? 1 : 0), w, h, unlocked ? (pressed ? '#4a3a2a' : '#3a2e22') : '#2a2420',
      unlocked ? '#6a5a4a' : '#4a4038');
    ctx.save();
    if (!unlocked) ctx.globalAlpha = 0.35;
    this.host.renderer.troops.icon(ctx, type, level, 'blau', x + w / 2, y + Math.min(52, h * 0.45), 2);
    ctx.restore();
    let yy = y + Math.min(52, h * 0.45) + 9;
    pixelText(ctx, d.name, x + w / 2, yy, { size: 6, align: 'center', color: unlocked ? UI.text : UI.dim });
    yy += 11;
    if (!unlocked) {
      pixelText(ctx, `Kaserne St. ${d.kaserneLevel}`, x + w / 2, yy, { size: 5, align: 'center', color: UI.red });
    } else {
      drawResource(ctx, 'energy', x + 10, yy, 1.2);
      pixelText(ctx, String(d.cost), x + 16, yy, { size: 6, color: village.energy >= d.cost ? UI.energy : UI.red });
      pixelText(ctx, `${d.slots}P`, x + w - 6, yy, { size: 6, align: 'right', color: UI.dim });
    }
    if (count > 0) {
      pixelPanel(ctx, x + w - 26, y + 4, 22, 13, UI.goldDark, UI.gold);
      pixelText(ctx, `${count}`, x + w - 15, y + 11, { size: 6, align: 'center' });
    }
    // Minus unten links, Info unten rechts (Tippfläche mind. 44 pt)
    const by = y + h - 10;
    const bs = Math.min(t, w / 2);
    if (count > 0) {
      pixelPanel(ctx, x + 4, by - 7, 18, 14, UI.redDark, '#e88');
      drawIcon(ctx, 'minus', x + 13, by, 1.6);
    }
    pixelPanel(ctx, x + w - 22, by - 7, 18, 14, '#3a5a8a', '#8ab0e8');
    drawIcon(ctx, 'info', x + w - 13, by, 1.4);
    return {
      minus: count > 0 ? { x, y: y + h - bs, w: bs, h: bs } : null,
      info: { x: x + w - bs, y: y + h - bs, w: bs, h: bs },
    };
  }
}
