/**
 * Match-Optionen vor dem Einzelspieler-Match: Leben 1–5 (Standard 3),
 * KI-Schwierigkeit (Leicht/Mittel/Schwer), Tutorial normal/kurz.
 * Die Auswahl wird für das nächste Mal gemerkt.
 * Prompt 24: Holzrahmen, Pergament für den Hinweis, Texte aus texts.js.
 */
import { CONFIG } from '../../config.js';
import { pixelText } from '../pixel-font.js';
import { UI, drawHeart, minTouch } from '../pixel-ui.js';
import { TEXT } from '../texts.js';
import { BTN, MenuButton, drawMenuBackground, inkText, parchment, woodPanel } from './menu-style.js';
import { defaultStore, loadOptions, saveOptions } from '../match-save.js';
import { startSession } from '../match-session.js';

const SP = CONFIG.singlePlayer;
const LIVES = CONFIG.match.lives;
const T = TEXT.options;
const KEYS = /** @type {Array<'leicht' | 'mittel' | 'schwer'>} */ (['leicht', 'mittel', 'schwer']);

export class MatchOptionsScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    /** @type {import('../match-controller.js').MatchOptions} */
    this.options = { lives: LIVES.default, difficulty: /** @type {'mittel'} */ (SP.defaultDifficulty), tutorial: 'normal' };
    this.minus = new MenuButton('-', () => { this.options.lives = Math.max(LIVES.min, this.options.lives - 1); });
    this.plus = new MenuButton('+', () => { this.options.lives = Math.min(LIVES.max, this.options.lives + 1); });
    this.diff = KEYS.map((k) => new MenuButton(SP.difficulties[k].label, () => { this.options.difficulty = k; }));
    this.tut = /** @type {Array<'normal' | 'kurz'>} */ (['normal', 'kurz'])
      .map((k) => new MenuButton(k === 'normal' ? T.normal : T.short, () => { this.options.tutorial = k; }));
    this.startButton = new MenuButton(T.start, () => this.begin(), BTN.green);
    this.backButton = new MenuButton(TEXT.common.back, () => scenes.go('title'));
  }

  enter() {
    for (const b of this.all) b.pressedBy = null;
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

  /** @param {import('../pointer.js').GamePointerEvent} e */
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
    drawMenuBackground(ctx, view);
    pixelText(ctx, T.title, width / 2, 24, { size: 16, align: 'center', color: UI.gold });
    const w = Math.min(width - 40, 420);
    const x = width / 2 - w / 2;
    const rowH = t + 14;
    const top = 52;
    woodPanel(ctx, x, top, w, rowH * 3 + 20);
    const label = (/** @type {string} */ s, /** @type {number} */ row) => pixelText(ctx, s, x + 14, top + 10 + row * rowH + rowH / 2, { size: 8, color: UI.text });
    const right = x + 120;
    const bw = (w - 132) / 3;
    // Leben
    label(T.lives, 0);
    const cy0 = top + 10 + rowH / 2;
    this.minus.place(right + t / 2, cy0, t, t);
    this.plus.place(x + w - 12 - t / 2, cy0, t, t);
    const span = x + w - 12 - t - (right + t);
    for (let i = 0; i < LIVES.max; i++) drawHeart(ctx, right + t + span * ((i + 0.5) / LIVES.max), cy0, 3, i < o.lives);
    // Schwierigkeit
    label(T.difficulty, 1);
    const cy1 = top + 10 + rowH * 1.5;
    this.diff.forEach((b, i) => {
      const on = KEYS[i] === o.difficulty;
      Object.assign(b, on ? BTN.green : BTN.grey);
      b.place(right + bw * (i + 0.5), cy1, bw - 6, t);
    });
    // Tutorial
    label(T.tutorial, 2);
    const cy2 = top + 10 + rowH * 2.5;
    const tw = (w - 132) / 2;
    this.tut.forEach((b, i) => {
      const on = (i === 0 ? 'normal' : 'kurz') === o.tutorial;
      Object.assign(b, on ? BTN.green : BTN.grey);
      b.place(right + tw * (i + 0.5), cy2, tw - 6, t);
    });
    for (const b of [this.minus, this.plus, ...this.diff, ...this.tut]) b.render(ctx);
    const py = top + rowH * 3 + 30;
    parchment(ctx, x + 10, py, w - 20, 30);
    inkText(ctx, T.hints[o.difficulty], width / 2, py + 9, { align: 'center' });
    inkText(ctx, T.tutorialHint[o.tutorial], width / 2, py + 21, { align: 'center' });
    const by = height - t / 2 - 16;
    this.backButton.place(width / 2 - 100, by, 140, t);
    this.startButton.place(width / 2 + 90, by, 180, t);
    this.backButton.render(ctx);
    this.startButton.render(ctx);
  }
}
