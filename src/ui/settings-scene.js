/**
 * Einstellungen in zwei Spalten:
 *   - Bild und Bedienung: Bildschirmwackeln, Schadenszahlen (settings.js),
 *     Vibration (Prompt 23); im Entwicklermodus zusätzlich der künstliche
 *     Netz-Lag (0/150/400 ms) und «Log kopieren» (Prompt 22)
 *   - Ton (Prompt 23): Ton aus, Lautstärke Musik / Effekte / UI (Tippen
 *     schaltet 0–25–50–75–100 % weiter), gespeichert im Browser
 * Nur Darstellung, Ton bzw. Testwerkzeug, nie Spiellogik.
 */
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';
import { SETTINGS, toggleSetting } from './settings.js';
import { defaultStore, devMode, setDevMode } from './match-save.js';
import { LAG, cycleLag } from '../net/lag.js';
import { NETLOG, copyText } from '../net/net-log.js';
import { AUDIO } from '../audio/engine.js';
import { playSfx } from '../audio/sfx.js';
import { vibrate } from '../audio/haptics.js';

/** @typedef {{b: PixelButton, on: boolean, label: string, hint: string, text?: string}} Row */

const ON = { fill: UI.green, light: '#8fe39a' };
const OFF = { fill: '#4a4038', light: '#6a6058' };

export class SettingsScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    this.shake = new PixelButton('', () => toggleSetting('shake'));
    this.numbers = new PixelButton('', () => toggleSetting('numbers'));
    this.haptics = new PixelButton('', () => { if (AUDIO.toggleHaptics()) vibrate(40); });
    this.devButton = new PixelButton('', () => setDevMode(this.store, !devMode(this.store)));
    this.lagButton = new PixelButton('', () => cycleLag());
    this.logButton = new PixelButton('', () => this.copyLog());
    this.mute = new PixelButton('', () => AUDIO.toggleMute());
    this.vol = {
      music: new PixelButton('', () => AUDIO.cycleVolume('music')),
      sfx: new PixelButton('', () => { AUDIO.cycleVolume('sfx'); playSfx('cannon', { key: 'vol-sfx' }); }),
      ui: new PixelButton('', () => { AUDIO.cycleVolume('ui'); playSfx('buy', { key: 'vol-ui' }); }),
    };
    this.logInfo = '';
    this.backButton = new PixelButton('Zurück', () => scenes.go('title'), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.resetButton = new PixelButton('Tutorial-Hinweise zurücksetzen', () => {
      scenes.overlay?.resetHints();
      this.resetAt = performance.now();
    }, { fill: '#8a5a2b', light: '#c08a4a' });
    this.resetAt = -1e9;
  }

  /** Netz-Log in die Zwischenablage. */
  async copyLog() {
    const ok = await copyText(NETLOG.text());
    this.logInfo = ok ? `${NETLOG.entries.length} Einträge kopiert` : 'Kopieren nicht möglich';
  }

  /** Zeilen der linken Spalte. @returns {Row[]} */
  leftRows() {
    /** @type {Row[]} */
    const rows = [
      { b: this.shake, on: SETTINGS.shake, label: 'Bildschirmwackeln', hint: 'bei grossen Explosionen' },
      { b: this.numbers, on: SETTINGS.numbers, label: 'Schadenszahlen', hint: 'Zahlen über getroffenen Zielen' },
      { b: this.haptics, on: AUDIO.settings.haptics, label: 'Vibration', hint: 'Fehler, Leben weg, grosse Explosion' },
    ];
    if (devMode(this.store)) {
      const c = NETLOG.counts();
      rows.push(
        { b: this.devButton, on: true, label: 'Entwicklermodus', hint: '5x aufs Logo tippen' },
        { b: this.lagButton, on: LAG.ms > 0, label: 'Netz-Lag', hint: 'Verzögerung (Test)', text: `${LAG.ms} ms` },
        { b: this.logButton, on: true, label: 'Netz-Log', text: 'Log kopieren',
          hint: this.logInfo || `Desync ${c.desync ?? 0}, abgel. ${c.abgelehnt ?? 0}, Verb. ${c.verbindung ?? 0}` },
      );
    }
    return rows;
  }

  /** Zeilen der Ton-Spalte. @returns {Row[]} */
  soundRows() {
    const s = AUDIO.settings;
    const pct = (/** @type {number} */ v) => `${Math.round(v * 100)} %`;
    return [
      { b: this.mute, on: !s.muted, label: 'Ton', hint: s.muted ? 'alles stumm' : 'Musik und Effekte', text: s.muted ? 'Aus' : 'An' },
      { b: this.vol.music, on: s.music > 0, label: 'Musik', hint: 'Dorf, Raid, Blutmond', text: pct(s.music) },
      { b: this.vol.sfx, on: s.sfx > 0, label: 'Effekte', hint: 'Kampf-Geräusche', text: pct(s.sfx) },
      { b: this.vol.ui, on: s.ui > 0, label: 'Bedienung', hint: 'Tippen, Kaufen, Sterne', text: pct(s.ui) },
    ];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    const rows = [...this.leftRows(), ...this.soundRows()];
    for (const b of [...rows.map((r) => r.b), this.resetButton, this.backButton]) if (b.handle(e)) return;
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
    pixelText(ctx, 'Einstellungen', width / 2, 18, { size: 12, align: 'center', color: UI.gold });
    const left = this.leftRows();
    const sound = this.soundRows();
    const two = width >= 440;
    const cols = two ? [left, sound] : [[...sound, ...left]];
    const top = 34;
    const bottom = height - t - 14;
    const maxRows = Math.max(...cols.map((c) => c.length));
    const rowH = Math.min(t + 14, Math.floor((bottom - top - 16) / maxRows));
    const gap = 8;
    const w = two ? Math.min(300, (width - 24 - gap) / 2) : Math.min(width - 24, 420);
    const x0 = width / 2 - (two ? w + gap / 2 : w / 2);
    const titles = two ? ['Bild und Bedienung', 'Ton'] : ['Einstellungen'];
    cols.forEach((rows, ci) => {
      const x = x0 + ci * (w + gap);
      pixelPanel(ctx, x, top, w, rowH * rows.length + 14);
      if (two) pixelText(ctx, titles[ci], x + 8, top + 7, { size: 6, color: UI.gold });
      rows.forEach((r, i) => this.row(ctx, r, x, w, top + 12 + rowH * (i + 0.5), Math.min(t, rowH - 4)));
    });
    const by = height - t / 2 - 8;
    this.resetButton.place(width / 2 - 70, by, Math.min(230, width / 2 - 20), t);
    this.resetButton.render(ctx);
    this.backButton.place(width / 2 + 120, by, 110, t);
    this.backButton.render(ctx);
    if (performance.now() - this.resetAt < 2000) {
      pixelText(ctx, 'Knirps erklärt wieder alles beim ersten Mal.', width / 2, by - t / 2 - 6, { size: 6, align: 'center', color: UI.green });
    }
  }

  /**
   * Eine Zeile: Name, Hinweis, Knopf rechts.
   * @param {CanvasRenderingContext2D} ctx @param {Row} r @param {number} x @param {number} w @param {number} cy @param {number} bh
   */
  row(ctx, r, x, w, cy, bh) {
    pixelText(ctx, r.label, x + 8, cy - 5, { size: 8 });
    pixelText(ctx, r.hint, x + 8, cy + 6, { size: 6, color: UI.dim });
    r.b.label = r.text ?? (r.on ? 'An' : 'Aus');
    Object.assign(r.b, r.on ? ON : OFF);
    const bw = r.b.label.length > 6 ? 96 : 62;
    r.b.place(x + w - 8 - bw / 2, cy, bw, bh);
    r.b.render(ctx);
  }
}
