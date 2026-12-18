/**
 * Bauphase (SPEC 3–6): Dorf ansehen, bauen, upgraden, verschieben, Armee
 * ausbilden und forschen, dann «Bereit».
 *
 * Alle Änderungen gehen über actionSink.apply(action) (lokal:
 * match.applyAction, später Netzwerk); die Szene liest das Dorf nur.
 * Bedienung: Tippen wählt ein Gebäude (Info-Leiste), Halten und Ziehen
 * verschiebt es gratis, zwei Finger bewegen/zoomen die Kamera.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { findBuilding, highestLevelOf, occupancy, GRID_SIZE } from '../core/village-base.js';
import { artHeight } from '../render/buildings/index.js';
import { sparks, twinkle } from '../render/fx/bursts.js';
import { ParticlePool } from '../render/fx/particles.js';
import { fieldToIso } from '../render/iso.js';
import { SceneRenderer } from '../render/scene-renderer.js';
import { THEME } from '../render/theme.js';
import { playSfx } from '../audio/sfx.js';
import { music, soundSink } from './scene-audio.js';
import { BuildPlacer, drawRange } from './build-placer.js';
import { BuildButtons } from './build-hud.js';
import { armySink, buildAction, buildTarget, openTutorialUpgrade, watchTutorial } from './build-scene-tutorial.js';
import { tutorialStep } from './tutorial-steps.js';
import { askMenu, drawBuildHud, selectTiles } from './build-overlay.js';
import { createSandboxHost, BOT_ID } from './build-launch.js';
import { loadPixelFont } from './pixel-font.js';
import { PixelButton, UI } from './pixel-ui.js';
import { SETTINGS } from './settings.js';
import { Toasts } from './toast.js';
import { ArmyPanel } from './panels/army-panel.js';
import { Dialog } from './panels/dialog.js';
import { InfoBar, wallRow } from './panels/info-bar.js';
import { openLayoutSlots } from './panels/layout-slots.js';
import { ResearchPanel } from './panels/research-panel.js';
import { ShopPanel } from './panels/shop-panel.js';
import { BuildBounce } from './build-juice.js';
import { openAllWalls, openGroupUpgrade, openUpgrade } from './panels/upgrade-dialog.js';

const BU = CONFIG.buildUi;
const TPS = CONFIG.battle.ticksPerSecond;

export class BuildScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.renderer = new SceneRenderer(11);
    this.renderer.fx.options = SETTINGS;
    const cam = this.renderer.camera;
    cam.onTap = () => { this.selection = []; this.panel = null; };
    cam.onLongPress = () => {};
    this.toasts = new Toasts();
    this.dialog = new Dialog();
    this.particles = new ParticlePool(160);
    const toast = (/** @type {string} */ t, /** @type {boolean} */ e = true) => this.toasts.show(t, e);
    const village = () => this.host.side.village;
    const sink = soundSink({ apply: (/** @type {any} */ a) => this.host.apply(a), setReady: (/** @type {boolean} */ r) => this.host.setReady(r) }, village);
    this.sink = sink;
    this.placer = new BuildPlacer({ camera: cam, village, sink, toast, onPlaced: (ids) => { this.selection = ids.slice(0, 1); } });
    const close = () => { this.panel = null; };
    this.shop = new ShopPanel({ village, renderer: this.renderer, toast, close, pick: (type, e) => this.pick(type, e) });
    this.army = new ArmyPanel({ side: () => this.host.side, sink: armySink(this), renderer: this.renderer, dialog: this.dialog, toast, close });
    this.research = new ResearchPanel({ village, sink, renderer: this.renderer, toast, close });
    this.upgradeHost = { village, sink, dialog: this.dialog, toast, onUpgraded: (/** @type {number[]} */ ids) => this.celebrate(ids) };
    this.info = new InfoBar({
      village, selection: () => this.selection,
      upgrade: () => this.openUpgradeFor(this.selection),
      move: () => { this.moveArmed = true; toast('Halte das Gebäude und ziehe es.', false); },
      row: () => { this.selection = wallRow(village(), this.selection[0]); },
      allWalls: () => openAllWalls(this.upgradeHost),
      close: () => { this.selection = []; },
    });
    this.buttons = new BuildButtons({
      build: () => this.toggle('shop'), army: () => this.toggle('army'),
      research: () => {
        if (highestLevelOf(village(), 'labor') === 0) { toast('Forschung braucht ein Labor.'); return; }
        this.toggle('research');
      },
      undo: () => this.placer.undo(),
      layouts: () => openLayoutSlots({ village, dialog: this.dialog, toast, load: (p) => this.loadLayout(p) }),
      ready: () => this.pressReady(), cancelReady: () => this.host.setReady(false),
    });
    this.okButton = new PixelButton('', () => this.placer.confirm(), { fill: UI.greenDark, light: '#8fe39a' });
    this.noButton = new PixelButton('', () => this.placer.cancel(), { fill: UI.redDark, light: '#e88' });
    this.doneButton = new PixelButton('Mauern fertig', () => this.placer.cancel(), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.inventoryButton = new PixelButton('', () => this.placeInventory(), { fill: '#8a5a2b', light: '#c08a4a' });
    this.againButton = new PixelButton('Nochmal', () => this.enter({}));
    this.backButton = new PixelButton('Zurück', () => scenes.go('sandbox'), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.menuButton = new PixelButton('Menü', () => askMenu(this), { fill: '#5a4a3a', light: '#9a8a7a' });
    this.bounce = new BuildBounce();
    loadPixelFont();
  }

  /**
   * @param {{host?: import('./action-sink.js').LocalMatchHost, managed?: boolean, onMenu?: () => void,
   *   coop?: import('./build-coop.js').BuildCoop | null}} [params]
   *   managed: Teil eines Matches (Match-Controller): kein Sandbox-Bot, kein Phasenende-Bild; coop: 2vs2-Partner
   */
  enter(params = {}) {
    this.host = params.host ?? createSandboxHost();
    this.coop = params.coop ?? null;
    this.managed = Boolean(params.managed);
    this.onMenu = params.onMenu ?? null;
    music('dorf');
    this.bounce.reset();
    /** @type {number[]} */
    this.selection = [];
    /** @type {'shop' | 'army' | 'research' | null} */
    this.panel = null;
    this.moveArmed = false;
    /** @type {{building: number, pointer: number, x: number, y: number, at: number, startEvent: any} | null} */
    this.pending = null;
    /** @type {{id: number, fn: (e: any) => void} | null} */
    this.capture = null;
    this.botAt = 0;
    this.lastSecond = -1;
    this.cameraReady = false;
    this.renderer.camera.resetInput(); // keine Finger aus der letzten Ante mitnehmen
    this.dialog.close();
    this.placer.cancel();
    this.placer.undoStack = [];
    this.startPhase = this.host.match.phase;
    this.tutorialSeen = { ...this.host.side.tutorial };
  }

  /** Spotlight-Ziel fürs Tutorial. @param {string} name */
  tutorialTarget(name) {
    return buildTarget(this, name);
  }

  /** Aktion eines Tutorial-Schritts. @param {string} name */
  tutorialAction(name) {
    buildAction(this, name);
  }

  exit() {
    this.placer.cancel();
    this.dialog.close();
  }

  /** @param {'shop' | 'army' | 'research'} name */
  toggle(name) {
    this.panel = this.panel === name ? null : name;
    this.selection = [];
    this.placer.cancel();
  }

  get village() { return this.host.side.village; }

  get myReady() {
    return Boolean(this.host.side.ready[String(this.host.playerId)]);
  }

  get running() { return this.host.match.phase === this.startPhase; }

  secondsLeft() {
    const m = this.host.match;
    return Math.max(0, Math.ceil(((m.phaseEndsAtTick ?? m.tick) - m.tick) / TPS));
  }

  tick() {
    if (!this.running) return;
    this.host.tick();
    this.coop?.tick(this);
    watchTutorial(this);
    // Bot: wird bereit, kurz nachdem der Spieler bereit ist
    if (this.myReady && this.botAt && performance.now() >= this.botAt) {
      this.botAt = 0;
      this.host.readyFor(BOT_ID, true);
      this.host.tick();
    }
    const s = this.secondsLeft();
    if (s !== this.lastSecond) {
      if (s > 0 && s <= BU.warnSeconds && this.running) playSfx('countdown', { high: s <= 5 });
      this.lastSecond = s;
    }
  }

  pressReady() {
    if (this.myReady) return;
    const r = this.host.setReady(true);
    if (!r.ok) { this.toasts.show(r.reason ?? 'Geht nicht.'); return; }
    playSfx('ready');
    this.placer.cancel();
    this.panel = null;
    if (!this.managed) this.botAt = performance.now() + BU.sandbox.botReadyAfterMs;
  }

  /**
   * Gebäude aus dem Shop an den Finger hängen.
   * @param {string} type @param {any} e Finger, der es aus der Tafel zieht (oder null)
   */
  pick(type, e) {
    this.panel = null;
    this.selection = [];
    this.placer.startNew(type, e ? { x: e.x, y: e.y } : null);
    if (e) this.capture = { id: e.id, fn: (ev) => this.placer.handle(ev) };
  }

  placeInventory() {
    const b = this.village.buildings.find((x) => x.x === null);
    if (b) { this.panel = null; this.placer.startInventory(b.id); }
  }

  /** @param {Array<{id: number, x: number, y: number}>} positions */
  loadLayout(positions) {
    const before = this.village.buildings.filter((b) => b.x !== null).map((b) => ({ id: b.id, x: /** @type {number} */ (b.x), y: /** @type {number} */ (b.y) }));
    const r = this.sink.apply({ type: 'arrange', positions });
    if (!r.ok) { this.toasts.show(`Layout passt nicht: ${r.reason}`); return false; }
    this.placer.pushUndo(before);
    return true;
  }

  /** @param {number[]} ids */
  openUpgradeFor(ids) {
    if (ids.length > 1) { openGroupUpgrade(this.upgradeHost, ids); return; }
    if (tutorialStep(this.host.match, this.host.side) === 2 && ids[0] === this.host.side.tutorial.kanoneId) {
      openTutorialUpgrade(this);
      return;
    }
    const b = findBuilding(this.village, ids[0]);
    if (!b || b.x === null || b.y === null) return;
    // Gebäude in die obere Bildhälfte fahren, damit die Vorschau sichtbar bleibt
    const cam = this.renderer.camera;
    const size = CONFIG.buildings[b.type].size;
    const p = fieldToIso(b.x + BORDER + size / 2, b.y + BORDER + size / 2);
    cam.flight = { fromX: cam.x, fromY: cam.y, toX: p.x, toY: p.y + (cam.viewport.h * 0.22) / cam.zoom, t: 0 };
    openUpgrade(this.upgradeHost, ids[0]);
  }

  /** Funken nach einem Upgrade. @param {number[]} ids */
  celebrate(ids) {
    for (const id of ids.slice(0, 20)) {
      const b = findBuilding(this.village, id);
      if (!b || b.x === null || b.y === null) continue;
      const size = CONFIG.buildings[b.type].size;
      const p = fieldToIso(b.x + BORDER + size / 2, b.y + BORDER + size / 2);
      const z = artHeight(b.type, b.level) * 0.6;
      sparks(this.particles, p.x, p.y, z, ids.length > 1 ? 4 : 14);
      twinkle(this.particles, p.x, p.y, UI.gold, ids.length > 1 ? 3 : 10);
    }
    this.toasts.show(ids.length > 1 ? `${ids.length} Mauern verbessert!` : 'Upgrade fertig!', false);
  }

  /** Gebäude-ID unter einem Bildschirmpunkt (0 = keines). @param {number} px @param {number} py */
  buildingAt(px, py) {
    const c = this.placer.cellAt(px, py);
    if (c.x < 0 || c.y < 0 || c.x >= GRID_SIZE || c.y >= GRID_SIZE) return 0;
    return occupancy(this.village)[c.y * GRID_SIZE + c.x];
  }

  /** Ist der Punkt auf dem gehaltenen Gebäude (± 1 Feld)? @param {number} px @param {number} py */
  onHeld(px, py) {
    const h = this.placer.held;
    if (!h) return false;
    const c = this.placer.cellAt(px, py);
    const size = CONFIG.buildings[h.type].size;
    return c.x >= h.x - 1 && c.x <= h.x + size && c.y >= h.y - 1 && c.y <= h.y + size;
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) { this.renderer.camera.onWheel(e); }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    if (this.coop?.handle(e, this)) return;
    const cam = this.renderer.camera;
    if (this.capture && e.id === this.capture.id) {
      this.capture.fn(e);
      if (e.type === 'up' || e.type === 'cancel') this.capture = null;
      return;
    }
    // zweiter Finger: laufendes Ziehen abbrechen, Kamera übernimmt
    if (e.type === 'down' && (this.capture || this.pending)) {
      if (this.capture) { this.capture.fn({ ...e, type: 'cancel', id: this.capture.id }); this.capture = null; }
      if (this.pending) { cam.handle(this.pending.startEvent); this.pending = null; }
      cam.handle(e);
      return;
    }
    if (!this.running) {
      if (this.managed) return;
      for (const b of [this.againButton, this.backButton]) if (b.handle(e)) return;
      return;
    }
    if (this.dialog.open) { this.dialog.handle(e); return; }
    if (this.onMenu && this.menuButton.handle(e)) return;
    if (this.pending && e.id === this.pending.pointer) { this.pendingPointer(e); return; }
    const p = this.placer;
    const extra = [this.okButton, this.noButton, this.doneButton, this.inventoryButton];
    for (const b of extra) if (b.handle(e)) return;
    // offenes Panel liegt über den Knöpfen unten
    const panel = this.panel === 'shop' ? this.shop : this.panel === 'army' ? this.army : this.panel === 'research' ? this.research : null;
    if (panel && panel.handle(e)) return;
    if (this.buttons.handle(e)) return;
    if (this.info.handle(e)) return;
    if (this.myReady) { cam.handle(e); return; }
    if (e.type === 'down' && cam.fingers.size === 0) {
      if ((p.held && this.onHeld(e.x, e.y)) || (p.wallTool && !p.held)) {
        p.handle(e);
        this.capture = { id: e.id, fn: (ev) => p.handle(ev) };
        return;
      }
      const id = !p.active ? this.buildingAt(e.x, e.y) : 0;
      if (id && !this.coop?.blocked(id, this)) {
        if (this.moveArmed && this.selection.includes(id)) { this.startMoving(id, e); return; }
        this.pending = { building: id, pointer: e.id, x: e.x, y: e.y, at: performance.now(), startEvent: e };
        return;
      }
    }
    cam.handle(e);
  }

  /**
   * Finger auf einem Gebäude: Tippen = auswählen, Halten = verschieben,
   * Wischen = Kamera.
   * @param {import('./pointer.js').GamePointerEvent} e
   */
  pendingPointer(e) {
    const pd = /** @type {NonNullable<BuildScene['pending']>} */ (this.pending);
    if (e.type === 'move') {
      if (Math.hypot(e.x - pd.x, e.y - pd.y) > CONFIG.input.tapMoveTolerance) {
        this.pending = null;
        const cam = this.renderer.camera;
        cam.handle(pd.startEvent);
        cam.handle(e);
      }
      return;
    }
    this.pending = null;
    if (e.type === 'up') {
      this.selection = this.selection.length > 1 && this.selection.includes(pd.building) ? this.selection : [pd.building];
      this.panel = null;
      if (pd.building === this.host.side.tutorial.kanoneId) this.scenes.emit?.('cannonSelected');
    }
  }

  /** Halten erkannt: Gebäude (oder ausgewählte Reihe) aufnehmen. @param {number} id @param {any} e */
  startMoving(id, e) {
    const ids = this.selection.length > 1 && this.selection.includes(id) ? [id, ...this.selection.filter((x) => x !== id)] : [id];
    if (this.coop && !this.coop.grab(ids, this)) return;
    this.selection = ids;
    this.moveArmed = false;
    this.placer.startMove(ids, { x: e.x, y: e.y });
    this.capture = { id: e.id, fn: (ev) => this.placer.handle(ev) };
  }

  /** Langes Drücken prüfen (pro Bild). @param {number} now */
  checkHold(now) {
    const pd = this.pending;
    if (pd && now - pd.at >= CONFIG.input.longPressMs) {
      this.pending = null;
      this.startMoving(pd.building, { id: pd.pointer, x: pd.x, y: pd.y });
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const now = performance.now();
    const cam = this.renderer.camera;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, view.width, view.height);
    cam.setViewport(0, 0, view.width, view.height);
    if (!this.cameraReady) { cam.reset(); this.cameraReady = true; }
    this.renderer.frame();
    this.checkHold(now);
    this.particles.update(this.renderer.dt);
    const vil = this.village;
    this.bounce.update(vil, now);
    const p = this.placer;
    const ghosts = p.ghosts();
    const dlg = this.dialog.spec;
    if (dlg && this.selection.length === 1 && dlg.title.endsWith('upgraden')) {
      const b = findBuilding(vil, this.selection[0]);
      if (b && b.x !== null && b.y !== null && b.level < CONFIG.buildings[b.type].maxLevel) {
        ghosts.push({ type: b.type, level: b.level + 1, x: b.x, y: b.y, alpha: BU.previewAlpha });
      }
    }
    const sel = new Set(this.selection);
    this.renderer.renderVillage(ctx, vil, {
      grid: p.active, hide: p.hidden(), ghosts, bounce: (id) => this.bounce.scaleOf(id, now),
      under: (c) => {
        for (const b of vil.buildings) {
          if (!sel.has(b.id) || b.x === null || b.y === null || p.hidden().has(b.id)) continue;
          selectTiles(c, b.x, b.y, CONFIG.buildings[b.type].size);
        }
        if (this.selection.length === 1 && !p.held) {
          const b = findBuilding(vil, this.selection[0]);
          if (b && b.x !== null && b.y !== null) drawRange(c, b.type, b.x, b.y);
        }
        p.drawOverlay(c);
        this.coop?.drawWorld(c, vil, now);
      },
      over: (c) => this.particles.draw(c),
    });
    drawBuildHud(this, ctx, view, now);
    this.coop?.drawHud(ctx, view, this.host.side, now);
  }
}
