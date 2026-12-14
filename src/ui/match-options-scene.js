/**
 * Match-Optionen vor dem Einzelspieler-Match: Leben 1–5 (Standard 3),
 * KI-Schwierigkeit (Leicht/Mittel/Schwer), Tutorial normal/kurz.
 * Die Auswahl wird für das nächste Mal gemerkt.
 */
import { CONFIG } from '../config.js';
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, drawHeart, minTouch, pixelPanel } from './pixel-ui.js';
import { defaultStore, loadOptions, saveOptions } from './match-save.js';
import { startSession } from './match-session.js';

const SP = CONFIG.singlePlayer;
const LIVES = CONFIG.match.lives;
const GREY = { fill: '#4a4038', light: '#6a6058' };
const KEYS = /** @type {Array<'leicht' | 'mittel' | 'schwer'>} */ (['leicht', 'mittel', 'schwer']);
const HINT = {
  leicht: 'Greift ungeschickt an, baut planlos.',
  mittel: 'Solider Gegner mit fester Strategie.',
  schwer: 'Kontert dein letztes Dorf, greift klug an.',
};

export class MatchOptionsScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    /** @type {import('./match-controller.js').MatchOptions} */
    this.options = { lives: LIVES.default, difficulty: /** @type {'mittel'} */ (SP.defaultDifficulty), tutorial: 'normal' };
    this.minus = new PixelButton('-', () => { this.options.lives = Math.max(LIVES.min, this.options.lives - 1); });
    this.plus = new PixelButton('+', () => { this.options.lives = Math.min(LIVES.max, this.options.lives + 1); });
    this.diff = KEYS.map((k) => new PixelButton(SP.difficulties[k].label, () => { this.options.difficulty = k; }));
    this.tut = /** @type {Array<'normal' | 'kurz'>} */ (['normal', 'kurz'])
      .map((k) => new PixelButton(k === 'normal' ? 'Normal' : 'Kurz', () => { this.options.tutorial = k; }));
    this.startButton = new PixelButton('Match starten', () => this.begin());
    this.backButton = new PixelButton('Zurück', () => scenes.go('title'), { fill: '#5a4a3a', light: '#9a8a7a' });
  }

  enter() {
    const o = loadOptions(this.store);
    if (o && o.lives >= LIVES.min && o.lives <= LIVES.max && KEYS.includes(o.difficulty) && (o.tutorial === 'normal' || o.tutorial === 'kurz')) {
      this.options = { lives: o.lives, difficulty: o.difficulty, tutorial: o.tutorial };
    }
  }

  begin() {
    saveOptions(this.store, this.options);
    startSession(this.scenes, { options: { ...this.options } });
  }

  get all() {
    return [this.minus, this.plus, ...this.diff, ...this.tut, this.startButton, this.backButton];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.all) if (b.handle(e)) return;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    const o = this.options;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    pixelText(ctx, 'Einzelspieler', width / 2, 26, { size: 16, align: 'center', color: UI.gold });
    const w = Math.min(width - 40, 420);
    const x = width / 2 - w / 2;
    const rowH = t + 18;
    const top = 50;
    pixelPanel(ctx, x, top, w, rowH * 3 + 12);
    const label = (/** @type {string} */ s, /** @type {number} */ row) => pixelText(ctx, s, x + 12, top + 10 + row * rowH + rowH / 2, { size: 8, color: UI.dim });
    const right = x + 120;
    const bw = (w - 132) / 3;
    // Leben
    label('Leben', 0);
    const cy0 = top + 10 + rowH / 2;
    this.minus.place(right + t / 2, cy0, t, t);
    this.plus.place(x + w - 12 - t / 2, cy0, t, t);
    const span = x + w - 12 - t - (right + t);
    for (let i = 0; i < LIVES.max; i++) drawHeart(ctx, right + t + span * ((i + 0.5) / LIVES.max), cy0, 3, i < o.lives);
    // Schwierigkeit
    label('KI', 1);
    const cy1 = top + 10 + rowH * 1.5;
    this.diff.forEach((b, i) => {
      const on = KEYS[i] === o.difficulty;
      Object.assign(b, on ? { fill: UI.green, light: '#8fe39a' } : GREY);
      b.place(right + bw * (i + 0.5), cy1, bw - 6, t);
    });
    // Tutorial
    label('Tutorial', 2);
    const cy2 = top + 10 + rowH * 2.5;
    const tw = (w - 132) / 2;
    this.tut.forEach((b, i) => {
      const on = (i === 0 ? 'normal' : 'kurz') === o.tutorial;
      Object.assign(b, on ? { fill: UI.green, light: '#8fe39a' } : GREY);
      b.place(right + tw * (i + 0.5), cy2, tw - 6, t);
    });
    for (const b of [this.minus, this.plus, ...this.diff, ...this.tut]) b.render(ctx);
    const info = `${HINT[o.difficulty]} ${o.tutorial === 'normal' ? 'Tutorial: Kanone, Upgrade, Krieger selbst.' : 'Tutorial läuft automatisch.'}`;
    pixelText(ctx, info, width / 2, top + rowH * 3 + 30, { size: 6, align: 'center', color: UI.dim });
    const by = height - t / 2 - 16;
    this.backButton.place(width / 2 - 100, by, 140, t);
    this.startButton.place(width / 2 + 90, by, 180, t);
    this.backButton.render(ctx);
    this.startButton.render(ctx);
  }
}
