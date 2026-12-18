/**
 * Einstiegspunkt von Kobold-Raid.
 * Richtet Canvas, Eingabe, Szenen und die Spielschleife ein.
 *
 * Spielschleife: Logik-Ticks mit fester Rate (CONFIG.battle.ticksPerSecond)
 * nach dem Akkumulator-Muster; gezeichnet wird bei jeder Bildwiederholung
 * mit einem Interpolationsfaktor alpha (0..1) zwischen zwei Ticks.
 * Prompt 25: höchstens 30 Bilder/s bei Grafik «Sparsam» und in ruhigen
 * Bauphasen; versteckter Tab = kein Zeichnen, Logik/Netz laufen per Timer
 * weiter; Bildschirm bleibt im Match an (Wake Lock); Service Worker für
 * den Offline-Start; Sprites werden im Hintergrund vorbereitet.
 */
import { CONFIG } from './config.js';
import { CanvasView } from './render/canvas.js';
import { attachPointerInput } from './ui/pointer.js';
import { SceneManager } from './ui/scenes.js';
import { TitleScene } from './ui/menus/title-scene.js';
import { SandboxScene } from './ui/sandbox-scene.js';
import { BuildScene } from './ui/build-scene.js';
import { DebugPathScene } from './ui/debug-path.js';
import { DebugBattleScene } from './ui/debug-battle.js';
import { GalleryScene } from './ui/gallery-scene.js';
import { BattleScene } from './ui/battle-scene.js';
import { MatchCardScene } from './ui/match-card-scene.js';
import { MatchOptionsScene } from './ui/menus/match-options-scene.js';
import { MatchEndScene } from './ui/menus/match-end-scene.js';
import { SettingsScene } from './ui/menus/settings-scene.js';
import { HowtoScene } from './ui/menus/howto-scene.js';
import { CreditsScene } from './ui/menus/credits-scene.js';
import { ReplaysScene } from './ui/menus/replays-scene.js';
import { ReplayPlayerScene } from './ui/menus/replay-player-scene.js';
import { LobbyScene } from './ui/lobby-scene.js';
import { TutorialOverlay } from './ui/tutorial.js';
import { defaultStore } from './ui/match-save.js';
import { wireAudio } from './ui/scene-audio.js';
import { SoundTestScene } from './ui/sound-test-scene.js';
import { applyArtRes, qualityLevel } from './ui/settings.js';
import { PERF } from './ui/perf-meter.js';
import { Button } from './ui/button.js';
import { minTouch } from './ui/pixel-ui.js';
import { DEVICE, frameCap } from './ui/device.js';
import { UpdateBanner, registerServiceWorker } from './ui/pwa.js';
import { startPreload } from './render/preload.js';
import { setupNativeApp } from './ui/native-app.js';
import { StressScene } from './ui/stress-scene.js';

const TICK_MS = 1000 / CONFIG.battle.ticksPerSecond;

/**
 * Startet das Spiel.
 */
function boot() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game'));
  const canvasView = new CanvasView(canvas);
  applyArtRes(); // HD-Grafik je nach Qualität (Einstellungen)
  canvasView.ratioCap = () => qualityLevel().pixelRatio ?? CONFIG.view.maxPixelRatio;
  canvasView.resize();
  const scenes = new SceneManager();

  scenes.view = canvasView.view;
  Button.minHit = minTouch(canvasView.view);
  canvasView.resizeListeners.push((view) => {
    scenes.view = view;
    Button.minHit = minTouch(view); // jede Tippfläche mind. 44 pt
  });

  wireAudio({ pointerTarget: canvas }); // Ton erst nach der ersten Berührung (Handy-Regel)
  attachPointerInput(canvas, (cx, cy) => canvasView.toGame(cx, cy), (e) => { input.last = performance.now(); scenes.pointer(e); });
  // Mausrad-Zoom für Desktop-Tests (Iso-Ansicht)
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = canvasView.toGame(e.clientX, e.clientY);
    const lines = e.deltaMode === 1 ? 16 : 1; // Zeilen → Pixel
    input.last = performance.now();
    scenes.wheel({ x: p.x, y: p.y, deltaY: e.deltaY * lines });
  }, { passive: false });

  scenes.add('title', new TitleScene(scenes));
  scenes.add('sandbox', new SandboxScene(scenes));
  scenes.add('debug-path', new DebugPathScene(scenes));
  scenes.add('debug-battle', new DebugBattleScene(scenes));
  scenes.add('gallery', new GalleryScene(scenes));
  scenes.add('battle', new BattleScene(scenes));
  scenes.add('build', new BuildScene(scenes));
  scenes.add('match-card', new MatchCardScene(scenes));
  scenes.add('match-options', new MatchOptionsScene(scenes));
  scenes.add('match-end', new MatchEndScene(scenes));
  scenes.add('settings', new SettingsScene(scenes));
  scenes.add('howto', new HowtoScene(scenes));
  scenes.add('credits', new CreditsScene(scenes));
  scenes.add('replays', new ReplaysScene(scenes));
  scenes.add('replay-player', new ReplayPlayerScene(scenes));
  scenes.add('lobby', new LobbyScene(scenes));
  scenes.add('sound-test', new SoundTestScene(scenes));
  scenes.add('stress', new StressScene(scenes));
  scenes.overlay = new TutorialOverlay(scenes, defaultStore());
  const banner = new UpdateBanner();
  scenes.banner = banner;
  registerServiceWorker(banner);
  setupNativeApp();
  scenes.go('title');
  // Für automatische Browser-Tests (tools/, Playwright): Szenen von aussen lesbar
  /** @type {any} */ (window).koboldRaid = { scenes, perf: PERF };

  startLoop(canvasView, scenes);
  // Sprites im Hintergrund vorbereiten, sobald das Titelbild steht (Ladebalken im Titel)
  requestAnimationFrame(() => startPreload());
}

/** Zeitpunkt der letzten Eingabe (Akku: ruhige Bauphase erkennen). */
const input = { last: 0 };

/**
 * Bilder pro Sekunde, höchstens (siehe frameCap in device.js).
 * @param {SceneManager} scenes @param {number} now
 * @returns {number}
 */
function fpsCap(scenes, now) {
  const scene = /** @type {any} */ (scenes.current);
  return frameCap(qualityLevel().fps, scenes.currentName, now - input.last, Boolean(scene?.renderer?.camera?.moving));
}

/**
 * Feste Logikrate, freie Zeichenrate.
 * @param {CanvasView} canvasView
 * @param {SceneManager} scenes
 */
function startLoop(canvasView, scenes) {
  let lastTime = performance.now();
  let accumulator = 0;
  let lastDraw = -1e9;
  let logicMs = 0; // Logik-Zeit seit dem letzten Bild (Messung)
  /** @type {ReturnType<typeof setInterval> | null} Logik ohne Bild, solange der Tab versteckt ist */
  let hiddenTimer = null;

  /** Logik-Ticks nachholen. @param {number} now @param {number} maxMs */
  function advance(now, maxMs) {
    const delta = Math.min(now - lastTime, maxMs);
    lastTime = now;
    accumulator += delta;
    const t0 = performance.now();
    while (accumulator >= TICK_MS) {
      scenes.tick();
      accumulator -= TICK_MS;
    }
    logicMs += performance.now() - t0;
  }

  /** @param {number} now */
  function frame(now) {
    if (DEVICE.hidden) return; // versteckt: nicht zeichnen (der Timer rechnet weiter)
    advance(now, CONFIG.view.maxFrameMs);
    DEVICE.update(scenes.currentName, scenes.ticker !== null);

    // Begrenzung: Grafik «Sparsam» oder ruhige Bauphase (Logik läuft weiter)
    const fps = fpsCap(scenes, now);
    if (fps <= 0 || now - lastDraw >= 1000 / fps - 2) {
      lastDraw = now;
      const alpha = accumulator / TICK_MS;
      const t1 = performance.now();
      canvasView.checkRatio(); // Grafik «Sparsam»: Pixelverhältnis 1
      canvasView.beginFrame();
      Button.drawn.length = 0;
      scenes.render(canvasView.ctx, alpha);
      if (PERF.syncDraw) canvasView.ctx.getImageData(0, 0, 1, 1);
      PERF.record(now, logicMs, performance.now() - t1);
      PERF.render(canvasView.ctx, scenes.view);
      logicMs = 0;
    }
    requestAnimationFrame(frame);
  }

  // Tab versteckt: Zeichnen anhalten, Logik und Netz laufen weiter (Timer statt Bildwiederholung)
  /** @param {boolean} hidden */
  const onVisibility = (hidden) => {
    if (hidden && !hiddenTimer) {
      hiddenTimer = setInterval(() => advance(performance.now(), CONFIG.view.hiddenMaxStepMs), TICK_MS);
    } else if (!hidden) {
      if (hiddenTimer) clearInterval(hiddenTimer);
      hiddenTimer = null;
      lastTime = performance.now();
      requestAnimationFrame(frame);
    }
  };
  DEVICE.visibilityListeners.push(onVisibility);
  if (DEVICE.hidden) onVisibility(true); // im Hintergrund geöffnet
  else requestAnimationFrame(frame);
}

boot();
