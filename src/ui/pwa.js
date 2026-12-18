/**
 * Service Worker anmelden und «Update verfügbar – neu laden» anzeigen
 * (Prompt 25). Die Leiste liegt über jeder Szene; ein Tipp auf «Neu laden»
 * aktiviert den wartenden Service Worker, danach lädt die Seite neu.
 */
import { PixelButton, UI } from './pixel-ui.js';
import { pixelText } from './pixel-font.js';
import { TEXT } from './texts.js';

export class UpdateBanner {
  constructor() {
    /** @type {ServiceWorker | null} wartende neue Version */
    this.waiting = null;
    this.button = new PixelButton(TEXT.title.reload, () => this.apply());
    this.reloading = false;
  }

  /** @returns {boolean} sichtbar */
  get visible() {
    return this.waiting !== null;
  }

  /** Neue Version aktivieren und neu laden. */
  apply() {
    if (!this.waiting) return;
    this.waiting.postMessage({ type: 'skipWaiting' });
    this.waiting = null;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number}} view
   */
  render(ctx, view) {
    if (!this.visible) return;
    const w = Math.min(view.width - 16, 360);
    const h = 40;
    const x = view.width / 2 - w / 2;
    const y = 6; // oben: verdeckt keine Knöpfe der Szenen
    ctx.fillStyle = 'rgba(18, 12, 8, 0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = UI.gold;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    pixelText(ctx, TEXT.title.updateReady, x + 10, y + h / 2, { size: 7, color: '#f6e7c4' });
    this.button.place(x + w - 58, y + h / 2, 100, 30);
    this.button.render(ctx);
  }

  /**
   * @param {import('./pointer.js').GamePointerEvent} e
   * @returns {boolean} verarbeitet
   */
  pointer(e) {
    return this.visible && this.button.handle(e);
  }
}

/**
 * Service Worker anmelden (nur über http(s), nicht in Tests).
 * @param {UpdateBanner} banner
 */
export async function registerServiceWorker(banner) {
  const sw = globalThis.navigator?.serviceWorker;
  if (!sw || !/^https?:$/.test(location.protocol)) return;
  // Store-App: Dateien liegen in der App, Updates kommen über den Store
  if (/** @type {any} */ (globalThis).Capacitor?.isNativePlatform?.()) return;
  try {
    const reg = await sw.register('sw.js');
    const offer = () => { if (reg.waiting && sw.controller) banner.waiting = reg.waiting; };
    offer();
    reg.addEventListener('updatefound', () => {
      reg.installing?.addEventListener('statechange', offer);
    });
    // nach «Neu laden»: neuer Service Worker übernimmt → Seite neu laden
    sw.addEventListener('controllerchange', () => {
      if (banner.reloading) return;
      banner.reloading = true;
      location.reload();
    });
    // ab und zu nach einer neuen Version schauen (z. B. nach dem Aufwecken)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  } catch {
    // z. B. in einer Vorschau ohne Service-Worker-Erlaubnis: Spiel läuft trotzdem
  }
}
