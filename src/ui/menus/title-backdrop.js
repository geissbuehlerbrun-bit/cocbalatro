/**
 * Animierter Hintergrund des Titelbildschirms (Prompt 24): ein Kobold-Lager,
 * über das eine kleine Armee marschiert – ein echter, deterministischer
 * Kampf in halber Geschwindigkeit, der nach dem Ende mit dem nächsten Lager
 * neu beginnt. Darüber ein langsamer Tag-Nacht-Wechsel (Farbschleier,
 * nachts Sterne). Kein Ton.
 */
import { CONFIG } from '../../config.js';
import { createBattle, step } from '../../core/battle.js';
import { buildKoboldVillage } from '../../core/kobold.js';
import { queueSimpleAttack } from '../../core/kobold-bot.js';
import { KOBOLD_LAYOUTS } from '../../../data/kobold-layouts.js';
import { SceneRenderer } from '../../render/scene-renderer.js';
import { SETTINGS } from '../settings.js';

const M = CONFIG.menus;
const PLAYER = 1;
const REST_TICKS = 20; // nach dem Ende kurz stehen lassen

/** Tageszeit-Farben: [Anteil des Tags, Farbe, Deckkraft]. */
const SKY = [
  [0.0, '20, 24, 70', 0.55], // Nacht
  [0.2, '255, 140, 60', 0.18], // Morgenrot
  [0.3, '255, 255, 255', 0], // Tag
  [0.65, '255, 255, 255', 0],
  [0.75, '200, 80, 120', 0.22], // Abend
  [0.85, '20, 24, 70', 0.55], // Nacht
  [1.0, '20, 24, 70', 0.55],
];

/**
 * Farbschleier zur Tageszeit.
 * @param {number} f 0 … 1 (Anteil des Zyklus)
 * @returns {{rgb: string, alpha: number, night: number}}
 */
export function skyAt(f) {
  let i = 0;
  while (i < SKY.length - 2 && f > SKY[i + 1][0]) i++;
  const [f0, c0, a0] = SKY[i];
  const [f1, c1, a1] = SKY[i + 1];
  const k = f1 > f0 ? Math.min(1, Math.max(0, (f - f0) / (f1 - f0))) : 0;
  const mix = (/** @type {string} */ a, /** @type {string} */ b) => {
    const x = a.split(',').map(Number);
    const y = b.split(',').map(Number);
    return x.map((v, j) => Math.round(v + (y[j] - v) * k)).join(', ');
  };
  const alpha = /** @type {number} */ (a0) + (/** @type {number} */ (a1) - /** @type {number} */ (a0)) * k;
  const night = f < 0.2 ? 1 - f / 0.2 : f > 0.75 ? Math.min(1, (f - 0.75) / 0.1) : 0;
  return { rgb: mix(/** @type {string} */ (c0), /** @type {string} */ (c1)), alpha, night };
}

export class TitleBackdrop {
  constructor() {
    this.renderer = new SceneRenderer(11);
    this.renderer.fx.options = { shake: false, numbers: false, get particles() { return SETTINGS.particles; }, get glow() { return SETTINGS.glow; } };
    this.round = 0;
    this.ticks = 0;
    this.rest = 0;
    /** @type {any} */
    this.battle = null;
    this.prev = new Map();
    this.start();
  }

  /** Nächstes Lager, neue Armee. */
  start() {
    const layouts = KOBOLD_LAYOUTS.lager;
    const layout = layouts[this.round % layouts.length];
    const ante = 1 + (this.round % 3);
    this.round += 1;
    this.battle = createBattle({
      defenderVillage: buildKoboldVillage('lager', layout.id, ante), attackerArmy: { troops: { ...M.titleArmy } },
      seed: 7 + this.round, mode: 'kobold', durationSeconds: CONFIG.timers.koboldCamp,
    });
    queueSimpleAttack(this.battle, PLAYER);
    this.prev = new Map();
    this.rest = 0;
    this.renderer.camera.reset();
  }

  /** Ein Logik-Tick (10 pro Sekunde); der Kampf läuft halb so schnell. */
  tick() {
    this.ticks += 1;
    if (this.battle.ended) {
      this.rest += 1;
      if (this.rest > REST_TICKS / M.titleSpeed) this.start();
      return;
    }
    if (this.ticks % Math.round(1 / M.titleSpeed) !== 0) return;
    this.prev = new Map(this.battle.troops.map((/** @type {any} */ t) => [t.id, { x: t.x, y: t.y }]));
    step(this.battle);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view
   * @param {number} alpha @param {number} now ms
   */
  render(ctx, view, alpha, now) {
    const cam = this.renderer.camera;
    cam.setViewport(0, 0, view.width, view.height);
    const fit = cam.fitZoom();
    // langsames Atmen der Kamera
    cam.zoom = fit * (1.25 + 0.05 * Math.sin(now / 9000));
    this.renderer.frame();
    const k = this.battle.ended ? 1 : ((this.ticks % Math.round(1 / M.titleSpeed)) + alpha) * M.titleSpeed;
    this.renderer.renderBattle(ctx, this.battle, this.prev, Math.min(1, k), { redZone: false, attacker: 'blau' });
    this.drawSky(ctx, view, now);
  }

  /** Tag-Nacht-Schleier und Sterne. @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} now */
  drawSky(ctx, view, now) {
    const sky = skyAt((now % M.titleDayMs) / M.titleDayMs);
    if (sky.alpha > 0) {
      ctx.fillStyle = `rgba(${sky.rgb}, ${sky.alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, view.width, view.height);
    }
    if (sky.night > 0.05) {
      for (let i = 0; i < 40; i++) {
        const x = (i * 97.3) % view.width;
        const y = (i * 37.1) % (view.height * 0.35);
        const tw = 0.5 + 0.5 * Math.sin(now / 600 + i * 1.7);
        ctx.fillStyle = `rgba(255, 250, 220, ${(sky.night * tw * 0.9).toFixed(3)})`;
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
    }
  }
}
