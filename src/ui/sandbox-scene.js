/**
 * Test-Szene mit Knöpfen zu den Werkzeugen (Pfad, Kampf, Galerie, Bauphase,
 * Sound-Test, Stresstest). Zeigt Tick-Zähler, ein interpoliert bewegtes Quadrat
 * (prüft Logik-Ticks vs. Zeichnen) und alle aktiven Finger.
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';
import { CONFIG } from '../config.js';

/** Schritt des Testquadrats pro Tick in Spieleinheiten (nur Anzeige). */
const DEMO_STEP = 12;

export class SandboxScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.backButton = new Button('Zurück', () => scenes.go('title'));
    this.pathButton = new Button('Pfad-Test', () => scenes.go('debug-path'));
    this.battleButton = new Button('Kampf-Test', () => scenes.go('debug-battle'));
    this.galleryButton = new Button('Galerie', () => scenes.go('gallery'));
    this.buildButton = new Button('Bauphase testen', () => scenes.go('build'));
    this.soundButton = new Button('Sound-Test', () => scenes.go('sound-test'));
    this.stressButton = new Button('Stresstest', () => scenes.go('stress'));
    this.ticks = 0;
    this.boxX = 0;
    this.prevBoxX = 0;
    /** @type {import('./pointer.js').PointerInfo[]} */
    this.pointers = [];
  }

  enter() {
    this.ticks = 0;
    this.boxX = 0;
    this.prevBoxX = 0;
    this.pointers = [];
    this.backButton.pressedBy = null;
    this.pathButton.pressedBy = null;
    this.battleButton.pressedBy = null;
    this.galleryButton.pressedBy = null;
    this.buildButton.pressedBy = null;
    this.soundButton.pressedBy = null;
    this.stressButton.pressedBy = null;
  }

  tick() {
    this.ticks += 1;
    const travel = Math.max(1, this.scenes.view.width - 40);
    this.prevBoxX = this.boxX;
    this.boxX = (this.boxX + DEMO_STEP) % travel;
    if (this.boxX < this.prevBoxX) this.prevBoxX = this.boxX; // kein Rücksprung-Wischer
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.backButton.handle(e) || this.pathButton.handle(e) || this.battleButton.handle(e)
      || this.galleryButton.handle(e) || this.buildButton.handle(e) || this.soundButton.handle(e)
      || this.stressButton.handle(e)) return;
    this.pointers = e.type === 'up' || e.type === 'cancel'
      ? e.pointers.filter((p) => p.id !== e.id)
      : e.pointers;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.backgroundLight;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = THEME.text;
    ctx.font = `bold 24px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Sandbox', 16, 14);

    ctx.font = `14px ${THEME.font}`;
    ctx.fillStyle = THEME.textDim;
    const seconds = Math.floor(this.ticks / CONFIG.battle.ticksPerSecond);
    ctx.fillText(`Ticks: ${this.ticks} (${seconds} s)   Finger: ${this.pointers.length}`, 16, 46);

    // Testquadrat: springt 10× pro Sekunde, wird dazwischen weich interpoliert
    const x = this.prevBoxX + (this.boxX - this.prevBoxX) * alpha;
    ctx.fillStyle = THEME.accent;
    ctx.fillRect(20 + x, height / 2 - 10, 20, 20);

    for (const p of this.pointers) {
      ctx.strokeStyle = THEME.text;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.pointers.length === 2) {
      const [a, b] = this.pointers;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    this.backButton.place(width - 70, 32, 110, 36);
    this.backButton.render(ctx);
    this.pathButton.place(width - 70, height - 32, 110, 36);
    this.pathButton.render(ctx);
    this.battleButton.place(width - 190, height - 32, 110, 36);
    this.battleButton.render(ctx);
    this.galleryButton.place(width - 310, height - 32, 110, 36);
    this.galleryButton.render(ctx);
    this.buildButton.place(width - 120, height - 80, 210, 36);
    this.buildButton.render(ctx);
    this.soundButton.place(width - 120, height - 128, 210, 36);
    this.soundButton.render(ctx);
    this.stressButton.place(width - 120, height - 176, 210, 36);
    this.stressButton.render(ctx);
  }
}
