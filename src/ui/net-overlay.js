/**
 * Liegt im Netz-Match über jeder Szene (Prompt 22):
 *   - Banner: «[Name] hat die Verbindung verloren – warte bis 60 s» mit
 *     Countdown, «Keine Verbindung …» für das eigene Gerät
 *   - nur im Entwicklermodus: Knopf «Netz-Test» mit Funkloch (10 s), «App
 *     schliessen» (Rückkehr übers Titelbild), Bots trennen/verbinden und
 *     «Log kopieren»
 * Nur Bedienung und Anzeige, nie Spiellogik.
 */
import { CONFIG } from '../config.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';
import { defaultStore, devMode } from './match-save.js';
import { NETLOG, copyText } from '../net/net-log.js';

/**
 * @typedef {object} NetDevTools
 * @property {() => void} drop       eigenes Funkloch (devDropSeconds)
 * @property {() => void} close      «App schliessen» (ohne Verlassen)
 * @property {() => Array<{name: string, online: boolean, toggle: () => void}>} bots
 */

export class NetOverlay {
  /**
   * @param {{banner: () => string[], dev: NetDevTools, toast?: (msg: string) => void}} o
   */
  constructor(o) {
    this.banner = o.banner;
    this.dev = o.dev;
    this.toast = o.toast ?? (() => {});
    this.store = defaultStore();
    this.open = false;
    this.toggleButton = new PixelButton('Netz-Test', () => {
      this.open = !this.open;
      if (this.open) this.makeBotButtons();
    }, { fill: UI.energyDark, light: UI.energy });
    this.dropButton = new PixelButton(`Funkloch ${CONFIG.net.devDropSeconds} s`, () => { this.open = false; this.dev.drop(); });
    this.closeButton = new PixelButton('App schliessen', () => { this.open = false; this.dev.close(); }, { fill: UI.redDark, light: '#e88' });
    this.logButton = new PixelButton('Log kopieren', () => this.copyLog(), { fill: '#5a4a3a', light: '#9a8a7a' });
    /** @type {PixelButton[]} */
    this.botButtons = [];
  }

  /** Knöpfe für die Fake-Bots (beim Öffnen, damit ein Tipp sie nicht neu anlegt). */
  makeBotButtons() {
    this.botButtons = this.dev.bots().map((b) => new PixelButton(`${b.name}: ${b.online ? 'trennen' : 'verbinden'}`,
      () => { this.open = false; b.toggle(); }, b.online ? { fill: '#4a4038', light: '#6a6058' } : {}));
  }

  async copyLog() {
    const ok = await copyText(NETLOG.text());
    this.toast(ok ? `Log kopiert (${NETLOG.entries.length} Einträge)` : 'Kopieren ging nicht');
  }

  /** Aktive Knöpfe. */
  buttons() {
    if (!devMode(this.store)) return [];
    if (!this.open) return [this.toggleButton];
    return [this.toggleButton, this.dropButton, this.closeButton, ...this.botButtons, this.logButton];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e @returns {boolean} verarbeitet? */
  pointer(e) {
    for (const b of this.buttons()) if (b.handle(e)) return true;
    return false;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{width: number, height: number, scale: number}} view
   */
  render(ctx, view) {
    const lines = this.banner();
    const w = Math.min(view.width - 20, 420);
    let y = Math.round(view.height * 0.2);
    for (const line of lines.slice(0, 3)) {
      pixelPanel(ctx, (view.width - w) / 2, y, w, 18, UI.redDark, '#e88');
      pixelText(ctx, line, view.width / 2, y + 9, { size: 6, align: 'center' });
      y += 22;
    }
    if (!devMode(this.store)) return;
    const t = Math.max(18, Math.round(minTouch(view) * 0.7));
    const x = 54;
    this.toggleButton.place(x, view.height * 0.62, 92, t);
    if (this.open) {
      const list = [this.dropButton, this.closeButton, ...this.botButtons, this.logButton];
      const top = view.height * 0.62 - (list.length * (t + 4));
      pixelPanel(ctx, x - 54, top - t / 2 - 6, 140, list.length * (t + 4) + 8);
      list.forEach((b, i) => b.place(x + 16, top + i * (t + 4), 124, t));
    }
    for (const b of this.buttons()) b.render(ctx);
  }
}
