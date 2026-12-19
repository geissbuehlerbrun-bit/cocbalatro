/**
 * Einstellungen (Prompt 24), alles im Browser gespeichert (localStorage):
 *   Ton        Ton an/aus, Musik-, Effekt-, UI-Lautstärke (0–100 %)
 *   Bild       Grafikqualität (Hoch/Mittel/Sparsam), Bildschirmwackeln,
 *              Schadenszahlen
 *   Bedienung  Vibration, Linkshänder-Modus, Spielername (Kachel-Tastatur),
 *              Tutorial-Hinweise zurücksetzen
 *   Entwickler Entwicklermodus; wenn an: Netz-Lag und «Log kopieren»
 * Reiter oben, eine Holztafel mit Zeilen (Name, Hinweis, Knopf rechts).
 * Nur Darstellung, Ton, Bedienung oder Testwerkzeug, nie Spiellogik.
 */
import { CONFIG } from '../../config.js';
import { pixelText } from '../pixel-font.js';
import { UI, minTouch } from '../pixel-ui.js';
import { SETTINGS, cycleQuality, toggleSetting } from '../settings.js';
import { defaultStore, devMode, setDevMode } from '../match-save.js';
import { TileKeypad } from '../lobby-keypad.js';
import { loadName, saveName } from '../../net/room.js';
import { LAG, cycleLag } from '../../net/lag.js';
import { NETLOG, copyText } from '../../net/net-log.js';
import { AUDIO } from '../../audio/engine.js';
import { playSfx } from '../../audio/sfx.js';
import { vibrate } from '../../audio/haptics.js';
import { TEXT } from '../texts.js';
import { BTN, MenuButton, drawMenuBackground, inkText, parchment, woodPanel } from './menu-style.js';

const S = TEXT.settings;
const NAME_LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'];
const TABS = /** @type {const} */ (['sound', 'picture', 'controls', 'dev']);

/** @typedef {{b: MenuButton, on: boolean, label: string, hint: string, text?: string}} Row */

export class SettingsScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    /** @type {typeof TABS[number]} */
    this.tab = 'sound';
    this.tabButtons = TABS.map((k) => new MenuButton(S.tabs[k], () => { this.tab = k; }));
    const b = (/** @type {() => void} */ fn) => new MenuButton('', fn);
    this.btn = {
      mute: b(() => AUDIO.toggleMute()),
      music: b(() => AUDIO.cycleVolume('music')),
      sfx: b(() => { AUDIO.cycleVolume('sfx'); playSfx('cannon', { key: 'vol-sfx' }); }),
      ui: b(() => { AUDIO.cycleVolume('ui'); playSfx('buy', { key: 'vol-ui' }); }),
      quality: b(() => cycleQuality()),
      shake: b(() => toggleSetting('shake')),
      numbers: b(() => toggleSetting('numbers')),
      haptics: b(() => { if (AUDIO.toggleHaptics()) vibrate(40); }),
      leftHanded: b(() => toggleSetting('leftHanded')),
      name: b(() => { this.keys.reset(loadName(this.store)); this.editing = true; }),
      hints: b(() => { scenes.overlay?.resetHints(); this.hintsAt = performance.now(); }),
      dev: b(() => setDevMode(this.store, !devMode(this.store))),
      lag: b(() => cycleLag()),
      log: b(() => this.copyLog()),
    };
    this.backButton = new MenuButton(TEXT.common.back, () => this.back());
    this.keys = new TileKeypad({ letters: NAME_LETTERS, maxLen: CONFIG.net.nameMax, words: true, onDone: (v) => this.setName(v) });
    this.editing = false;
    this.hintsAt = -1e9;
    this.logInfo = '';
  }

  enter() {
    this.editing = false;
    for (const x of this.all()) x.pressedBy = null;
  }

  back() {
    if (this.editing) { this.editing = false; return; }
    this.scenes.go('title');
  }

  /** @param {string} v */
  setName(v) {
    saveName(this.store, v);
    this.editing = false;
  }

  /** Netz-Log in die Zwischenablage. */
  async copyLog() {
    const ok = await copyText(NETLOG.text());
    this.logInfo = ok ? S.logCopied(NETLOG.entries.length) : S.logFailed;
  }

  all() {
    return [...this.tabButtons, ...Object.values(this.btn), this.backButton];
  }

  /** Zeilen des aktiven Reiters. @returns {Row[]} */
  rows() {
    const a = AUDIO.settings;
    const pct = S.percent;
    const B = this.btn;
    switch (this.tab) {
      case 'sound': return [
        { b: B.mute, on: !a.muted, label: S.sound.label, hint: a.muted ? S.sound.hintOff : S.sound.hintOn, text: a.muted ? TEXT.common.off : TEXT.common.on },
        { b: B.music, on: a.music > 0, label: S.music.label, hint: S.music.hint, text: pct(a.music) },
        { b: B.sfx, on: a.sfx > 0, label: S.sfx.label, hint: S.sfx.hint, text: pct(a.sfx) },
        { b: B.ui, on: a.ui > 0, label: S.ui.label, hint: S.ui.hint, text: pct(a.ui) },
      ];
      case 'picture': return [
        { b: B.quality, on: SETTINGS.quality !== 'sparsam', label: S.quality.label, hint: S.quality.hint, text: S.qualities[SETTINGS.quality] },
        { b: B.shake, on: SETTINGS.shake, label: S.shake.label, hint: S.shake.hint },
        { b: B.numbers, on: SETTINGS.numbers, label: S.numbers.label, hint: S.numbers.hint },
      ];
      case 'controls': {
        const name = loadName(this.store);
        return [
          { b: B.haptics, on: a.haptics, label: S.haptics.label, hint: S.haptics.hint },
          { b: B.leftHanded, on: SETTINGS.leftHanded, label: S.leftHanded.label, hint: S.leftHanded.hint },
          { b: B.name, on: true, label: S.name.label, hint: name || S.name.empty, text: S.name.edit },
          { b: B.hints, on: true, label: S.hints.label, hint: S.hints.hint, text: S.hints.button },
        ];
      }
      default: {
        const dev = devMode(this.store);
        /** @type {Row[]} */
        const rows = [{ b: B.dev, on: dev, label: S.dev.label, hint: S.dev.hint }];
        if (dev) {
          rows.push(
            { b: B.lag, on: LAG.ms > 0, label: S.lag.label, hint: S.lag.hint, text: `${LAG.ms} ms` },
            { b: B.log, on: true, label: S.log.label, text: S.log.button, hint: this.logInfo || S.logCounts(NETLOG.counts()) },
          );
        }
        return rows;
      }
    }
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.editing) {
      if (this.backButton.handle(e)) return;
      this.keys.handle(e);
      return;
    }
    for (const x of [...this.tabButtons, ...this.rows().map((r) => r.b), this.backButton]) if (x.handle(e)) return;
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
    const by = height - t / 2 - 8;
    this.backButton.place(width - 10 - 60, by, 120, t);
    if (this.editing) { this.renderKeys(ctx, t); this.backButton.render(ctx); return; }
    const pw = Math.min(width - 20, 520);
    const px = width / 2 - pw / 2;
    const top = 14;
    woodPanel(ctx, px, top, pw, height - t - 30, { title: S.title });
    // Reiter
    const tabH = Math.max(26, Math.min(t, 34));
    const tw = (pw - 24 - 6 * (TABS.length - 1)) / TABS.length;
    this.tabButtons.forEach((b, i) => {
      Object.assign(b, TABS[i] === this.tab ? BTN.gold : BTN.wood);
      b.place(px + 12 + tw / 2 + i * (tw + 6), top + 14 + tabH / 2, tw, tabH);
      b.render(ctx);
    });
    // Zeilen auf Pergament
    const rows = this.rows();
    const y0 = top + 22 + tabH;
    const avail = height - t - 30 - (y0 - top) - 12;
    const rowH = Math.min(t + 10, Math.floor(avail / 4));
    parchment(ctx, px + 10, y0, pw - 20, rowH * rows.length + 8);
    rows.forEach((r, i) => this.row(ctx, r, px + 10, pw - 20, y0 + 4 + rowH * (i + 0.5), Math.min(t, rowH - 4)));
    if (performance.now() - this.hintsAt < 2000) {
      pixelText(ctx, S.hints.done, width / 2, by - t / 2 - 8, { size: 6, align: 'center', color: UI.green });
    }
    this.backButton.render(ctx);
  }

  /**
   * Eine Zeile: Name, Hinweis, Knopf rechts.
   * @param {CanvasRenderingContext2D} ctx @param {Row} r @param {number} x @param {number} w @param {number} cy @param {number} bh
   */
  row(ctx, r, x, w, cy, bh) {
    inkText(ctx, r.label, x + 10, cy - 5, { size: 8 });
    inkText(ctx, r.hint, x + 10, cy + 7, { size: 6, color: '#7a5a34' });
    r.b.label = r.text ?? (r.on ? TEXT.common.on : TEXT.common.off);
    Object.assign(r.b, r.on ? BTN.green : BTN.grey);
    const bw = r.b.label.length > 6 ? 120 : 70;
    r.b.place(x + w - 10 - bw / 2, cy, bw, bh);
    r.b.render(ctx);
  }

  /** Kachel-Tastatur für den Spielernamen. @param {CanvasRenderingContext2D} ctx @param {number} t */
  renderKeys(ctx, t) {
    const { width, height } = this.scenes.view;
    pixelText(ctx, S.name.ask, width / 2, 18, { size: 8, align: 'center', color: UI.gold });
    const fw = Math.min(width - 40, 300);
    parchment(ctx, width / 2 - fw / 2, 30, fw, 30);
    inkText(ctx, `${this.keys.value}_`, width / 2, 46, { size: 12, align: 'center' });
    this.keys.layout(12, 68, width - 24, height - 68 - t - 16, t);
    this.keys.render(ctx);
  }
}
