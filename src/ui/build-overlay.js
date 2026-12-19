/**
 * Zeichnen der Bauphase über dem Dorf: obere Leiste, Knöpfe, Panels,
 * Info-Leiste, Häkchen/Kreuz beim Platzieren, Dialog, Hinweise und die
 * Tafel «Bauphase vorbei». Liest nur den Zustand der Szene.
 */
import { CONFIG } from '../config.js';
import { BORDER } from '../core/grid.js';
import { highestLevelOf, storageCap } from '../core/village-base.js';
import { artHeight } from '../render/buildings/index.js';
import { fieldToIso } from '../render/iso.js';
import { drawTopBar } from './build-hud.js';
import { pixelText } from './pixel-font.js';
import { drawIcon } from './pixel-icons.js';
import { UI, minTouch, pixelPanel } from './pixel-ui.js';
import { handX } from './settings.js';

const PHASE_LABEL = Object.freeze({ buildA: 'Bauphase A', buildB: 'Bauphase B' });

/**
 * Bildschirmpunkt über dem gehaltenen Gebäude.
 * @param {import('./build-scene.js').BuildScene} s
 */
export function heldScreen(s) {
  const h = /** @type {NonNullable<import('./build-placer.js').BuildPlacer['held']>} */ (s.placer.held);
  const size = CONFIG.buildings[h.type].size;
  const cam = s.renderer.camera;
  const w = fieldToIso(h.x + BORDER + size / 2, h.y + BORDER + size / 2, artHeight(h.type, 1));
  const v = cam.viewport;
  return { x: v.x + v.w / 2 + (w.x - cam.x) * cam.zoom, y: v.y + v.h / 2 + (w.y - cam.y) * cam.zoom };
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{width: number, height: number, scale: number}} view
 * @param {number} now
 * @param {import('./build-scene.js').BuildScene} s
 */
export function drawBuildHud(s, ctx, view, now) {
  const vil = s.village;
  const m = s.host.match;
  const cap = storageCap(vil);
  const opp = m.sides.find((side) => side.sideId !== s.host.side.sideId);
  drawTopBar(ctx, view, {
    gold: vil.gold, goldCap: cap.gold, energy: vil.energy, energyCap: cap.energy,
    phaseLabel: PHASE_LABEL[/** @type {'buildA'} */ (s.startPhase)] ?? 'Bauphase', secondsLeft: s.secondsLeft(),
    lives: [s.host.side.lives, opp?.lives ?? 0], ante: m.ante, timeMs: now,
  });
  const check = s.host.readyCheck();
  const p = s.placer;
  s.buttons.render(ctx, view, {
    ready: s.myReady ? 'waiting' : check.ok ? 'open' : 'blocked', hint: check.ok ? '' : check.reason,
    undo: p.undoStack.length > 0 && !p.active, research: highestLevelOf(vil, 'labor') > 0, open: s.panel ?? '',
  });
  const t = minTouch(view);
  // Inventar
  const inv = vil.buildings.filter((b) => b.x === null).length;
  s.inventoryButton.visible = inv > 0 && !p.active && !s.myReady;
  s.inventoryButton.label = `Inventar: ${inv} platzieren`;
  s.inventoryButton.place(view.width / 2, 52, 190, t * 0.8);
  s.inventoryButton.render(ctx);
  // Panels, Info-Leiste
  if (s.panel === 'shop') s.shop.render(ctx, view);
  else if (s.panel === 'army') s.army.render(ctx, view);
  else if (s.panel === 'research') s.research.render(ctx, view);
  else s.info.render(ctx, view, s.buttons.top - 4, s.buttons.leftEdge, s.buttons.rightEdge);
  if (s.panel) s.info.render(ctx, view, -1000, 0, 0);
  // Häkchen / Kreuz beim neuen Gebäude
  const showOk = Boolean(p.held && p.held.kind === 'new' && p.held.released);
  s.okButton.visible = showOk;
  s.noButton.visible = showOk;
  if (showOk) {
    const hs = heldScreen(s);
    const y = Math.max(60, hs.y - t);
    s.okButton.place(hs.x - t * 0.65, y, t, t);
    s.noButton.place(hs.x + t * 0.65, y, t, t);
    s.okButton.render(ctx);
    s.noButton.render(ctx);
    drawIcon(ctx, 'check', s.okButton.x + t / 2, s.okButton.y + t / 2, t / 14);
    drawIcon(ctx, 'cross', s.noButton.x + t / 2, s.noButton.y + t / 2, t / 14);
    if (!p.heldOk()) pixelText(ctx, 'Platz besetzt', hs.x, y - t / 2 - 8, { size: 6, align: 'center', color: UI.red });
  }
  s.doneButton.visible = p.wallTool && !p.held;
  s.doneButton.place(view.width / 2, s.buttons.top - t / 2 - 6, 160, t);
  s.doneButton.render(ctx);
  s.menuButton.visible = Boolean(s.onMenu) && !p.active;
  s.menuButton.place(handX(view.width - 34, view.width), view.height * 0.42, 60, t * 0.8);
  s.menuButton.render(ctx);
  s.dialog.render(ctx, view);
  s.toasts.render(ctx, view.width / 2, 40);
  if (!s.running && !s.managed) drawPhaseEnd(s, ctx, view);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{width: number, height: number, scale: number}} view
 * @param {import('./build-scene.js').BuildScene} s
 */
export function drawPhaseEnd(s, ctx, view) {
  const t = minTouch(view);
  ctx.fillStyle = 'rgba(10, 6, 4, 0.45)';
  ctx.fillRect(0, 0, view.width, view.height);
  const w = 300;
  const h = 90 + t;
  const x = view.width / 2 - w / 2;
  const y = 64;
  pixelPanel(ctx, x, y, w, h);
  pixelText(ctx, 'Bauphase vorbei', view.width / 2, y + 20, { size: 10, align: 'center', color: UI.gold });
  const next = s.host.match.phase === 'raidFestung' ? 'Weiter: Raid auf die Kobold-Festung' : `Weiter: ${s.host.match.phase}`;
  pixelText(ctx, next, view.width / 2, y + 44, { size: 6, align: 'center' });
  s.againButton.place(view.width / 2 - 70, y + h - t / 2 - 10, 130, t);
  s.backButton.place(view.width / 2 + 70, y + h - t / 2 - 10, 130, t);
  s.againButton.render(ctx);
  s.backButton.render(ctx);
}

/**
 * Ausgewählte Felder hell umranden.
 * @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {number} size
 */
export function selectTiles(c, x, y, size) {
  const a = fieldToIso(x + BORDER, y + BORDER);
  const b = fieldToIso(x + BORDER + size, y + BORDER);
  const d = fieldToIso(x + BORDER + size, y + BORDER + size);
  const e = fieldToIso(x + BORDER, y + BORDER + size);
  c.save();
  c.strokeStyle = '#fff4b0';
  c.lineWidth = 1.5;
  c.fillStyle = 'rgba(255, 240, 160, 0.18)';
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.lineTo(d.x, d.y);
  c.lineTo(e.x, e.y);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

/**
 * «Menü» im Match: nachfragen, dann verlassen (Stand ist nach jeder Phase
 * gespeichert).
 * @param {import('./build-scene.js').BuildScene} s
 */
export function askMenu(s) {
  const leave = s.onMenu;
  if (!leave) return;
  s.dialog.show({
    title: 'Zum Menü?',
    lines: ['Das Match wird gespeichert.', 'Du kannst es später fortsetzen.'],
    buttons: [
      { label: 'Zum Menü', onPress: () => { s.dialog.close(); leave(); }, fill: UI.redDark },
      { label: 'Weiterspielen', onPress: () => s.dialog.close() },
    ],
  });
}
