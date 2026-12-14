/**
 * Tutorial-Leiste in Bauphase A von Ante 1 (SPEC 8, Option «normal»):
 *   1. Gratis-Kanone platzieren (am Finger wie im Shop, Häkchen = gratis)
 *   2. Kanone gratis auf Stufe 2 upgraden
 *   3. 3 Krieger gratis ausbilden
 * Erst danach ist «Bereit» möglich. Alles über den actionSink.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';

/** @param {any} match @param {any} side */
export function tutorialStep(match, side) {
  if (match.tutorialMode !== 'normal' || match.ante !== 1 || match.phase !== 'buildA') return 0;
  const t = side.tutorial;
  if (!t.kanone) return 1;
  if (!t.upgrade) return 2;
  if (!t.troops) return 3;
  return 0;
}

const STEPS = Object.freeze({
  1: { text: 'Platziere deine Gratis-Kanone.', button: 'Kanone holen' },
  2: { text: 'Baue die Kanone gratis auf Stufe 2 aus.', button: 'Gratis-Upgrade' },
  3: { text: 'Bilde 3 Krieger gratis aus.', button: '3 Krieger' },
});

export class TutorialBar {
  /**
   * @param {{scene: () => any, celebrate: (ids: number[]) => void, toast: (t: string, e?: boolean) => void}} host
   */
  constructor(host) {
    this.host = host;
    this.button = new PixelButton('', () => this.press(), { fill: UI.goldDark, light: UI.gold });
    this.button.visible = false;
  }

  press() {
    const s = this.host.scene();
    const side = s.host.side;
    const step = tutorialStep(s.host.match, side);
    if (step === 1) {
      s.panel = null;
      s.placer.startNew(CONFIG.tutorial.freeBuilding, null);
      if (s.placer.held) s.placer.held.tutorial = true;
      return;
    }
    const type = step === 2 ? 'tutorialUpgrade' : 'tutorialTrain';
    const r = s.sink.apply({ type });
    if (!r.ok) { this.host.toast(r.reason ?? 'Geht nicht.'); return; }
    if (step === 2) this.host.celebrate([side.tutorial.kanoneId]);
    else this.host.toast('3 Krieger sind bereit!', false);
    if (tutorialStep(s.host.match, s.host.side) === 0) this.host.toast('Tutorial geschafft – jetzt «Bereit»!', false);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  handle(e) {
    return this.button.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    const s = this.host.scene();
    const step = tutorialStep(s.host.match, s.host.side);
    const busy = s.placer.held?.tutorial;
    this.button.visible = step > 0 && !busy;
    if (step === 0) return;
    const t = minTouch(view);
    const info = STEPS[/** @type {1|2|3} */ (step)];
    const w = Math.min(view.width - 260, 360);
    const x = view.width / 2 - w / 2;
    const y = 40;
    pixelPanel(ctx, x, y, w, t + 10, '#3a2e10', UI.gold);
    pixelText(ctx, `Tutorial ${step}/3`, x + 8, y + 10, { size: 6, color: UI.gold });
    pixelText(ctx, busy ? 'Ziehen, dann Häkchen.' : info.text, x + 8, y + 24, { size: 5 });
    this.button.label = info.button;
    this.button.place(x + w - 66, y + (t + 10) / 2, 120, t);
    this.button.render(ctx);
  }
}
