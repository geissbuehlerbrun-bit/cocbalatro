/**
 * Titelbildschirm (Prompt 24): im Hintergrund ein Kobold-Lager, über das
 * Truppen marschieren, mit langsamem Tag-Nacht-Wechsel (title-backdrop.js);
 * Logo «Kobold-Raid» in Pixel-Schrift mit Glanz. Knöpfe: Einzelspieler,
 * Mehrspieler, Wie spielt man?, Replays, Einstellungen, Credits und – nur im
 * Entwicklermodus – Sandbox (5× schnell aufs Logo tippen).
 * Liegt ein gespeichertes Match vor, fragt der Titel «Match fortsetzen?»;
 * läuft noch ein Online-Match, «zurück ins Spiel?»; enthält die Adresse
 * ein geteiltes Replay (?replay=…), bietet er es zum Anschauen an.
 */
import { CONFIG } from '../../config.js';
import { loadPixelFont, pixelFont, pixelText } from '../pixel-font.js';
import { UI, minTouch } from '../pixel-ui.js';
import { Dialog } from '../panels/dialog.js';
import { Toasts } from '../toast.js';
import { clearMatch, defaultStore, devMode, loadMatch, setDevMode } from '../match-save.js';
import { startSession } from '../match-session.js';
import { clearNetMatch, loadNetMatch } from '../net-session.js';
import { music } from '../scene-audio.js';
import { TEXT } from '../texts.js';
import { decodeReplay, replayCodeFromUrl } from '../replay-code.js';
import { validReplayBattle } from '../replay-store.js';
import { BTN, MenuButton, woodPanel } from './menu-style.js';
import { TitleBackdrop } from './title-backdrop.js';
import { enterFullscreen, fullscreenMode } from '../device.js';
import { PRELOAD } from '../../render/preload.js';

const SP = CONFIG.singlePlayer;
const T = TEXT.title;

export class TitleScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.store = defaultStore();
    this.dialog = new Dialog();
    this.toasts = new Toasts();
    this.singleButton = new MenuButton(T.single, () => scenes.go('match-options'), BTN.green);
    this.multiButton = new MenuButton(T.multi, () => scenes.go('lobby'), BTN.green);
    this.howtoButton = new MenuButton(T.howto, () => scenes.go('howto'));
    this.replayButton = new MenuButton(T.replays, () => scenes.go('replays'));
    this.settingsButton = new MenuButton(T.settings, () => scenes.go('settings'));
    this.sandboxButton = new MenuButton(T.sandbox, () => scenes.go('sandbox'), { fill: UI.energyDark, light: UI.energy });
    // Vollbild (Android/Desktop) oder Hinweis «Zum Home-Bildschirm» (iPhone)
    this.fullButton = new MenuButton(T.fullscreen, () => this.fullscreen());
    this.creditsButton = new MenuButton(T.credits, () => scenes.go('credits'));
    /** @type {number[]} */
    this.taps = [];
    this.logo = { x: 0, y: 0, w: 0, h: 0 };
    /** @type {TitleBackdrop | null} erst beim ersten Betreten (spart Rechenzeit in Tests) */
    this.backdrop = null;
    this.sharedChecked = false;
    loadPixelFont();
  }

  get buttons() {
    return [this.singleButton, this.multiButton, this.howtoButton, this.replayButton, this.settingsButton, this.sandboxButton,
      this.fullButton, this.creditsButton];
  }

  enter() {
    this.scenes.ticker = null;
    this.taps = [];
    this.dialog.close();
    this.backdrop ??= new TitleBackdrop();
    for (const b of this.buttons) b.pressedBy = null;
    music('titel');
    // ein geöffneter Teilen-Link geht vor «Match fortsetzen?»
    if (!this.sharedChecked && replayCodeFromUrl()) { this.sharedChecked = true; this.checkShared(); return; }
    this.askSaved();
  }

  /** Laufendes Netz- oder Einzelspieler-Match anbieten. */
  askSaved() {
    const net = loadNetMatch(this.store);
    if (net) { this.askRejoin(net); return; }
    const saved = loadMatch(this.store);
    if (saved) this.askResume(saved);
  }

  /** Geteiltes Replay in der Adresse? */
  async checkShared() {
    const code = replayCodeFromUrl();
    if (!code) return;
    const d = await decodeReplay(code);
    if (!d || !validReplayBattle(d.battle)) { this.toasts.show(T.sharedBad); this.askSaved(); return; }
    const what = `${d.battle.title} · ${TEXT.replays.stars(d.battle.stars)} · ${TEXT.replays.percent(d.battle.percent)}`;
    this.dialog.show({
      title: T.sharedTitle,
      lines: [T.sharedLine(what)],
      buttons: [
        { label: T.sharedWatch, onPress: () => { this.dialog.close(); this.scenes.go('replay-player', { battle: d.battle, shared: true, back: 'title' }); } },
        { label: TEXT.common.close, fill: '#5a4a3a', onPress: () => { this.dialog.close(); this.askSaved(); } },
      ],
    });
  }

  /** @param {{ code: string }} net gemerkter Raum */
  askRejoin(net) {
    this.dialog.show({
      title: T.rejoinTitle,
      lines: [T.rejoinLine(net.code)],
      buttons: [
        { label: T.rejoin, onPress: () => { this.dialog.close(); this.scenes.go('lobby', { rejoin: net.code }); } },
        { label: T.leave, fill: UI.redDark, onPress: () => { clearNetMatch(this.store); this.dialog.close(); } },
      ],
    });
  }

  /** @param {any} saved */
  askResume(saved) {
    const m = saved.match;
    const diff = SP.difficulties[saved.options.difficulty]?.label ?? '';
    this.dialog.show({
      title: T.resumeTitle,
      lines: [T.resumeLine(m.ante, diff), T.resumeLives(m.sides[0].lives, m.sides[1].lives)],
      buttons: [
        { label: T.resume, onPress: () => { this.dialog.close(); startSession(this.scenes, { saved }); } },
        { label: T.discard, fill: UI.redDark, onPress: () => { clearMatch(this.store); this.dialog.close(); } },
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
    this.toasts.show(on ? T.devOn : T.devOff, false);
  }

  /** Vollbild-Knopf: Fullscreen API oder iPhone-Hinweis. */
  fullscreen() {
    if (fullscreenMode() === 'button') { enterFullscreen(); return; }
    this.dialog.show({
      title: T.iosTitle,
      lines: T.iosLines,
      buttons: [{ label: TEXT.common.close, onPress: () => this.dialog.close() }],
    });
  }

  tick() {
    this.backdrop?.tick();
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.dialog.open) { this.dialog.handle(e); return; }
    this.sandboxButton.visible = devMode(this.store);
    this.fullButton.visible = fullscreenMode() !== 'none';
    for (const b of this.buttons) if (b.handle(e)) return;
    const l = this.logo;
    if (e.type === 'down' && e.x >= l.x && e.x <= l.x + l.w && e.y >= l.y && e.y <= l.y + l.h) this.tapLogo();
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const now = performance.now();
    const t = minTouch(view);
    this.backdrop ??= new TitleBackdrop();
    this.backdrop.render(ctx, view, alpha, now);
    // Logo
    const ly = Math.round(height * 0.16);
    drawLogo(ctx, T.logo, width / 2, ly, 40, now);
    this.logo = { x: width / 2 - 170, y: ly - 30, w: 340, h: 60 };
    pixelText(ctx, T.tagline, width / 2, ly + 34, { size: 8, align: 'center', color: '#f6e7c4' });
    // Knöpfe in einer Holztafel
    const dev = devMode(this.store);
    this.sandboxButton.visible = dev;
    const gap = 8;
    const rows = dev ? 3 : 2;
    const pw = Math.min(width - 24, 420);
    const ph = rows * t + (rows - 1) * gap + 24;
    const px = width / 2 - pw / 2;
    const py = Math.max(ly + 50, height - ph - 14);
    woodPanel(ctx, px, py, pw, ph, { inner: 'rgba(42, 28, 16, 0.85)' });
    const inner = pw - 24;
    const y1 = py + 12 + t / 2;
    const w2 = (inner - gap) / 2;
    this.singleButton.place(px + 12 + w2 / 2, y1, w2, t);
    this.multiButton.place(px + 12 + w2 + gap + w2 / 2, y1, w2, t);
    const w3 = (inner - 2 * gap) / 3;
    const y2 = y1 + t + gap;
    [this.howtoButton, this.replayButton, this.settingsButton].forEach((b, i) => b.place(px + 12 + i * (w3 + gap) + w3 / 2, y2, w3, t));
    this.sandboxButton.place(width / 2, y2 + t + gap, w3, t);
    this.fullButton.visible = fullscreenMode() !== 'none';
    this.fullButton.place(width - 8 - 50, 8 + t / 2, 100, t);
    this.creditsButton.place(8 + 50, 8 + t / 2, 100, t);
    for (const b of this.buttons) b.render(ctx);
    if (dev) pixelText(ctx, T.devMode, 8, height - 8, { size: 6, color: UI.energy });
    // Spielversion klein unten rechts (gleich wie meta.version im Mehrspieler)
    pixelText(ctx, T.version(CONFIG.net.gameVersion), width - 6, height - 6, { size: 6, align: 'right', color: '#cdb89a' });
    if (!PRELOAD.finished && PRELOAD.total > 0) drawLoadBar(ctx, width / 2, py - 10, Math.min(220, pw), PRELOAD.progress);
    this.toasts.render(ctx, width / 2, 8);
    this.dialog.render(ctx, view);
  }
}

/**
 * Ladebalken «Grafik wird vorbereitet …» (Sprites im Hintergrund).
 * @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} y @param {number} w @param {number} k 0..1
 */
function drawLoadBar(ctx, cx, y, w, k) {
  const x = Math.round(cx - w / 2);
  ctx.fillStyle = 'rgba(18, 12, 8, 0.8)';
  ctx.fillRect(x - 2, y - 2, w + 4, 8);
  ctx.fillStyle = UI.gold;
  ctx.fillRect(x, y, Math.round(w * k), 4);
  pixelText(ctx, T.loading, cx, y - 8, { size: 6, align: 'center', color: '#f6e7c4' });
}

/**
 * Logo mit dunklem Schlagschatten und einem Glanzstreifen, der alle paar
 * Sekunden schräg über die Buchstaben läuft.
 * @param {CanvasRenderingContext2D} ctx @param {string} text
 * @param {number} cx @param {number} cy @param {number} size @param {number} now
 */
export function drawLogo(ctx, text, cx, cy, size, now) {
  pixelText(ctx, text, cx + 3, cy + 4, { size, align: 'center', color: '#5a2c0a', outline: '#120c08' });
  pixelText(ctx, text, cx, cy, { size, align: 'center', color: UI.gold, outline: '#3a1a06' });
  // untere Hälfte etwas dunkler (Goldverlauf)
  ctx.save();
  ctx.font = pixelFont(size);
  const w = ctx.measureText(text).width;
  ctx.beginPath();
  ctx.rect(cx - w / 2 - 4, cy + 2, w + 8, size);
  ctx.clip();
  pixelText(ctx, text, cx, cy, { size, align: 'center', color: '#e8a82a', outline: '#3a1a06' });
  ctx.restore();
  // Glanzstreifen
  const k = (now % CONFIG.menus.logoShineMs) / CONFIG.menus.logoShineMs;
  if (k > 0.45) return;
  const sx = cx - w / 2 - 40 + (w + 80) * (k / 0.45);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx, cy - size);
  ctx.lineTo(sx + 14, cy - size);
  ctx.lineTo(sx - 6, cy + size);
  ctx.lineTo(sx - 20, cy + size);
  ctx.closePath();
  ctx.clip();
  ctx.font = pixelFont(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fffbe0';
  ctx.fillText(text, cx, cy);
  ctx.restore();
}
