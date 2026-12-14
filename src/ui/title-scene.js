/**
 * Titelbildschirm: «Einzelspieler», «Mehrspieler» (grau, kommt bald),
 * «Einstellungen» und – nur im Entwicklermodus – «Sandbox».
 * Entwicklermodus: 5× schnell aufs Logo tippen (CONFIG.singlePlayer.devTaps).
 * Liegt ein gespeichertes Match vor, fragt der Titel «Match fortsetzen?».
 */
import { CONFIG } from '../config.js';
import { THEME } from '../render/theme.js';
import { loadPixelFont, pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch } from './pixel-ui.js';
import { Dialog } from './panels/dialog.js';
import { Toasts } from './toast.js';
import { clearMatch, defaultStore, devMode, loadMatch, setDevMode } from './match-save.js';
import { startSession } from './match-session.js';

const SP = CONFIG.singlePlayer;

export class TitleScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    this.dialog = new Dialog();
    this.toasts = new Toasts();
    this.singleButton = new PixelButton('Einzelspieler', () => scenes.go('match-options'));
    this.multiButton = new PixelButton('Mehrspieler', () => this.toasts.show('Mehrspieler kommt bald!', false),
      { fill: '#4a4038', light: '#6a6058' });
    this.settingsButton = new PixelButton('Einstellungen', () => scenes.go('settings'), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.sandboxButton = new PixelButton('Sandbox', () => scenes.go('sandbox'), { fill: UI.energyDark, light: UI.energy });
    /** @type {number[]} */
    this.taps = [];
    this.logo = { x: 0, y: 0, w: 0, h: 0 };
    loadPixelFont();
  }

  enter() {
    this.scenes.ticker = null;
    this.taps = [];
    this.dialog.close();
    const saved = loadMatch(this.store);
    if (saved) this.askResume(saved);
  }

  /** @param {any} saved */
  askResume(saved) {
    const m = saved.match;
    const diff = SP.difficulties[saved.options.difficulty]?.label ?? '';
    this.dialog.show({
      title: 'Match fortsetzen?',
      lines: [`Ante ${m.ante} gegen KI (${diff})`, `Leben: du ${m.sides[0].lives}, KI ${m.sides[1].lives}`],
      buttons: [
        { label: 'Fortsetzen', onPress: () => { this.dialog.close(); startSession(this.scenes, { saved }); } },
        { label: 'Verwerfen', fill: UI.redDark, onPress: () => { clearMatch(this.store); this.dialog.close(); } },
      ],
    });
  }

  /** Logo antippen: 5× im Zeitfenster schaltet den Entwicklermodus um. */
  tapLogo() {
    const now = performance.now();
    this.taps = this.taps.filter((at) => now - at < SP.devTapWindowMs);
    this.taps.push(now);
    if (this.taps.length < SP.devTaps) return;
    this.taps = [];
    const on = !devMode(this.store);
    setDevMode(this.store, on);
    this.toasts.show(on ? 'Entwicklermodus an' : 'Entwicklermodus aus', false);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.dialog.open) { this.dialog.handle(e); return; }
    this.sandboxButton.visible = devMode(this.store);
    for (const b of [this.singleButton, this.multiButton, this.settingsButton, this.sandboxButton]) if (b.handle(e)) return;
    const l = this.logo;
    if (e.type === 'down' && e.x >= l.x && e.x <= l.x + l.w && e.y >= l.y && e.y <= l.y + l.h) this.tapLogo();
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
    const ly = height * 0.2;
    pixelText(ctx, 'Kobold-Raid', width / 2, ly, { size: 40, align: 'center', color: UI.gold });
    this.logo = { x: width / 2 - 160, y: ly - 30, w: 320, h: 60 };
    pixelText(ctx, 'Baue. Raide. Trotze dem Blutmond.', width / 2, ly + 34, { size: 8, align: 'center', color: UI.dim });
    const dev = devMode(this.store);
    this.sandboxButton.visible = dev;
    const list = [this.singleButton, this.multiButton, this.settingsButton, ...(dev ? [this.sandboxButton] : [])];
    const gap = t + 8;
    const top = height * 0.42;
    list.forEach((b, i) => {
      b.place(width / 2, top + i * gap + t / 2, 200, t);
      b.render(ctx);
    });
    pixelText(ctx, 'kommt bald', width / 2 + 108, top + gap + t / 2, { size: 6, color: UI.dim });
    if (dev) pixelText(ctx, 'Entwicklermodus', 8, height - 10, { size: 6, color: UI.energy });
    this.toasts.render(ctx, width / 2, 8);
    this.dialog.render(ctx, view);
  }
}
