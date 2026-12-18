/**
 * Kampf-Effekte, die sich gut anfühlen (nur Anzeige, Bildschirm-Koordinaten):
 *   - Druckwelle unter jedem zerstörten Gebäude
 *   - Münzen fliegen vom Gebäude in die Beute-Anzeige (bzw. zur Prozentzahl),
 *     jede kommt mit einem Pling an, die Anzeige hüpft
 *   - Prozentzahl hüpft, wenn sie steigt
 * Liest nur battle.events (eigener Zeiger) und die Kamera; ändert nichts am
 * Kampf. Zufall nur für die Optik (src/ui, nicht src/core).
 */
import { CONFIG } from '../config.js';
import { worldToScreen } from '../render/iso.js';
import { UI } from './pixel-ui.js';
import { UI_EVENTS } from './ui-events.js';

const J = CONFIG.juice;
/** Ereignisse, die älter sind (Ticks), werden beim Nachholen übersprungen. */
const MAX_LAG_TICKS = 15;

/**
 * @typedef {object} Coin
 * @property {number} x0 @property {number} y0 Start (Bildschirm)
 * @property {number} lift Bogenhöhe
 * @property {number} t0 Startzeit (ms)
 * @property {string} color
 * @property {number} spin Phase der Drehung
 */

export class BattleJuice {
  constructor() {
    /** @type {any} */
    this.battle = null;
    this.cursor = 0;
    /** @type {Coin[]} */
    this.coins = [];
    /** @type {Array<{fx: number, fy: number, size: number, t0: number}>} */
    this.waves = [];
    /** Ziel der Münzen (Bildschirm), von der Szene pro Bild gesetzt */
    this.target = { x: 0, y: 0 };
    /** ms der letzten angekommenen Münze (Anzeige hüpft) */
    this.lootPulse = -1e9;
    this.percentPulse = -1e9;
    this.lastPercent = 0;
    /** Münzen in Folge (Tonhöhe steigt) */
    this.streak = 0;
    this.lastArrival = -1e9;
  }

  /** @param {any} battle */
  reset(battle) {
    this.battle = battle;
    this.cursor = battle?.events?.length ?? 0;
    this.coins = [];
    this.waves = [];
    this.lastPercent = battle?.percent ?? 0;
  }

  /**
   * Neue Ereignisse lesen und Münzen/Wellen anlegen.
   * @param {any} battle @param {import('../render/camera.js').Camera} cam
   * @param {number} now ms @param {boolean} withEnergy Beute hat Energie
   */
  update(battle, cam, now, withEnergy) {
    if (battle !== this.battle || battle.events.length < this.cursor) this.reset(battle);
    const ev = battle.events;
    for (; this.cursor < ev.length; this.cursor++) {
      const e = ev[this.cursor];
      if (e.t !== 'destroyed' || e.tick < battle.tick - MAX_LAG_TICKS) continue;
      const b = battle.buildingById.get(e.id);
      if (!b) continue;
      this.waves.push({ fx: b.x + b.size / 2, fy: b.y + b.size / 2, size: b.size, t0: now });
      if (CONFIG.buildings[b.type]?.category === 'wall') continue;
      const p = worldToScreen(b.x + b.size / 2, b.y + b.size / 2, 8, cam);
      const n = Math.min(J.maxCoins, J.coinsPerSize * b.size);
      for (let i = 0; i < n; i++) {
        this.coins.push({
          x0: p.x + (Math.random() - 0.5) * 14 * b.size * cam.zoom * 0.5,
          y0: p.y + (Math.random() - 0.5) * 6 * b.size * cam.zoom * 0.5,
          lift: 30 + Math.random() * 40,
          t0: now + i * J.coinStaggerMs,
          color: withEnergy && i % 3 === 2 ? UI.energy : UI.gold,
          spin: Math.random() * Math.PI * 2,
        });
      }
    }
    if (battle.percent > this.lastPercent) this.percentPulse = now;
    this.lastPercent = battle.percent;
    this.waves = this.waves.filter((w) => now - w.t0 < J.shockwaveMs);
    this.coins = this.coins.filter((c) => {
      if (now - c.t0 < J.coinFlyMs) return true;
      this.arrive(now);
      return false;
    });
  }

  /** Eine Münze ist angekommen. @param {number} now */
  arrive(now) {
    this.streak = now - this.lastArrival < 400 ? this.streak + 1 : 0;
    this.lastArrival = now;
    this.lootPulse = now;
    UI_EVENTS.coin(this.streak);
  }

  /**
   * Hüpf-Faktor einer Anzeige (1 = Ruhe).
   * @param {number} since ms @param {number} now @param {number} [amount]
   */
  static pop(since, now, amount = 0.35) {
    const k = (now - since) / J.popMs;
    if (k < 0 || k >= 1) return 1;
    return 1 + amount * Math.sin(k * Math.PI) * (1 - k * 0.5);
  }

  /**
   * Druckwellen unter der Oberfläche zeichnen (über der Welt).
   * @param {CanvasRenderingContext2D} ctx @param {import('../render/camera.js').Camera} cam @param {number} now
   */
  drawWaves(ctx, cam, now) {
    for (const w of this.waves) {
      const k = (now - w.t0) / J.shockwaveMs;
      const p = worldToScreen(w.fx, w.fy, 0, cam);
      const r = (10 + w.size * 18 * (1 - (1 - k) ** 3)) * cam.zoom;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.strokeStyle = '#fff4d6';
      ctx.lineWidth = Math.max(1, 4 * (1 - k) * cam.zoom);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Fliegende Münzen (über der Oberfläche).
   * @param {CanvasRenderingContext2D} ctx @param {number} now
   */
  drawCoins(ctx, now) {
    const { x: tx, y: ty } = this.target;
    for (const c of this.coins) {
      const k = (now - c.t0) / J.coinFlyMs;
      if (k < 0) continue;
      // erst hochspringen, dann beschleunigt zum Ziel
      const e = k * k * (3 - 2 * k) * k;
      const pop = Math.sin(Math.min(1, k * 2.2) * Math.PI) * c.lift * (1 - k);
      const x = c.x0 + (tx - c.x0) * e;
      const y = c.y0 + (ty - c.y0) * e - pop;
      const r = 5 * (1 - 0.35 * k);
      drawCoin(ctx, x, y, r, c.color, c.spin + now / 70);
    }
  }
}

/**
 * Eine glänzende, sich drehende Münze.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y
 * @param {number} r @param {string} color @param {number} spin
 */
export function drawCoin(ctx, x, y, r, color, spin) {
  const w = Math.max(0.25, Math.abs(Math.cos(spin)));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.arc(0.8, 1.2, r, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.4, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, color);
  g.addColorStop(1, shadeOf(color));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 35, 0, 0.6)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

/** Dunklere Randfarbe zur Münzfarbe. @param {string} color */
function shadeOf(color) {
  return color === UI.energy ? '#4c2fa8' : '#b07a10';
}

/**
 * Strahlen hinter einem gerade verdienten Stern.
 * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} age ms
 */
export function drawStarBurst(ctx, x, y, age) {
  const k = age / J.starBurstMs;
  if (k < 0 || k >= 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(k * 1.2);
  ctx.globalAlpha = (1 - k) * 0.9;
  ctx.fillStyle = UI.gold;
  const len = 10 + 26 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(0, -len);
    ctx.lineTo(2, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
