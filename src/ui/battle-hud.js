/**
 * Anzeige der Kampf-Szene (Querformat, Daumen-Zonen):
 *   oben links  Gegner/Dorf, Ante, im PvP Herzen beider Seiten
 *   oben Mitte  Timer (gross, letzte Sekunden rot pulsierend), Prozent, 3 Sterne
 *   oben rechts Platz für «Aufgeben» (Knopf gehört der Szene), Kobold-Beute
 *   unten       Truppenleiste: eine Karte pro Typ (Bild, Anzahl, Stufe)
 * Linkshänder-Modus (Prompt 24): links und rechts getauscht, Leiste umgekehrt.
 * Nur Zeichnen und Trefferflächen; liest keinen Kampf-Zustand selbst.
 */
import { CONFIG } from '../config.js';
import { TROOP_ART } from '../render/troops/index.js';
import { pixelText, pixelWidth } from './pixel-font.js';
import { UI, drawHeart, drawResource, drawStar, minTouch, pixelPanel } from './pixel-ui.js';
import { SETTINGS } from './settings.js';
import { drawStarBurst } from './battle-juice.js';

/**
 * @typedef {object} HudState
 * @property {string} title          Gegner bzw. Kobold-Dorf
 * @property {number} ante
 * @property {[number, number] | null} lives  PvP: [du, Gegner]
 * @property {number} secondsLeft
 * @property {number} percent
 * @property {boolean[]} stars       drei Plätze
 * @property {number[]} starSince    ms, seit wann ein Stern gefüllt ist (-1 = leer)
 * @property {{gold: number, energy: number} | null} loot
 * @property {number} timeMs         Uhr für Animationen
 * @property {boolean} replay
 * @property {number} [percentPop] Hüpf-Faktor der Prozentzahl (1 = Ruhe)
 * @property {number} [lootPop] Hüpf-Faktor der Beute-Anzeige
 */

/**
 * @typedef {object} TroopCard
 * @property {string} type
 * @property {number} count
 * @property {number} level
 */

export class BattleHud {
  constructor() {
    /** @type {{x: number, y: number, w: number, h: number, type: string}[]} */
    this.cards = [];
    this.touch = 44;
    this.topH = 56;
    /** Linkshänder-Modus: Seiten getauscht */
    this.flip = false;
    /** Wohin Beute-Münzen fliegen (Bildschirm), gesetzt in drawTop */
    this.coinTarget = { x: 0, y: 0 };
  }

  /**
   * Trefferflächen für die Truppenleiste berechnen.
   * @param {{width: number, height: number, scale: number}} view
   * @param {string[]} types
   */
  layout(view, types) {
    this.touch = minTouch(view);
    this.flip = SETTINGS.leftHanded;
    if (this.flip) types = [...types].reverse();
    this.topH = Math.max(this.touch, 58);
    const h = Math.max(this.touch, 56);
    const gap = 4;
    const avail = view.width - 16;
    const w = Math.max(this.touch, Math.min(64, Math.floor((avail - gap * (types.length - 1)) / Math.max(1, types.length))));
    const total = types.length * w + (types.length - 1) * gap;
    const x0 = Math.round((view.width - total) / 2);
    this.cards = types.map((type, i) => ({ x: x0 + i * (w + gap), y: view.height - h - 6, w, h, type }));
    this.barTop = view.height - h - 14;
  }

  /**
   * Karte unter einem Punkt.
   * @param {number} px @param {number} py
   * @returns {string | null}
   */
  cardAt(px, py) {
    for (const c of this.cards) {
      if (px >= c.x && px <= c.x + c.w && py >= c.y - 8 && py <= c.y + c.h) return c.type;
    }
    return null;
  }

  /**
   * Liegt der Punkt auf der Oberfläche (kein Absetzen dort)?
   * @param {number} px @param {number} py @param {number} width
   * @param {boolean} withBar
   */
  covers(px, py, width, withBar) {
    if (withBar && py >= this.barTop) return true;
    const x = this.flip ? width - px : px;
    if (py <= this.topH && (x < 150 || x > width - 130 || Math.abs(px - width / 2) < 80)) return true;
    return false;
  }

  /**
   * Obere Zeile.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number}} view
   * @param {HudState} s
   */
  drawTop(ctx, view, s) {
    this.drawLeft(ctx, s, view.width);
    this.drawCenter(ctx, view.width / 2, s);
    this.coinTarget = { x: view.width / 2 - 50, y: 46 };
    if (s.loot) {
      const right = this.flip ? 8 + 96 : view.width - 8;
      const y = this.touch + 14;
      this.coinTarget = { x: right - 84, y: y + 10 };
      const k = s.lootPop ?? 1;
      ctx.save();
      ctx.translate(right - 48, y + 18);
      ctx.scale(k, k);
      ctx.translate(-(right - 48), -(y + 18));
      this.drawLoot(ctx, right, y, s.loot);
      ctx.restore();
    }
  }

  /** @param {CanvasRenderingContext2D} ctx @param {HudState} s @param {number} width */
  drawLeft(ctx, s, width) {
    const w = Math.max(120, pixelWidth(ctx, s.title, 10) + 16);
    const h = s.lives ? 58 : 38;
    const x0 = this.flip ? width - 6 - w : 6;
    pixelPanel(ctx, x0, 6, w, h);
    pixelText(ctx, s.title, x0 + 8, 17, { size: 10 });
    pixelText(ctx, s.replay ? `Ante ${s.ante} · Replay` : `Ante ${s.ante}`, x0 + 8, 32, { size: 8, color: UI.dim });
    if (!s.lives) return;
    const labels = ['Du', 'Gegner'];
    let x = x0 + 8;
    s.lives.forEach((n, side) => {
      pixelText(ctx, labels[side], x, 48, { size: 6, color: UI.dim });
      x += pixelWidth(ctx, labels[side], 6) + 8;
      const shown = Math.max(n, Math.min(CONFIG.match.lives.max, 3));
      for (let i = 0; i < shown; i++) drawHeart(ctx, x + i * 9, 48, 1, i < n);
      x += shown * 9 + 10;
    });
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} cx @param {HudState} s */
  drawCenter(ctx, cx, s) {
    const left = Math.max(0, s.secondsLeft);
    const urgent = left <= CONFIG.battleUi.urgentSeconds && !s.replay;
    const pulse = urgent ? 1 + 0.12 * Math.max(0, Math.sin((s.timeMs / 1000) * Math.PI * 2)) : 1;
    const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    ctx.save();
    ctx.translate(Math.round(cx), 22);
    ctx.scale(pulse, pulse);
    pixelText(ctx, text, 0, 0, { size: 20, align: 'center', color: urgent ? UI.red : UI.text });
    ctx.restore();
    const pk = s.percentPop ?? 1;
    ctx.save();
    ctx.translate(cx - 50, 46);
    ctx.scale(pk, pk);
    pixelText(ctx, `${s.percent} %`, 16, 0, { size: 10, align: 'right', color: pk > 1.05 ? UI.gold : UI.text });
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const since = s.starSince[i];
      const age = since < 0 ? 1e9 : s.timeMs - since;
      const k = age < 300 ? 1 + 0.8 * (1 - age / 300) : 1;
      drawStarBurst(ctx, Math.round(cx - 12 + i * 22), 46, age);
      ctx.save();
      ctx.translate(Math.round(cx - 12 + i * 22), 46);
      ctx.scale(k, k);
      drawStar(ctx, 0, 0, 2, s.stars[i]);
      ctx.restore();
    }
  }

  /**
   * Live-Beute unter dem Aufgeben-Knopf (rechtsbündig).
   * @param {CanvasRenderingContext2D} ctx @param {number} right @param {number} y
   * @param {{gold: number, energy: number}} loot
   */
  drawLoot(ctx, right, y, loot) {
    pixelPanel(ctx, right - 96, y, 96, 36);
    drawResource(ctx, 'gold', right - 84, y + 10, 2);
    pixelText(ctx, String(loot.gold), right - 8, y + 10, { size: 8, align: 'right', color: UI.gold });
    drawResource(ctx, 'energy', right - 84, y + 26, 2);
    pixelText(ctx, String(loot.energy), right - 8, y + 26, { size: 8, align: 'right', color: UI.energy });
  }

  /**
   * Truppenleiste.
   * @param {CanvasRenderingContext2D} ctx
   * @param {TroopCard[]} cards
   * @param {string | null} selected
   * @param {(ctx: CanvasRenderingContext2D, type: string, level: number, x: number, y: number, scale: number) => void} icon
   */
  drawTroopBar(ctx, cards, selected, icon) {
    for (const c of this.cards) {
      const card = cards.find((k) => k.type === c.type);
      if (!card) continue;
      const empty = card.count <= 0;
      const lift = c.type === selected && !empty ? 8 : 0;
      const y = c.y - lift;
      pixelPanel(ctx, c.x, y, c.w, c.h, lift ? '#6a5236' : UI.panel, lift ? UI.gold : UI.panelLight);
      const art = TROOP_ART[c.type];
      const scale = Math.min(1, (c.h - 22) / (art.box.ay * (art.scale ?? 1) * 0.85));
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x + 1, y + 1, c.w - 2, c.h - 2);
      ctx.clip();
      icon(ctx, c.type, card.level, c.x + c.w / 2, y + c.h - 16, scale);
      if (empty) {
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#808080';
        ctx.fillRect(c.x, y, c.w, c.h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(20, 14, 10, 0.55)';
        ctx.fillRect(c.x, y, c.w, c.h);
      }
      ctx.restore();
      pixelText(ctx, `St.${card.level}`, c.x + 4, y + 8, { size: 6, color: empty ? UI.dim : UI.gold });
      pixelText(ctx, `×${card.count}`, c.x + c.w / 2, y + c.h - 7, { size: 8, align: 'center', color: empty ? UI.dim : UI.text });
    }
  }
}
