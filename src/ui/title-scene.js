/**
 * Platzhalter-Titelszene: Spielname und Knopf «Testen».
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';

export class TitleScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.testButton = new Button('Testen', () => scenes.go('sandbox'));
  }

  enter() {
    this.testButton.pressedBy = null;
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    this.testButton.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = THEME.accent;
    ctx.font = `bold 56px ${THEME.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Kobold-Raid', width / 2, height * 0.35);

    ctx.fillStyle = THEME.textDim;
    ctx.font = `16px ${THEME.font}`;
    ctx.fillText('Grundgerüst – noch keine Spiellogik', width / 2, height * 0.35 + 44);

    this.testButton.place(width / 2, height * 0.7, 160, 48);
    this.testButton.render(ctx);
  }
}
