/**
 * Einstiegspunkt von Kobold-Raid.
 * Richtet Canvas, Eingabe, Szenen und die Spielschleife ein.
 *
 * Spielschleife: Logik-Ticks mit fester Rate (CONFIG.battle.ticksPerSecond)
 * nach dem Akkumulator-Muster; gezeichnet wird bei jeder Bildwiederholung
 * mit einem Interpolationsfaktor alpha (0..1) zwischen zwei Ticks.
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
import { ReplaysScene } from './ui/menus/replays-scene.js';
import { ReplayPlayerScene } from './ui/menus/replay-player-scene.js';
import { LobbyScene } from './ui/lobby-scene.js';
import { TutorialOverlay } from './ui/tutorial.js';
import { defaultStore } from './ui/match-save.js';
import { wireAudio } from './ui/scene-audio.js';
import { SoundTestScene } from './ui/sound-test-scene.js';
import { qualityLevel } from './ui/settings.js';
import { PERF } from './ui/perf-meter.js';
import { StressScene } from './ui/stress-scene.js';

const TICK_MS = 1000 / CONFIG.battle.ticksPerSecond;

/**
 * Startet das Spiel.
 */
function boot() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game'));
  const canvasView = new CanvasView(canvas);
  canvasView.ratioCap = () => qualityLevel().pixelRatio ?? CONFIG.view.maxPixelRatio;
  canvasView.resize();
  const scenes = new SceneManager();

  scenes.view = canvasView.view;
  canvasView.resizeListeners.push((view) => { scenes.view = view; });

  wireAudio({ pointerTarget: canvas }); // Ton erst nach der ersten Berührung (Handy-Regel)
  attachPointerInput(canvas, (cx, cy) => canvasView.toGame(cx, cy), (e) => scenes.pointer(e));
  // Mausrad-Zoom für Desktop-Tests (Iso-Ansicht)
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = canvasView.toGame(e.clientX, e.clientY);
    const lines = e.deltaMode === 1 ? 16 : 1; // Zeilen → Pixel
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
  scenes.add('replays', new ReplaysScene(scenes));
  scenes.add('replay-player', new ReplayPlayerScene(scenes));
  scenes.add('lobby', new LobbyScene(scenes));
  scenes.add('sound-test', new SoundTestScene(scenes));
  scenes.add('stress', new StressScene(scenes));
  scenes.overlay = new TutorialOverlay(scenes, defaultStore());
  scenes.go('title');
  // Für automatische Browser-Tests (tools/, Playwright): Szenen von aussen lesbar
  /** @type {any} */ (window).koboldRaid = { scenes, perf: PERF };

  startLoop(canvasView, scenes);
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

  /** @param {number} now */
  function frame(now) {
    const delta = Math.min(now - lastTime, CONFIG.view.maxFrameMs);
    lastTime = now;
    accumulator += delta;

    const t0 = performance.now();
    while (accumulator >= TICK_MS) {
      scenes.tick();
      accumulator -= TICK_MS;
    }
    logicMs += performance.now() - t0;

    // Grafikqualität «Sparsam»: höchstens fps Bilder pro Sekunde zeichnen (Logik läuft weiter)
    const fps = qualityLevel().fps;
    if (fps <= 0 || now - lastDraw >= 1000 / fps - 2) {
      lastDraw = now;
      const alpha = accumulator / TICK_MS;
      const t1 = performance.now();
      canvasView.checkRatio(); // Grafik «Sparsam»: Pixelverhältnis 1
      canvasView.beginFrame();
      scenes.render(canvasView.ctx, alpha);
      if (PERF.syncDraw) canvasView.ctx.getImageData(0, 0, 1, 1);
      PERF.record(now, logicMs, performance.now() - t1);
      PERF.render(canvasView.ctx, scenes.view);
      logicMs = 0;
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot();
