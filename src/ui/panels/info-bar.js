/**
 * Info-Leiste unten für das ausgewählte Gebäude (oder die Mauer-Reihe):
 * Name, Stufe, HP, Werte, Unterschied zur nächsten Stufe und Knöpfe
 * «Upgrade» (mit Preis), «Verschieben», bei Mauern «Ganze Reihe» und
 * «Alle Mauern».
 */
import { CONFIG } from '../../config.js';
import { findBuilding } from '../../core/village-base.js';
import { upgradeCost } from '../../core/village-upgrades.js';
import { buildingValues, upgradeDiff } from '../build-info.js';
import { pixelText, pixelWidth } from '../pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from '../pixel-ui.js';

/**
 * @typedef {object} InfoHost
 * @property {() => import('../../core/village-base.js').Village} village
 * @property {() => number[]} selection
 * @property {() => void} upgrade
 * @property {() => void} move
 * @property {() => void} row
 * @property {() => void} allWalls
 * @property {() => void} close
 */

/**
 * Mauern in einer geraden Linie, die mit der Mauer id verbunden sind
 * (längere der beiden Richtungen).
 * @param {import('../../core/village-base.js').Village} vil @param {number} id
 * @returns {number[]} id zuerst
 */
export function wallRow(vil, id) {
  const start = findBuilding(vil, id);
  if (!start || start.type !== 'mauer' || start.x === null || start.y === null) return [id];
  /** @type {Map<string, number>} */
  const at = new Map();
  for (const b of vil.buildings) if (b.type === 'mauer' && b.x !== null) at.set(`${b.x},${b.y}`, b.id);
  /** @param {number} dx @param {number} dy */
  const run = (dx, dy) => {
    /** @type {number[]} */
    const out = [];
    for (const dir of [1, -1]) {
      let x = /** @type {number} */ (start.x) + dx * dir;
      let y = /** @type {number} */ (start.y) + dy * dir;
      while (at.has(`${x},${y}`)) {
        out.push(/** @type {number} */ (at.get(`${x},${y}`)));
        x += dx * dir;
        y += dy * dir;
      }
    }
    return out;
  };
  const h = run(1, 0);
  const v = run(0, 1);
  return [id, ...(h.length >= v.length ? h : v)];
}

export class InfoBar {
  /** @param {InfoHost} host */
  constructor(host) {
    this.host = host;
    this.upgradeButton = new PixelButton('Upgrade', () => host.upgrade(), { fill: UI.goldDark, light: UI.gold });
    this.moveButton = new PixelButton('Verschieben', () => host.move(), { fill: '#3a5a8a', light: '#8ab0e8' });
    this.rowButton = new PixelButton('Ganze Reihe', () => host.row(), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.allButton = new PixelButton('Alle Mauern', () => host.allWalls(), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.closeButton = new PixelButton('X', () => host.close(), { fill: '#5a4a3a', light: '#9a8a7a' });
    /** @type {{x: number, y: number, w: number, h: number}} */
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
  }

  buttons() {
    return [this.upgradeButton, this.moveButton, this.rowButton, this.allButton, this.closeButton];
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    for (const b of this.buttons()) if (b.handle(e)) return true;
    const r = this.rect;
    return e.type === 'down' && e.x >= r.x && e.x <= r.x + r.w && e.y >= r.y && e.y <= r.y + r.h;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   * @param {number} bottom Unterkante (über den Knöpfen unten)
   * @param {number} left @param {number} right freie Breite zwischen den Eck-Knöpfen
   */
  render(ctx, view, bottom, left, right) {
    const ids = this.host.selection();
    const vil = this.host.village();
    const b = ids.length ? findBuilding(vil, ids[0]) : null;
    for (const btn of this.buttons()) btn.visible = false;
    if (!b) return;
    const t = minTouch(view);
    const d = CONFIG.buildings[b.type];
    const group = ids.length > 1;
    const w = Math.min(right - left, 520);
    const h = 30 + t + 8;
    const x = Math.round(left + (right - left - w) / 2);
    const y = Math.round(bottom - h);
    this.rect = { x, y, w, h };
    pixelPanel(ctx, x, y, w, h);
    const title = group ? `${ids.length} Mauern` : `${d.name} · Stufe ${b.level}`;
    pixelText(ctx, title, x + 8, y + 10, { size: 8, color: UI.gold });
    const values = buildingValues(b.type, b.level).map((v) => `${v.label} ${v.value}${v.unit ?? ''}`).join(' · ');
    pixelText(ctx, values, x + 8, y + 23, { size: 6 });
    const quote = upgradeCost(vil, b.id);
    if (quote.ok && !group) {
      const diff = upgradeDiff(b.type, b.level, quote.toLevel)[0];
      if (diff) {
        const tx = x + 16 + pixelWidth(ctx, title, 8);
        if (tx + pixelWidth(ctx, diff, 6) < x + w - t - 8) pixelText(ctx, diff, tx, y + 10, { size: 6, color: UI.green });
      }
    }
    // Knöpfe
    const by = y + h - t / 2 - 4;
    /** @type {PixelButton[]} */
    const row = [this.upgradeButton, this.moveButton];
    if (b.type === 'mauer') row.push(group ? this.allButton : this.rowButton);
    if (b.type === 'mauer' && !group) row.push(this.allButton);
    const bw = Math.min(130, (w - t - 16 - (row.length - 1) * 6) / row.length);
    this.upgradeButton.label = quote.ok ? (group ? 'Upgraden' : `Upgrade ${quote.amount}`) : 'Max. Stufe';
    row.forEach((btn, i) => {
      btn.visible = true;
      btn.place(x + 6 + bw / 2 + i * (bw + 6), by, bw, t);
      btn.render(ctx);
    });
    this.closeButton.visible = true;
    this.closeButton.place(x + w - t / 2 - 3, y + t / 2 + 2, t * 0.8, t * 0.8);
    this.closeButton.render(ctx);
  }
}
