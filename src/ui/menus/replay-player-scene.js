/**
 * Replay abspielen (Prompt 24): Der Kampf wird aus Erstellungs-Parametern +
 * Eingaben deterministisch neu gerechnet. Geschwindigkeit ×1/×2/×4, Pause,
 * Zeitleiste zum Spulen. Spulen = Kampf neu anlegen und bis zum Ziel-Tick
 * rechnen (ohne Zeichnen), danach geht es von dort weiter.
 * Unten links steht, ob die Prüfsumme dem Original entspricht.
 */
import { CONFIG } from '../../config.js';
import { createBattle, loadInputs, replayBattle, step } from '../../core/battle.js';
import { computeLoot } from '../../core/battle-result.js';
import { SceneRenderer } from '../../render/scene-renderer.js';
import { BattleSound } from '../../audio/battle-sound.js';
import { BattleHud } from '../battle-hud.js';
import { pixelText } from '../pixel-font.js';
import { UI, minTouch } from '../pixel-ui.js';
import { SETTINGS } from '../settings.js';
import { TEXT } from '../texts.js';
import { unpackInputs, unpackParams } from '../replay-store.js';
import { BTN, MenuButton, WOOD } from './menu-style.js';

const P = TEXT.player;
const SPEEDS = CONFIG.menus.replaySpeeds;

export class ReplayPlayerScene {
  /** @param {import('../scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.renderer = new SceneRenderer(5);
    this.renderer.fx.options = SETTINGS;
    this.hud = new BattleHud();
    this.sound = new BattleSound();
    /** @type {any} */
    this.battle = null;
    /** @type {any} */
    this.params = null;
    /** @type {any[]} */
    this.inputs = [];
    this.prev = new Map();
    this.speed = 1;
    this.paused = false;
    this.endTick = 1;
    /** @type {boolean | null} Prüfsumme gleich wie im Original (null = unbekannt) */
    this.checkOk = null;
    /** @type {{id: number, frac: number} | null} Finger auf der Zeitleiste */
    this.scrub = null;
    this.bar = { x: 0, y: 0, w: 0, h: 0 };
    this.back = () => {};
    this.title = '';
    this.kind = 'kampf';
    this.shared = false;
    this.ante = 1;
    this.backButton = new MenuButton(TEXT.common.back, () => this.back());
    this.pauseButton = new MenuButton(P.pause, () => { this.paused = !this.paused; }, BTN.gold);
    this.speedButton = new MenuButton(P.speed(1), () => this.nextSpeed(), BTN.blue);
  }

  /**
   * @param {{battle: import('../replay-store.js').ReplayBattle, back?: string, backParams?: any,
   *   shared?: boolean, opponent?: string}} p
   */
  enter(p) {
    const r = p.battle;
    this.params = unpackParams(r.p);
    this.inputs = unpackInputs(r.i);
    this.kind = r.kind;
    this.ante = r.ante;
    const kindName = /** @type {Record<string, string>} */ (TEXT.replays.kinds)[r.kind] ?? '';
    this.shared = Boolean(p.shared);
    const full = p.shared ? r.title : [kindName, r.title].filter(Boolean).join(' – ');
    this.title = full.length > 26 ? `${full.slice(0, 25)}…` : full; // Platz neben der Uhr
    const final = replayBattle(this.params, this.inputs);
    this.endTick = Math.max(1, final.ticksUsed);
    this.checkOk = r.check === undefined || r.check === null ? null : final.checksum === r.check;
    this.back = () => this.scenes.go(p.back ?? 'replays', p.backParams ?? {});
    this.speed = SPEEDS[0];
    this.speedButton.label = P.speed(this.speed);
    this.paused = false;
    this.scrub = null;
    for (const b of [this.backButton, this.pauseButton, this.speedButton]) b.pressedBy = null;
    this.seek(0);
    this.renderer.camera.reset();
  }

  nextSpeed() {
    this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length];
    this.speedButton.label = P.speed(this.speed);
  }

  /**
   * Spulen: Kampf neu anlegen und bis zum Ziel-Tick rechnen.
   * @param {number} target
   */
  seek(target) {
    const b = createBattle(this.params);
    loadInputs(b, this.inputs);
    while (b.tick < target && !b.ended) step(b);
    this.battle = b;
    this.prev = new Map();
    // Effekte und Töne der übersprungenen Zeit nicht nachholen
    this.renderer.fx.reset(b);
    this.renderer.fx.cursor = b.events.length;
  }

  /** Ein Logik-Tick (10 pro Sekunde). */
  tick() {
    if (this.paused || this.scrub || !this.battle || this.battle.ended) return;
    for (let i = 0; i < this.speed && !this.battle.ended; i++) {
      this.prev = new Map(this.battle.troops.map((/** @type {any} */ t) => [t.id, { x: t.x, y: t.y }]));
      step(this.battle);
    }
  }

  /** @param {import('../pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.backButton.handle(e) || this.pauseButton.handle(e) || this.speedButton.handle(e)) return;
    const bar = this.bar;
    const frac = Math.max(0, Math.min(1, (e.x - bar.x) / bar.w));
    if (e.type === 'down' && e.x >= bar.x - 6 && e.x <= bar.x + bar.w + 6 && Math.abs(e.y - (bar.y + bar.h / 2)) <= Math.max(bar.h, 14)) {
      this.scrub = { id: e.id, frac };
      return;
    }
    if (this.scrub && e.id === this.scrub.id) {
      if (e.type === 'move') this.scrub.frac = frac;
      if (e.type === 'up') this.seek(Math.round(frac * this.endTick));
      if (e.type === 'up' || e.type === 'cancel') this.scrub = null;
      return;
    }
    this.renderer.camera.handle(e);
  }

  /** @param {any} e */
  onWheel(e) {
    this.renderer.camera.onWheel(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const now = performance.now();
    ctx.fillStyle = WOOD.dark;
    ctx.fillRect(0, 0, width, height);
    const b = this.battle;
    const cam = this.renderer.camera;
    cam.setViewport(0, 0, width, height);
    this.renderer.frame();
    if (!this.paused && !this.scrub) this.sound.sync(b);
    const running = !this.paused && !this.scrub && !b.ended;
    this.renderer.renderBattle(ctx, b, this.prev, running ? alpha : 1, {
      redZone: false, attacker: this.kind === 'pvpOpp' ? 'rot' : 'blau',
    });
    this.hud.layout(view, []);
    this.hud.drawTop(ctx, view, this.hudState(now));
    this.drawControls(ctx, view);
  }

  /** @param {number} now @returns {import('../battle-hud.js').HudState} */
  hudState(now) {
    const b = this.battle;
    const hall = b.buildings.some((/** @type {any} */ x) => CONFIG.buildings[x.type].townHall && !x.alive);
    const { percentStar, fullPercent } = CONFIG.battle.stars;
    const stars = [b.percent >= percentStar, hall, b.percent >= fullPercent].sort((x, y) => Number(y) - Number(x));
    const loot = b.koboldLoot ? (b.result ? b.result.loot : computeLoot(b, b.koboldLoot)) : null;
    return {
      title: this.title, ante: this.ante, lives: null,
      secondsLeft: Math.ceil(Math.max(0, b.durationTicks - b.tick) / CONFIG.battle.ticksPerSecond),
      percent: b.percent, stars, starSince: stars.map(() => -1), loot, timeMs: now, replay: true,
    };
  }

  /** Knöpfe und Zeitleiste unten. @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view */
  drawControls(ctx, view) {
    const { width, height } = view;
    const t = minTouch(view);
    const y = height - t / 2 - 6;
    const right = SETTINGS.leftHanded;
    const bw = 70;
    const xs = [8 + bw / 2, 8 + bw * 1.5 + 6, 8 + bw * 2.5 + 12].map((x) => (right ? width - x : x));
    this.backButton.place(xs[0], y, bw, t);
    this.pauseButton.label = this.paused ? P.play : P.pause;
    this.pauseButton.place(xs[1], y, bw, t);
    this.speedButton.place(xs[2], y, bw, t);
    for (const b of [this.backButton, this.pauseButton, this.speedButton]) b.render(ctx);
    // Zeitleiste
    const barW = width - (bw * 3 + 12 + 8) - 36;
    const barX = right ? 16 : 8 + bw * 3 + 12 + 20;
    const bar = { x: barX, y: y - 4, w: Math.max(40, barW), h: 8 };
    this.bar = bar;
    ctx.fillStyle = UI.ink;
    ctx.fillRect(bar.x - 1, bar.y - 1, bar.w + 2, bar.h + 2);
    ctx.fillStyle = WOOD.mid;
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
    const frac = this.scrub ? this.scrub.frac : Math.min(1, this.battle.tick / this.endTick);
    ctx.fillStyle = UI.gold;
    ctx.fillRect(bar.x, bar.y, Math.round(bar.w * frac), bar.h);
    const kx = Math.round(bar.x + bar.w * frac);
    ctx.fillStyle = UI.ink;
    ctx.fillRect(kx - 3, bar.y - 4, 7, bar.h + 8);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(kx - 2, bar.y - 3, 5, bar.h + 6);
    const tps = CONFIG.battle.ticksPerSecond;
    const tick = this.scrub ? Math.round(this.scrub.frac * this.endTick) : this.battle.tick;
    const label = `${Math.floor(tick / tps)} / ${Math.ceil(this.endTick / tps)} s`;
    pixelText(ctx, label, bar.x + bar.w / 2, bar.y - 12, { size: 8, align: 'center', color: UI.text });
    if (this.battle.ended && !this.scrub) pixelText(ctx, P.done, width / 2, height - t - 30, { size: 8, align: 'center', color: UI.gold });
    if (this.shared) {
      pixelText(ctx, P.sharedFrom, right ? width - 8 : 8, height - t - 30, { size: 8, align: right ? 'right' : 'left', color: UI.gold });
    }
    if (this.checkOk !== null) {
      pixelText(ctx, this.checkOk ? P.checkOk : P.checkBad, right ? width - 8 : 8, height - t - 16, {
        size: 8, align: right ? 'right' : 'left', color: this.checkOk ? UI.green : UI.red,
      });
    }
  }
}
