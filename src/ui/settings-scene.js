/**
 * Einstellungen: Bildschirmwackeln und Schadenszahlen (settings.js),
 * Anzeige des Entwicklermodus, dort auch der künstliche Netz-Lag (0/150/400 ms).
 * Nur Darstellung bzw. Testwerkzeug, nie Spiellogik.
 */
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';
import { SETTINGS, toggleSetting } from './settings.js';
import { defaultStore, devMode, setDevMode } from './match-save.js';
import { LAG, cycleLag } from '../net/lag.js';

const ROWS = /** @type {const} */ ([
  { key: 'shake', label: 'Bildschirmwackeln', hint: 'bei grossen Explosionen' },
  { key: 'numbers', label: 'Schadenszahlen', hint: 'Zahlen über getroffenen Zielen' },
]);

export class SettingsScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    this.toggles = ROWS.map((r) => new PixelButton('', () => toggleSetting(r.key)));
    this.devButton = new PixelButton('', () => setDevMode(this.store, !devMode(this.store)));
    this.lagButton = new PixelButton('', () => cycleLag());
    this.backButton = new PixelButton('Zurück', () => scenes.go('title'), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.resetButton = new PixelButton('Tutorial-Hinweise zurücksetzen', () => {
      scenes.overlay?.resetHints();
      this.resetAt = performance.now();
    }, { fill: '#8a5a2b', light: '#c08a4a' });
    this.resetAt = -1e9;
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of [...this.toggles, this.resetButton, this.backButton]) if (b.handle(e)) return;
    if (devMode(this.store) && !this.devButton.handle(e)) this.lagButton.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    pixelText(ctx, 'Einstellungen', width / 2, 26, { size: 16, align: 'center', color: UI.gold });
    const w = Math.min(width - 40, 420);
    const x = width / 2 - w / 2;
    const rowH = t + 14;
    const dev = devMode(this.store);
    const n = ROWS.length + (dev ? 2 : 0);
    pixelPanel(ctx, x, 50, w, rowH * n + 10);
    /** @param {PixelButton} b @param {boolean} on @param {string} label @param {string} hint @param {number} i */
    const row = (b, on, label, hint, i) => {
      const cy = 55 + rowH * (i + 0.5);
      pixelText(ctx, label, x + 12, cy - 5, { size: 8 });
      pixelText(ctx, hint, x + 12, cy + 7, { size: 6, color: UI.dim });
      b.label = on ? 'An' : 'Aus';
      Object.assign(b, on ? { fill: UI.green, light: '#8fe39a' } : { fill: '#4a4038', light: '#6a6058' });
      b.place(x + w - 12 - 40, cy, 80, t);
      b.render(ctx);
    };
    ROWS.forEach((r, i) => row(this.toggles[i], SETTINGS[r.key], r.label, r.hint, i));
    if (dev) {
      row(this.devButton, true, 'Entwicklermodus', 'Sandbox im Titel (5x aufs Logo tippen)', ROWS.length);
      row(this.lagButton, LAG.ms > 0, 'Netz-Lag', 'Verzögerung aller Netz-Nachrichten (Test)', ROWS.length + 1);
      this.lagButton.label = `${LAG.ms} ms`;
    }
    const ry = 50 + rowH * n + 10 + t / 2 + 12;
    this.resetButton.place(width / 2, ry, Math.min(w, 300), t);
    this.resetButton.render(ctx);
    const ok = performance.now() - this.resetAt < 2000;
    pixelText(ctx, ok ? 'Knirps erklärt wieder alles beim ersten Mal.' : 'Erstes PvP, Blutmond, Niederlage, Rathaus 2',
      width / 2, ry + t / 2 + 10, { size: 6, align: 'center', color: ok ? UI.green : UI.dim });
    this.backButton.place(width / 2, height - t / 2 - 16, 160, t);
    this.backButton.render(ctx);
  }
}
