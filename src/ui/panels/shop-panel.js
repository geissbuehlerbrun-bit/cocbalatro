/**
 * Bauen-Panel (Shop): Reiter Verteidigung, Fallen, Mauern, Wirtschaft,
 * Haupt. Pro Gebäude eine Karte mit Bild (Stufe 1), Name, Preis, «gebaut x /
 * erlaubt y» und Info-Zeile; gesperrt: «ab Rathaus N». Antippen oder aus
 * der Tafel ziehen hängt das Gebäude an den Finger (BuildPlacer).
 */
import { CONFIG } from '../../config.js';
import { countOf, limitsFor } from '../../core/village-base.js';
import { artHeight } from '../../render/buildings/index.js';
import { SHOP_TABS, infoLine, playerBuilding } from '../build-info.js';
import { pixelText } from '../pixel-font.js';
import { PixelButton, UI, drawResource, minTouch, pixelPanel } from '../pixel-ui.js';
import { CardRow, Sheet, wrapText } from './sheet.js';

/**
 * @typedef {object} ShopHost
 * @property {() => import('../../core/village-base.js').Village} village
 * @property {import('../../render/scene-renderer.js').SceneRenderer} renderer
 * @property {(type: string, e: import('../pointer.js').GamePointerEvent | null) => void} pick
 *   Gebäude an den Finger hängen (e = Finger, der es aus der Tafel zieht)
 * @property {(text: string, error?: boolean) => void} toast
 * @property {() => void} close
 */

/**
 * Zustand einer Shop-Karte.
 * @param {import('../../core/village-base.js').Village} vil @param {string} type
 * @returns {{built: number, allowed: number, lockedUntil: number, affordable: boolean, reason: string | null}}
 *   lockedUntil = Rathaus-Stufe, ab der (mehr) erlaubt ist, 0 = jetzt möglich
 */
export function shopState(vil, type) {
  const built = countOf(vil, type);
  const allowed = limitsFor(vil.townHallLevel).get(type) ?? 0;
  const list = CONFIG.limits[type] ?? [];
  const more = list.findIndex((n) => n > built);
  const lockedUntil = built < allowed ? 0 : more >= 0 ? more + 1 : -1;
  const affordable = vil.gold >= CONFIG.buildings[type].cost;
  let reason = null;
  if (lockedUntil > 0) reason = allowed === 0 ? `Ab Rathaus ${lockedUntil}.` : `Limit erreicht, mehr ab Rathaus ${lockedUntil}.`;
  else if (lockedUntil < 0) reason = 'Limit erreicht.';
  else if (!affordable) reason = 'Nicht genug Gold.';
  return { built, allowed, lockedUntil, affordable, reason };
}

export class ShopPanel {
  /** @param {ShopHost} host */
  constructor(host) {
    this.host = host;
    this.tab = 'defense';
    this.sheet = new Sheet('Bauen', () => host.close());
    this.row = new CardRow();
    this.tabButtons = SHOP_TABS.map((t) => new PixelButton(t.label, () => { this.tab = t.id; this.row.scroll = 0; },
      { fill: '#5a4a3a', light: '#9a8a7a' }));
  }

  /** Gebäude des aktiven Reiters. */
  types() {
    return Object.keys(CONFIG.buildings).filter((t) => CONFIG.buildings[t].category === this.tab && playerBuilding(t));
  }

  /** @param {number} i */
  tryPick(i, e = null) {
    const type = this.types()[i];
    if (!type) return false;
    const s = shopState(this.host.village(), type);
    if (s.reason) { this.host.toast(s.reason); return false; }
    this.host.pick(type, e);
    return true;
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    if (this.sheet.closeButton.handle(e)) return true;
    for (const b of this.tabButtons) if (b.handle(e)) return true;
    if (this.row.handle(e, {
      tap: (i) => { this.tryPick(i); },
      out: (i, ev) => this.tryPick(i, ev),
    })) return true;
    return e.type === 'down' ? this.sheet.contains(e.x, e.y) : false;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    const t = minTouch(view);
    const h = Math.min(view.height * 0.55, 190);
    const vil = this.host.village();
    this.sheet.draw(ctx, view, h);
    const r = this.sheet.rect;
    // Reiter
    const tabY = r.y + t / 2 + 3;
    const tabsX = r.x + 90;
    const tabW = Math.min(96, (r.w - 90 - t - 16) / SHOP_TABS.length - 4);
    SHOP_TABS.forEach((tab, i) => {
      const b = this.tabButtons[i];
      const active = tab.id === this.tab;
      b.fill = active ? UI.goldDark : '#5a4a3a';
      b.light = active ? UI.gold : '#9a8a7a';
      b.place(tabsX + i * (tabW + 4) + tabW / 2, tabY, tabW, t);
      b.render(ctx);
    });
    // Karten
    const types = this.types();
    const top = r.y + t + 10;
    const area = { x: r.x + 8, y: top, w: r.w - 16, h: r.y + r.h - top - 10 };
    this.row.layout(area, 124, types.length);
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y - 2, area.w + 4, area.h + 4);
    ctx.clip();
    types.forEach((type, i) => this.drawCard(ctx, type, this.row.cardX(i), area.y, 124, area.h, vil));
    ctx.restore();
    this.row.drawScrollbar(ctx);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {string} type
   * @param {number} x @param {number} y @param {number} w @param {number} h
   * @param {import('../../core/village-base.js').Village} vil
   */
  drawCard(ctx, type, x, y, w, h, vil) {
    const d = CONFIG.buildings[type];
    const s = shopState(vil, type);
    const locked = s.lockedUntil !== 0;
    pixelPanel(ctx, x, y, w, h, locked ? '#2a2420' : '#3a2e22', locked ? '#4a4038' : '#6a5a4a');
    const pic = Math.min(56, h * 0.42);
    ctx.save();
    if (locked) ctx.globalAlpha = 0.45;
    const tile = CONFIG.view.iso.tileWidth;
    const scale = Math.min((w - 24) / (d.size * tile), pic / (d.size * tile * 0.5 + artHeight(type, 1)));
    this.host.renderer.buildingIcon(ctx, type, 1, x + w / 2, y + 6 + pic - d.size * tile * 0.25 * scale, scale);
    ctx.restore();
    let yy = y + pic + 16;
    pixelText(ctx, d.name, x + w / 2, yy, { size: 6, align: 'center', color: locked ? UI.dim : UI.text });
    yy += 11;
    if (locked && s.lockedUntil > 0) {
      pixelText(ctx, `ab Rathaus ${s.lockedUntil}`, x + w / 2, yy, { size: 6, align: 'center', color: UI.red });
    } else {
      drawResource(ctx, 'gold', x + w / 2 - 22, yy, 1.4);
      pixelText(ctx, String(d.cost), x + w / 2 - 14, yy, { size: 6, color: s.affordable ? UI.gold : UI.red });
    }
    yy += 11;
    pixelText(ctx, `gebaut ${s.built}/erlaubt ${s.allowed}`, x + w / 2, yy, { size: 5, align: 'center', color: UI.dim });
    yy += 10;
    for (const line of wrapText(ctx, infoLine(type), w - 8, 5).slice(0, Math.max(1, Math.floor((y + h - yy) / 8)))) {
      pixelText(ctx, line, x + w / 2, yy, { size: 5, align: 'center', color: UI.text });
      yy += 8;
    }
  }
}
