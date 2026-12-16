/**
 * Sandbox «Sound-Test» (Prompt 23): ein Knopf pro Sound, Varianten (Stufe 5,
 * grosse Explosion, Mauer-Material, Sterne 1–3) und ein Musik-Umschalter
 * (Titel, Dorf, Raid, Raid schnell, Blutmond, aus). Links/rechts-Knöpfe
 * prüfen die Stereo-Verteilung.
 */
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch } from './pixel-ui.js';
import { SFX, playSfx } from '../audio/sfx.js';
import { AUDIO } from '../audio/engine.js';
import { MUSIC } from '../audio/music.js';
import { buzz } from '../audio/haptics.js';

/** Zusätzliche Varianten. @type {Array<{label: string, name: string, opt: any}>} */
const VARIANTS = [
  { label: 'Upgrade St. 5', name: 'upgrade', opt: { level: 5 } },
  { label: 'Stern 2', name: 'star', opt: { n: 2 } },
  { label: 'Stern 3', name: 'star', opt: { n: 3 } },
  { label: 'Explosion gross', name: 'explosion', opt: { big: true } },
  { label: 'Mauer Holz', name: 'wallBreak', opt: { material: 'holz' } },
  { label: 'Mauer Gold', name: 'wallBreak', opt: { material: 'gold' } },
  { label: 'Countdown hoch', name: 'countdown', opt: { high: true } },
  { label: 'Pfeil links', name: 'bowString', opt: { pan: -0.6 } },
  { label: 'Pfeil rechts', name: 'bowString', opt: { pan: 0.6 } },
];
const SONGS = /** @type {const} */ ([['titel', 'Titel'], ['dorf', 'Dorf'], ['raid', 'Raid'], ['raidFast', 'Raid +10 %'], ['blutmond', 'Blutmond'], ['aus', 'Musik aus']]);

export class SoundTestScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    /** @type {string} */
    this.last = '';
    this.song = 'aus';
    const play = (/** @type {string} */ name, /** @type {any} */ opt, /** @type {string} */ label) => {
      AUDIO.unlock();
      const ok = playSfx(name, { ...opt, key: `test-${label}` });
      this.last = ok ? label : `${label} (still: ${AUDIO.ready ? 'stumm oder voll' : 'Ton gesperrt'})`;
      if (name === 'lifeLost') buzz('lifeLost');
    };
    this.sfxButtons = [
      ...Object.entries(SFX).map(([name, s]) => new PixelButton(s.label, () => play(name, {}, s.label),
        s.ch === 'ui' ? { fill: '#3b5d9d', light: '#8fb0ef' } : {})),
      ...VARIANTS.map((v) => new PixelButton(v.label, () => play(v.name, v.opt, v.label), { fill: '#6a4a9d', light: '#b79bef' })),
    ];
    this.songButtons = SONGS.map(([id, label]) => new PixelButton(label, () => this.playSong(id), { fill: '#5a4a3a', light: '#9a8a7a' }));
    this.backButton = new PixelButton('Zurück', () => scenes.go('sandbox'), { fill: UI.redDark, light: '#e88' });
  }

  enter() {
    this.last = '';
    for (const b of this.all()) b.pressedBy = null;
  }

  exit() {
    MUSIC.stop();
    this.song = 'aus';
  }

  /** @param {string} id */
  playSong(id) {
    AUDIO.unlock();
    this.song = id;
    if (id === 'aus') { MUSIC.stop(); return; }
    MUSIC.play(id === 'raidFast' ? 'raid' : id);
    MUSIC.setTempo(id === 'raidFast' ? 1.1 : 1);
  }

  all() {
    return [...this.sfxButtons, ...this.songButtons, this.backButton];
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.all()) if (b.handle(e)) return;
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    pixelText(ctx, 'Sound-Test', 10, 12, { size: 10, color: UI.gold });
    const st = AUDIO.stats;
    pixelText(ctx, `${this.last || 'Tippe einen Sound an'} · gespielt ${st.played}, zusammengefasst ${st.merged}, verworfen ${st.dropped}`,
      width - 10, 12, { size: 6, align: 'right', color: UI.dim });
    const t = Math.max(18, Math.round(minTouch(view) * 0.75));
    const cols = Math.max(4, Math.floor((width - 16) / 92));
    const bw = Math.floor((width - 16) / cols) - 4;
    this.sfxButtons.forEach((b, i) => {
      b.place(8 + (i % cols) * (bw + 4) + bw / 2, 30 + Math.floor(i / cols) * (t + 4) + t / 2, bw, t);
      b.render(ctx);
    });
    const y = height - t - 12;
    pixelText(ctx, 'Musik:', 10, y - 4, { size: 6, color: UI.dim });
    const sw = Math.min(90, Math.floor((width - 120) / SONGS.length) - 4);
    this.songButtons.forEach((b, i) => {
      b.label = SONGS[i][0] === this.song ? `> ${SONGS[i][1]}` : SONGS[i][1];
      b.place(10 + i * (sw + 4) + sw / 2, y + t / 2, sw, t);
      b.render(ctx);
    });
    this.backButton.place(width - 50, y + t / 2, 84, t);
    this.backButton.render(ctx);
  }
}
