/**
 * Stresstest-Szene (Prompt 25): 70 Krieger, ein Steingolem und sechs Heiler
 * (volle Forschung) greifen ein volles Rathaus-5-Dorf mit 75 Mauern an.
 * Alle Effekte an (Wackeln, Schadenszahlen; Partikel/Leuchten nach Qualität).
 * Der Kampf startet nach dem Ende von selbst neu, damit man lange messen kann.
 * Die Leistungsanzeige (src/ui/perf-meter.js) ist hier immer sichtbar.
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';
import { FIELD_SIZE } from '../core/grid.js';
import { createBattle, queueDeploy, step } from '../core/battle.js';
import { stressDeployPlan, stressParams } from '../core/stress-village.js';
import { SceneRenderer } from '../render/scene-renderer.js';
import { SETTINGS, cycleQuality } from './settings.js';
import { PERF } from './perf-meter.js';

const PLAYER_ID = 1;
const TOP = 26;

export class StressScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.buttons = [
      new Button('Zurück', () => scenes.go('sandbox')),
      new Button('Neustart', () => this.start()),
      new Button('', () => { cycleQuality(); }),
    ];
    this.renderer = new SceneRenderer(25);
    // alle Effekte an; Partikel und Leuchten folgen der Grafikqualität
    this.renderer.fx.options = {
      shake: true, numbers: true,
      get particles() { return SETTINGS.particles; },
      get glow() { return SETTINGS.glow; },
    };
    this.cameraReady = false;
    /** Gespielte Durchgänge seit dem Öffnen */
    this.rounds = 0;
    this.params = stressParams();
    this.start();
  }

  /** Frischer Stresskampf mit allen Absetzungen eingeplant. */
  start() {
    this.battle = createBattle(this.params);
    for (const d of stressDeployPlan(this.battle.grid, FIELD_SIZE)) {
      queueDeploy(this.battle, { playerId: PLAYER_ID, ...d });
    }
    /** @type {Map<number, {x: number, y: number}>} Positionen vor dem letzten Tick */
    this.prev = new Map();
    this.rounds += 1;
  }

  enter() {
    for (const b of this.buttons) b.pressedBy = null;
    PERF.forceVisible = true;
  }

  exit() {
    PERF.forceVisible = false;
  }

  tick() {
    if (this.battle.ended) {
      this.start();
      return;
    }
    this.prev.clear();
    for (const t of this.battle.troops) this.prev.set(t.id, { x: t.x, y: t.y });
    step(this.battle);
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) {
    if (this.renderer.camera.contains(e.x, e.y)) this.renderer.camera.onWheel(e);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.buttons) if (b.handle(e)) return;
    this.renderer.camera.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    this.renderer.camera.setViewport(0, TOP, width, height - TOP);
    if (!this.cameraReady) {
      this.renderer.camera.reset();
      this.cameraReady = true;
    }
    this.renderer.frame();
    this.renderer.renderBattle(ctx, this.battle, this.prev, alpha, { attacker: 'blau' });
    const b = this.battle;
    ctx.fillStyle = THEME.text;
    ctx.font = `bold 13px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Stresstest #${this.rounds} · ${b.troops.length} Truppen · ${b.percent} %`, 8, TOP / 2);
    this.buttons[2].label = `Grafik: ${SETTINGS.quality}`;
    this.buttons.forEach((btn, i) => {
      btn.place(width - 60 - i * 104, height - 24, 96, 36);
      btn.render(ctx);
    });
  }
}
