/**
 * Kampf-Szene für echte Spiele (SPEC 9, 10). Die Debug-Szene «Kampf-Test»
 * bleibt für Tests bestehen.
 *
 * Ablauf: Countdown «3, 2, 1, Los!» (zählt nicht zur Kampfzeit, Kamera zeigt
 * das ganze Dorf) → Kampf → Ergebnis-Karte → «Weiter» oder Replay.
 * Absetzen geht nur über inputSink.deploy({type, cellX, cellY}); im
 * Einzelspieler ist das ein LocalInputSink (Ausführung bei tick + 5).
 * Replay: gleiche Szene ohne Truppenleiste, ×1/×2/×4 und Pause; spielt die
 * gespeicherten Eingaben ab und prüft die Prüfsumme mit replayBattle.
 */
import { CONFIG } from '../config.js';
import { createBattle, canDeployAt, loadInputs, replayBattle, step } from '../core/battle.js';
import { computeLoot } from '../core/battle-result.js';
import { pvpLoser } from '../core/match-results.js';
import { SceneRenderer } from '../render/scene-renderer.js';
import { THEME } from '../render/theme.js';
import { SETTINGS } from './settings.js';
import { LocalInputSink } from './input-sink.js';
import { BattleHud } from './battle-hud.js';
import { DeployController } from './battle-deploy.js';
import { ResultCard } from './battle-result-card.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';
import { loadPixelFont, pixelText } from './pixel-font.js';
import { battleTarget } from './battle-tutorial.js';

const UIC = CONFIG.battleUi;
const TPS = CONFIG.battle.ticksPerSecond;

/**
 * @typedef {object} RecordedBattle
 * @property {import('../core/battle.js').BattleParams} params
 * @property {import('../core/battle.js').BattleInput[]} inputs
 * @property {import('../core/battle-result.js').BattleResult} result
 */

/**
 * @typedef {object} BattleSceneParams
 * @property {import('../core/battle.js').BattleParams} params
 * @property {string} title              Gegner- bzw. Kobold-Dorf-Name
 * @property {number} ante
 * @property {number} [playerId]
 * @property {'blau' | 'rot'} [color]    eigene Spielerfarbe
 * @property {{lives: [number, number], opponent: RecordedBattle}} [pvp]
 * @property {(battle: any, playerId: number) => import('./input-sink.js').InputSink} [makeSink]
 * @property {(summary: {result: any, info: any}) => void} [onDone]  nach «Weiter»
 */

export class BattleScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.renderer = new SceneRenderer(7);
    this.renderer.fx.options = SETTINGS;
    this.renderer.camera.onTap = () => {};
    this.renderer.camera.onLongPress = (px, py) => this.renderer.showInfoAt(px, py);
    this.hud = new BattleHud();
    this.deploy = new DeployController({
      camera: this.renderer.camera,
      selectedType: () => (this.canAct() && this.available(this.selected) > 0 ? this.selected : null),
      canDeploy: (cx, cy) => canDeployAt(this.battle, cx, cy),
      send: (cmd) => {
        const ok = this.sink.deploy(cmd).ok;
        if (ok) this.scenes.emit?.('troopDeployed');
        return ok;
      },
    });
    this.surrenderButton = new PixelButton('Aufgeben', () => { this.confirming = true; },
      { fill: UI.redDark, light: '#e88' });
    this.confirmYes = new PixelButton('Ja, aufgeben', () => { this.confirming = false; this.sink.surrender(); },
      { fill: UI.redDark, light: '#e88' });
    this.confirmNo = new PixelButton('Weiterkämpfen', () => { this.confirming = false; });
    this.speedButtons = UIC.replaySpeeds.map((s) => new PixelButton(`×${s}`, () => { this.speed = s; this.paused = false; }));
    this.pauseButton = new PixelButton('Pause', () => { this.paused = !this.paused; });
    this.backButton = new PixelButton('Zurück', () => this.showResult());
    this.card = new ResultCard({
      onNext: () => this.finish(),
      onReplay: () => this.startReplay(this.recorded()),
      onOppReplay: () => { if (this.setup.pvp) this.startReplay(this.setup.pvp.opponent, true); },
    });
    /** @type {number | null} Finger, der gerade eine Truppenkarte hält */
    this.cardPointer = null;
    loadPixelFont();
  }

  /** @param {BattleSceneParams} setup */
  enter(setup) {
    this.setup = setup;
    this.playerId = setup.playerId ?? 1;
    this.battle = createBattle(setup.params);
    this.sink = (setup.makeSink ?? ((b, id) => new LocalInputSink(b, id)))(this.battle, this.playerId);
    this.types = Object.keys(this.battle.reserve);
    this.selected = this.types[0] ?? '';
    /** @type {'countdown' | 'fight' | 'ended' | 'result' | 'replay'} */
    this.phase = 'countdown';
    this.phaseStart = performance.now();
    this.prev = new Map();
    this.confirming = false;
    this.replayOf = null;
    this.speed = 1;
    this.paused = false;
    this.starSince = [-1, -1, -1];
    this.shownLoot = { gold: 0, energy: 0 };
    this.cameraReady = false;
    this.deploy.cancel();
    this.card.hide();
    for (const b of this.allButtons()) b.pressedBy = null;
  }

  exit() {
    this.deploy.cancel();
  }

  allButtons() {
    return [this.surrenderButton, this.confirmYes, this.confirmNo, ...this.speedButtons, this.pauseButton, this.backButton];
  }

  /** Darf der Spieler gerade absetzen? */
  canAct() {
    return this.phase === 'fight' && !this.battle.ended;
  }

  /**
   * Vorrat minus schon gesendete, noch nicht ausgeführte Befehle.
   * @param {string} type
   */
  available(type) {
    const queued = this.battle.pending.filter((i) => i.kind === 'deploy' && i.type === type).length;
    return Math.max(0, (this.battle.reserve[type] ?? 0) - queued);
  }

  /** @returns {RecordedBattle} der eigene Kampf */
  recorded() {
    return { params: this.setup.params, inputs: this.battle.inputs, result: this.battle.result };
  }

  tick() {
    const now = performance.now();
    if (this.phase === 'countdown' && now - this.phaseStart >= UIC.countdownSeconds * 1000) {
      this.phase = 'fight';
      this.phaseStart = now;
    }
    if (this.phase === 'fight') {
      this.stepOnce();
      if (this.battle.ended) { this.phase = 'ended'; this.phaseStart = now; }
    } else if (this.phase === 'ended' && now - this.phaseStart > 900) {
      this.showResult();
    } else if (this.phase === 'replay' && !this.paused && !this.battle.ended) {
      for (let i = 0; i < this.speed && !this.battle.ended; i++) this.stepOnce();
    }
    if (!this.deploy.fingerOnField && this.available(this.selected) === 0) {
      const next = this.types.find((t) => this.available(t) > 0);
      if (next) this.selected = next;
    }
  }

  stepOnce() {
    this.prev = new Map(this.battle.troops.map((t) => [t.id, { x: t.x, y: t.y }]));
    step(this.battle);
  }

  /** Ergebnis-Karte zum eigenen Kampf zeigen (auch nach einem Replay). */
  showResult() {
    if (this.replayOf) {
      this.battle = this.ownBattle;
      this.replayOf = null;
    }
    this.phase = 'result';
    this.card.show(this.resultInfo(), performance.now());
  }

  /** @returns {import('./battle-result-card.js').ResultInfo} */
  resultInfo() {
    const r = this.battle.result;
    const mine = { stars: r.stars, percent: r.percent };
    if (!this.setup.pvp) {
      const verdict = r.stars > 0 ? 'Raid geschafft!' : 'Raid vorbei';
      return { mode: 'kobold', title: this.setup.title, mine, loot: r.loot, verdict };
    }
    const opp = this.setup.pvp.opponent.result;
    const loser = pvpLoser({ ...mine, ticksUsed: r.ticksUsed }, opp);
    const blood = this.setup.ante >= CONFIG.match.bloodMoonFromAnte;
    const loss = blood ? CONFIG.match.lifeLoss.bloodMoon : CONFIG.match.lifeLoss.normal;
    const before = this.setup.pvp.lives;
    /** @type {[number, number]} */
    const after = [0, 1].map((s) => Math.max(0, before[s] - (loser === null ? loss.draw : loser === s ? loss.loser : 0)));
    const verdict = loser === null ? 'Unentschieden' : loser === 0 ? 'Verloren' : 'Gewonnen!';
    return { mode: 'pvp', title: `gegen ${this.setup.title}`, mine, opp: { stars: opp.stars, percent: opp.percent },
      livesBefore: before, livesAfter: after, verdict };
  }

  /**
   * Replay eines aufgezeichneten Kampfs in dieser Szene.
   * @param {RecordedBattle} rec
   * @param {boolean} [opponent] Angriff des Gegners auf das eigene Dorf
   */
  startReplay(rec, opponent = false) {
    if (!this.replayOf) this.ownBattle = this.battle;
    this.replayOf = { rec, opponent, check: replayBattle(rec.params, rec.inputs).checksum };
    this.battle = createBattle(rec.params);
    loadInputs(this.battle, rec.inputs);
    this.prev = new Map();
    this.phase = 'replay';
    this.speed = 1;
    this.paused = false;
    this.starSince = [-1, -1, -1];
    this.shownLoot = { gold: 0, energy: 0 };
    this.card.hide();
    this.renderer.camera.reset();
  }

  /** «Weiter»: zurück zum Aufrufer. */
  finish() {
    const summary = { result: this.battle.result, info: this.card.info, inputs: this.battle.inputs };
    this.card.hide();
    if (this.setup.onDone) this.setup.onDone(summary);
    else this.scenes.go('sandbox');
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) {
    this.renderer.camera.onWheel(e);
  }

  /** Spotlight-Ziel fürs Tutorial. @param {string} name */
  tutorialTarget(name) {
    return battleTarget(this, name);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    const now = performance.now();
    if (this.card.handle(e)) return;
    if (this.confirming) {
      if (!this.confirmYes.handle(e)) this.confirmNo.handle(e);
      return;
    }
    if (this.phase === 'replay') {
      for (const b of [...this.speedButtons, this.pauseButton, this.backButton]) if (b.handle(e)) return;
    } else if (this.canAct() && this.surrenderButton.handle(e)) {
      return;
    }
    if (this.cardPointer === e.id) {
      if (e.type === 'up' || e.type === 'cancel') this.cardPointer = null;
      return;
    }
    const { width } = this.scenes.view;
    if (e.type === 'down' && this.phase !== 'replay') {
      const type = this.hud.cardAt(e.x, e.y);
      if (type) {
        if (this.available(type) > 0) { this.selected = type; this.scenes.emit?.('troopSelected'); }
        this.cardPointer = e.id;
        return;
      }
    }
    if (e.type === 'down' && this.renderer.camera.fingers.size === 0 && !this.deploy.fingerOnField
      && this.hud.covers(e.x, e.y, width, this.phase !== 'replay')) return;
    if (this.canAct()) this.deploy.handle(e, now);
    else this.renderer.camera.handle(e);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const view = this.scenes.view;
    const now = performance.now();
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, view.width, view.height);
    const cam = this.renderer.camera;
    cam.setViewport(0, 0, view.width, view.height);
    if (!this.cameraReady) { cam.reset(); this.cameraReady = true; this.fitZoom = cam.zoom; }
    this.zoomAfterCountdown(now);
    this.renderer.frame();
    this.deploy.update(now);
    const replay = this.phase === 'replay';
    const opp = replay && this.replayOf?.opponent;
    const showZone = this.canAct() && (this.deploy.fingerOnField || this.deploy.flash(now) > 0);
    this.renderer.renderBattle(ctx, this.battle, this.prev, this.phase === 'fight' || replay ? alpha : 1, {
      redZone: showZone, redFlash: this.deploy.flash(now),
      attacker: opp ? (this.setup.color === 'rot' ? 'blau' : 'rot') : (this.setup.color ?? 'blau'),
    });
    this.hud.layout(view, replay ? [] : this.types);
    this.hud.drawTop(ctx, view, this.hudState(now, replay, opp));
    if (!replay) {
      const cards = this.types.map((type) => ({ type, count: this.available(type), level: this.battle.research[type] ?? 1 }));
      this.hud.drawTroopBar(ctx, cards, this.selected,
        (c, type, level, x, y, s) => this.renderer.troops.icon(c, type, level, this.setup.color ?? 'blau', x, y, s));
    }
    this.drawButtons(ctx, view, replay);
    if (this.phase === 'countdown' || (this.phase === 'fight' && now - this.phaseStart < UIC.goMs)) this.drawCountdown(ctx, view, now);
    if (this.confirming) this.drawConfirm(ctx, view);
    this.card.render(ctx, view, now);
  }

  /** Nach «Los!» fährt der Zoom vom ganzen Dorf etwas näher (falls niemand zoomt). */
  zoomAfterCountdown(now) {
    const cam = this.renderer.camera;
    if (this.phase !== 'fight' || cam.fingers.size > 0 || !this.fitZoom) return;
    const k = Math.min(1, (now - this.phaseStart) / UIC.overviewMs);
    if (k >= 1) { this.fitZoom = 0; return; }
    const v = cam.viewport;
    const target = this.fitZoom * (1 + (UIC.overviewZoomPct / 100 - 1) * (1 - (1 - k) ** 3));
    cam.zoomAt(target, v.x + v.w / 2, v.y + v.h / 2);
  }

  /** @returns {import('./battle-hud.js').HudState} */
  hudState(now, replay, opp) {
    const b = this.battle;
    const hall = b.buildings.some((x) => CONFIG.buildings[x.type].townHall && !x.alive);
    const { percentStar, fullPercent } = CONFIG.battle.stars;
    const stars = [b.percent >= percentStar, hall, b.percent >= fullPercent];
    stars.sort((x, y) => Number(y) - Number(x));
    stars.forEach((on, i) => {
      if (on && this.starSince[i] < 0) this.starSince[i] = now;
      if (!on) this.starSince[i] = -1;
    });
    const ticksLeft = this.phase === 'countdown' ? b.durationTicks : b.durationTicks - b.tick;
    let loot = null;
    if (b.koboldLoot) {
      const target = b.result ? b.result.loot : computeLoot(b, b.koboldLoot);
      const k = Math.min(1, (this.renderer.dt / 1000) * UIC.lootCountPerSecond);
      for (const r of /** @type {const} */ (['gold', 'energy'])) {
        this.shownLoot[r] += (target[r] - this.shownLoot[r]) * k;
        if (Math.abs(target[r] - this.shownLoot[r]) < 1) this.shownLoot[r] = target[r];
      }
      loot = { gold: Math.round(this.shownLoot.gold), energy: Math.round(this.shownLoot.energy) };
    }
    return {
      title: opp ? 'Gegner greift an' : this.setup.title, ante: this.setup.ante,
      lives: this.setup.pvp ? this.setup.pvp.lives : null,
      secondsLeft: Math.ceil(Math.max(0, ticksLeft) / TPS), percent: b.percent, stars, starSince: this.starSince,
      loot, timeMs: now, replay,
    };
  }

  /** @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view @param {boolean} replay */
  drawButtons(ctx, view, replay) {
    const t = minTouch(view);
    if (!replay) {
      this.surrenderButton.visible = this.canAct();
      this.surrenderButton.place(view.width - 8 - Math.max(t, 96) / 2, 6 + t / 2, Math.max(t, 96), t);
      this.surrenderButton.render(ctx);
      return;
    }
    const list = [...this.speedButtons, this.pauseButton, this.backButton];
    const w = Math.max(t, 56);
    const x0 = view.width / 2 - ((list.length - 1) * (w + 6)) / 2;
    this.pauseButton.label = this.paused ? 'Weiter' : 'Pause';
    list.forEach((b, i) => {
      b.fill = b === this.speedButtons[UIC.replaySpeeds.indexOf(this.speed)] && !this.paused ? '#c08a1e' : UI.green;
      b.place(x0 + i * (w + 6), view.height - 8 - t / 2, w, t);
      b.render(ctx);
    });
    if (this.battle.ended && this.replayOf) {
      const same = this.battle.result.checksum === this.replayOf.check;
      pixelText(ctx, same ? 'Replay fertig · Prüfsumme gleich ✓' : 'Prüfsumme verschieden ✗',
        view.width / 2, view.height - t - 22, { size: 8, align: 'center', color: same ? UI.green : UI.red });
    }
  }

  /** @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number}} view @param {number} now */
  drawCountdown(ctx, view, now) {
    let text = 'Los!';
    let k = (now - this.phaseStart) / UIC.goMs;
    if (this.phase === 'countdown') {
      const ms = now - this.phaseStart;
      text = String(UIC.countdownSeconds - Math.floor(ms / 1000));
      k = (ms % 1000) / 1000;
    }
    const scale = 1 + 1.2 * (1 - Math.min(1, k * 3)) ** 2;
    ctx.save();
    ctx.globalAlpha = k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
    ctx.translate(Math.round(view.width / 2), Math.round(view.height / 2 - 10));
    ctx.scale(scale, scale);
    pixelText(ctx, text, 0, 0, { size: 40, align: 'center', color: text === 'Los!' ? UI.gold : UI.text });
    ctx.restore();
  }

  /** @param {CanvasRenderingContext2D} ctx @param {{width: number, height: number, scale: number}} view */
  drawConfirm(ctx, view) {
    const t = minTouch(view);
    ctx.fillStyle = 'rgba(10, 6, 4, 0.55)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = Math.min(view.width - 24, 300);
    const h = 70 + t;
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2;
    pixelPanel(ctx, x, y, w, h);
    pixelText(ctx, 'Wirklich aufgeben?', x + w / 2, y + 20, { size: 10, align: 'center' });
    pixelText(ctx, 'Der Kampf endet sofort.', x + w / 2, y + 38, { size: 6, align: 'center', color: UI.dim });
    const bw = (w - 30) / 2;
    this.confirmYes.place(x + 10 + bw / 2, y + h - 10 - t / 2, bw, t);
    this.confirmNo.place(x + w - 10 - bw / 2, y + h - 10 - t / 2, bw, t);
    this.confirmYes.render(ctx);
    this.confirmNo.render(ctx);
  }
}
