/**
 * Forschungs-Panel (Labor): pro Truppe die aktuelle Stufe, die nächste
 * Stufe mit Werten vorher/nachher, Preis in Energie und Vorschau der neuen
 * Rüstung (Bild der Truppe auf beiden Stufen). Kartentippen = erforschen.
 */
import { CONFIG } from '../../config.js';
import { isUnlocked, researchCost } from '../../core/army.js';
import { highestLevelOf } from '../../core/village-base.js';
import { trainableTroops, troopValues } from '../build-info.js';
import { pixelText } from '../pixel-font.js';
import { UI, drawResource, pixelPanel } from '../pixel-ui.js';
import { CardRow, Sheet } from './sheet.js';

/**
 * @typedef {object} ResearchHost
 * @property {() => import('../../core/village-base.js').Village} village
 * @property {import('../action-sink.js').ActionSink} sink
 * @property {import('../../render/scene-renderer.js').SceneRenderer} renderer
 * @property {(text: string, error?: boolean) => void} toast
 * @property {(type: string) => void} [onResearched]
 * @property {() => void} close
 */

/**
 * Vorher/Nachher-Zeilen einer Forschungsstufe.
 * @param {string} type @param {number} from @param {number} to
 * @returns {string[]}
 */
export function researchDiff(type, from, to) {
  const a = troopValues(type, from);
  const b = troopValues(type, to);
  const lines = [`HP ${a.hp} → ${b.hp}`];
  if (a.heal) lines.push(`Heilung ${a.heal} → ${b.heal}`);
  else if (a.dps) lines.push(`Schaden ${a.dps} → ${b.dps}`);
  return lines;
}

export class ResearchPanel {
  /** @param {ResearchHost} host */
  constructor(host) {
    this.host = host;
    this.sheet = new Sheet('Forschung', () => host.close());
    this.row = new CardRow();
    this.troops = trainableTroops();
  }

  /** @param {string} type */
  research(type) {
    const r = this.host.sink.apply({ type: 'research', troop: type });
    if (!r.ok) { this.host.toast(r.reason ?? 'Geht nicht.'); return; }
    this.host.toast(`${CONFIG.troops[type].name} erforscht!`, false);
    this.host.onResearched?.(type);
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  handle(e) {
    if (this.sheet.closeButton.handle(e)) return true;
    if (this.row.handle(e, { tap: (i) => this.research(this.troops[i]) })) return true;
    return e.type === 'down' ? this.sheet.contains(e.x, e.y) : false;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    const vil = this.host.village();
    const h = Math.min(view.height * 0.55, 190);
    this.sheet.draw(ctx, view, h, `Labor St. ${highestLevelOf(vil, 'labor')} · Energie ${vil.energy}`);
    const r = this.sheet.rect;
    const top = r.y + 30;
    const area = { x: r.x + 8, y: top, w: r.w - 16, h: r.y + r.h - top - 10 };
    this.row.layout(area, 128, this.troops.length);
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y - 2, area.w + 4, area.h + 4);
    ctx.clip();
    this.troops.forEach((type, i) => this.drawCard(ctx, type, this.row.cardX(i), area.y, 128, area.h, vil,
      this.row.heldIndex() === i));
    ctx.restore();
    this.row.drawScrollbar(ctx);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {string} type
   * @param {number} x @param {number} y @param {number} w @param {number} h
   * @param {import('../../core/village-base.js').Village} vil @param {boolean} pressed
   */
  drawCard(ctx, type, x, y, w, h, vil, pressed) {
    const level = vil.research[type] ?? 1;
    const quote = researchCost(vil, type);
    const usable = isUnlocked(vil, type);
    const can = quote.ok && vil.energy >= quote.amount;
    pixelPanel(ctx, x, y + (pressed ? 1 : 0), w, h, can ? (pressed ? '#4a3a2a' : '#3a2e22') : '#2a2420', can ? '#6a5a4a' : '#4a4038');
    const footY = y + Math.min(50, h * 0.42);
    const troops = this.host.renderer.troops;
    ctx.save();
    if (!usable) ctx.globalAlpha = 0.5;
    if (quote.ok) {
      troops.icon(ctx, type, level, 'blau', x + w * 0.27, footY, 1.8);
      pixelText(ctx, '>', x + w / 2, footY - 14, { size: 8, align: 'center', color: UI.gold });
      ctx.globalAlpha *= 0.9;
      troops.icon(ctx, type, quote.toLevel, 'blau', x + w * 0.73, footY, 1.8);
    } else {
      troops.icon(ctx, type, level, 'blau', x + w / 2, footY, 1.8);
    }
    ctx.restore();
    let yy = footY + 9;
    pixelText(ctx, CONFIG.troops[type].name, x + w / 2, yy, { size: 6, align: 'center' });
    yy += 11;
    if (!quote.ok) {
      pixelText(ctx, `Stufe ${level}`, x + w / 2, yy, { size: 6, align: 'center', color: UI.dim });
      yy += 10;
      const reason = level >= CONFIG.research.maxLevel ? 'voll erforscht' : `braucht Labor St. ${level + 1}`;
      pixelText(ctx, reason, x + w / 2, yy, { size: 5, align: 'center', color: UI.red });
      return;
    }
    pixelText(ctx, `Stufe ${level} → ${quote.toLevel}`, x + w / 2, yy, { size: 6, align: 'center', color: UI.gold });
    yy += 10;
    for (const line of researchDiff(type, level, quote.toLevel)) {
      pixelText(ctx, line, x + w / 2, yy, { size: 5, align: 'center' });
      yy += 8;
    }
    yy = Math.max(yy + 2, y + h - 10);
    drawResource(ctx, 'energy', x + w / 2 - 20, yy, 1.3);
    pixelText(ctx, String(quote.amount), x + w / 2 - 12, yy, { size: 6, color: vil.energy >= quote.amount ? UI.energy : UI.red });
  }
}
