/**
 * Credits (Veröffentlichung): wer das Spiel gemacht hat, Schrift und
 * Bibliotheken mit Lizenz, dazu Knöpfe zu Datenschutz, Impressum und den
 * Lizenztexten. Die Seiten öffnen sich in einem neuen Tab (in der App im
 * selben Fenster; «Zurück» führt wieder ins Spiel).
 */
import { CONFIG } from '../../config.js';
import { pixelText } from '../pixel-font.js';
import { UI, minTouch } from '../pixel-ui.js';
import { TEXT } from '../texts.js';
import { BTN, MenuButton, drawMenuBackground, inkText, parchment, woodPanel, wrapText } from './menu-style.js';

const C = TEXT.credits;

/**
 * Öffnet eine Seite neben dem Spiel (privacy.html usw.).
 * @param {string} page relativer Pfad
 */
export function openPage(page) {
  if (typeof window === 'undefined') return;
  const url = new URL(page, window.location.href).href;
  const native = /** @type {any} */ (window).Capacitor?.isNativePlatform?.();
  if (native) window.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

export class CreditsScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.privacyButton = new MenuButton(C.privacy, () => openPage('privacy.html'), BTN.gold);
    this.imprintButton = new MenuButton(C.imprint, () => openPage('impressum.html'));
    this.licenseButton = new MenuButton(C.licenses, () => openPage('LICENSES/README.md'));
    this.backButton = new MenuButton(TEXT.common.back, () => scenes.go('title'));
    /** @type {((e: KeyboardEvent) => void) | null} */
    this.keys = null;
  }

  get buttons() {
    return [this.privacyButton, this.imprintButton, this.licenseButton, this.backButton];
  }

  enter() {
    this.scenes.ticker = null;
    for (const b of this.buttons) b.pressedBy = null;
    if (typeof window !== 'undefined') {
      this.keys = (e) => { if (e.key === 'Escape') this.scenes.go('title'); };
      window.addEventListener('keydown', this.keys);
    }
  }

  exit() {
    if (this.keys && typeof window !== 'undefined') window.removeEventListener('keydown', this.keys);
    this.keys = null;
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.buttons) if (b.handle(e)) return;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    drawMenuBackground(ctx, view);
    const panel = { x: 10, y: 14, w: width - 20, h: height - t - 30 };
    woodPanel(ctx, panel.x, panel.y, panel.w, panel.h, { title: C.title });
    const box = { x: panel.x + 14, y: panel.y + 18, w: panel.w - 28, h: panel.h - 28 };
    const size = box.w < 420 ? 6 : 8;
    const lines = C.lines(CONFIG.net.gameVersion).flatMap((s) => wrapText(ctx, s, box.w - 24, size));
    const lh = size + 6;
    parchment(ctx, box.x, box.y, box.w, Math.min(box.h, lines.length * lh + 14));
    lines.forEach((l, i) => {
      const y = box.y + 12 + i * lh;
      if (y < box.y + box.h - 4) inkText(ctx, l, box.x + 10, y, { size });
    });
    const by = height - t / 2 - 8;
    const bw = Math.min(130, (width - 20 - 3 * 8) / 4);
    this.buttons.forEach((b, i) => b.place(10 + bw / 2 + i * (bw + 8), by, bw, t));
    for (const b of this.buttons) b.render(ctx);
    pixelText(ctx, TEXT.title.version(CONFIG.net.gameVersion), width - 8, height - 6, { size: 6, align: 'right', color: UI.dim });
  }
}
