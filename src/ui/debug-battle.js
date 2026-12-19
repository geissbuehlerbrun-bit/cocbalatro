/**
 * Debug-Szene «Kampf-Test»: Schlachtfeld in der Iso-Ansicht (src/render/),
 * mit einem Finger verschieben, mit zwei Fingern (oder Mausrad) zoomen,
 * Doppeltipp zentriert.
 * Oben Timer, Prozent, Sterne; unten eine Leiste mit Truppentypen.
 * Tippen auf ein Feld setzt die gewählte Truppe ab (rote Zone halbtransparent).
 * «Replay» spielt denselben Kampf aus den Eingaben nach und vergleicht die
 * Prüfsumme. Liest nur Zustand und Events, verändert die Logik nicht.
 * Auswahl «Dorf / Layout / Ante»: Testdorf oder ein Kobold-Dorf (SPEC 7);
 * «Bot» setzt die Armee wie der Balance-Check in tools/check-layouts.mjs ab.
 */
import { Button } from './button.js';
import { THEME } from '../render/theme.js';
import { CONFIG } from '../config.js';
import { FIELD_SIZE } from '../core/grid.js';
import { createBattle, loadInputs, queueDeploy, step, surrender } from '../core/battle.js';
import { createStartVillage } from '../core/village.js';
import { createStartArmy } from '../core/army.js';
import { buildKoboldVillage, koboldLoot } from '../core/kobold.js';
import { queueSimpleAttack } from '../core/kobold-bot.js';
import { KOBOLD_LAYOUTS } from '../../data/kobold-layouts.js';
import { SceneRenderer } from '../render/scene-renderer.js';
import { screenToWorld } from '../render/iso.js';
import { SETTINGS, toggleSetting } from './settings.js';
import { TROOP_ART } from '../render/troops/index.js';
import { battleSetup } from './battle-launch.js';

const PLAYER_ID = 1;
/** Auswahl «Dorf»: Testdorf (PvP) oder Kobold-Art. */
const VILLAGE_CHOICES = Object.freeze(['test', 'lager', 'festung']);
const VILLAGE_LABELS = Object.freeze({ test: 'Test-Dorf', lager: 'Kobold-Lager', festung: 'Kobold-Festung' });
const MAX_DEBUG_ANTE = 8;
const TOP = 26;
const BAR = 46;
/** Breite der Knopf-Spalte rechts. */
const PANEL_W = 150;

/** Testdorf: Startdorf plus Verteidigung, Mauern und Fallen. */
function testVillage() {
  const v = createStartVillage();
  const extra = [
    { type: 'kanone', x: 6, y: 6 }, { type: 'kanone', x: 17, y: 6 }, { type: 'bogenturm', x: 6, y: 16 },
    { type: 'moerser', x: 17, y: 17 }, { type: 'luftabwehr', x: 11, y: 6 }, { type: 'goldlager', x: 2, y: 11 },
    { type: 'energiespeicher', x: 21, y: 11 }, { type: 'bombe', x: 10, y: 10 }, { type: 'federfalle', x: 15, y: 10 },
  ];
  let id = 100;
  const buildings = [...v.buildings, ...extra.map((b) => ({ id: id++, level: 1, ...b }))];
  for (let x = 9; x <= 16; x++) buildings.push({ id: id++, type: 'mauer', level: 2, x, y: 9 });
  return { buildings };
}

/** Testarmee (alle Typen, damit man alles ausprobieren kann). */
const TEST_ARMY = Object.freeze({ troops: Object.freeze({
  krieger: 20, bogenschuetze: 12, pluenderer: 6, sprengmeister: 4, schildtraeger: 2, katapult: 2,
  magier: 3, bombenballon: 2, heiler: 1, greif: 2, steingolem: 1,
}) });

export class DebugBattleScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.buttons = [
      new Button('Zurück', () => scenes.go('sandbox')),
      new Button('Neu', () => this.start()),
      new Button('Aufgeben', () => surrender(this.battle, PLAYER_ID)),
      new Button('Replay', () => this.startReplay()),
      new Button('', () => toggleSetting('shake')),
      new Button('', () => toggleSetting('numbers')),
      new Button('', () => { this.twoVsTwo = !this.twoVsTwo; }),
      new Button('', () => { this.attackerColor = this.attackerColor === 'blau' ? 'rot' : 'blau'; }),
    ];
    /** 2vs2-Test: Absetzen wechselt zwischen Spieler 1 (heller Ring) und 2 (dunkler Ring). */
    this.twoVsTwo = false;
    this.deployCount = 0;
    /** @type {'blau'|'rot'} */
    this.attackerColor = 'blau';
    // Standard: Startarmee gegen Kobold-Lager Ante 1 (Prompt 15)
    this.villageChoice = 1;
    this.layoutIndex = 0;
    this.ante = 1;
    this.fullArmy = false;
    this.choiceButtons = [
      new Button('', () => { this.villageChoice = (this.villageChoice + 1) % VILLAGE_CHOICES.length; this.start(); }),
      new Button('', () => { this.layoutIndex = (this.layoutIndex + 1) % KOBOLD_LAYOUTS.lager.length; this.start(); }),
      new Button('', () => { this.ante = (this.ante % MAX_DEBUG_ANTE) + 1; this.start(); }),
      new Button('', () => { this.fullArmy = !this.fullArmy; this.start(); }),
      new Button('Bot-Angriff', () => this.botAttack()),
      new Button('Echter Kampf ▶', () => this.launchReal()),
    ];
    this.types = Object.keys(TEST_ARMY.troops);
    this.selected = 0;
    this.renderer = new SceneRenderer(7);
    this.renderer.fx.options = SETTINGS;
    this.cameraReady = false;
    this.renderer.camera.onTap = (px, py) => this.deployAt(px, py);
    // Langes Drücken: Info-Blase (Name, Stufe, HP) zum Gebäude
    this.renderer.camera.onLongPress = (px, py) => { this.renderer.showInfoAt(px, py); };
    this.start();
  }

  /** Neuer Live-Kampf mit der aktuellen Auswahl. */
  start() {
    const art = VILLAGE_CHOICES[this.villageChoice];
    const army = this.fullArmy ? TEST_ARMY : createStartArmy();
    if (art === 'test') {
      this.params = {
        defenderVillage: testVillage(), attackerArmy: army, attackerResearch: {},
        seed: 2024, mode: /** @type {'pvp' | 'kobold'} */ ('pvp'),
      };
      this.message = 'Truppe wählen, dann aufs Feld tippen';
    } else {
      const layout = KOBOLD_LAYOUTS[art][this.layoutIndex];
      const loot = koboldLoot(art, this.ante);
      this.params = {
        defenderVillage: buildKoboldVillage(art, layout.id, this.ante), attackerArmy: army, attackerResearch: {},
        seed: 2024, mode: /** @type {'pvp' | 'kobold'} */ ('kobold'), koboldLoot: loot,
        durationSeconds: art === 'lager' ? CONFIG.timers.koboldCamp : CONFIG.timers.koboldFortress,
      };
      this.message = `«${layout.name}», Ante ${this.ante}, volle Beute ${loot.gold} Gold / ${loot.energy} Energie`;
    }
    this.types = Object.keys(army.troops);
    this.selected = Math.min(this.selected ?? 0, this.types.length - 1);
    this.battle = createBattle(this.params);
    /** @type {ReturnType<typeof createBattle> | null} */
    this.live = null;
    /** @type {Map<number, {x: number, y: number}>} Positionen vor dem letzten Tick */
    this.prev = new Map();
  }

  /** Öffnet die echte Kampf-Szene mit der aktuellen Auswahl (frischer Kampf). */
  launchReal() {
    const art = VILLAGE_CHOICES[this.villageChoice];
    const title = art === 'test' ? '' : KOBOLD_LAYOUTS[art][this.layoutIndex].name;
    this.scenes.go('battle', battleSetup(this.params, {
      title, ante: this.ante, onDone: () => this.scenes.go('debug-battle'),
    }));
  }

  /** Setzt die ganze Armee wie der einfache Bot ab (2 Gruppen, Seite nahe Rathaus). */
  botAttack() {
    if (this.live || this.battle.ended) return;
    const side = queueSimpleAttack(this.battle, PLAYER_ID);
    this.message = side ? `Bot greift von Seite ${side} an …` : 'Kein Rathaus – Bot weiss nicht wohin.';
  }

  /** Spielt den beendeten Kampf aus seinen Eingaben nach. */
  startReplay() {
    if (!this.battle.ended && !this.live) {
      this.message = 'Erst Kampf beenden (oder Aufgeben)';
      return;
    }
    const original = this.live ?? this.battle;
    this.live = original;
    this.battle = createBattle(this.params);
    loadInputs(this.battle, original.inputs);
    this.prev = new Map();
    this.message = `Replay läuft (${original.inputs.length} Eingaben) …`;
  }

  enter() {
    for (const b of [...this.buttons, ...this.choiceButtons]) b.pressedBy = null;
  }

  tick() {
    if (this.battle.ended) return;
    this.prev = new Map(this.battle.troops.map((t) => [t.id, { x: t.x, y: t.y }]));
    step(this.battle);
    if (this.battle.ended && this.live) {
      const same = this.battle.result.checksum === this.live.result.checksum;
      this.message = same ? 'Checksumme gleich ✓' : 'Checksumme VERSCHIEDEN ✗';
    } else if (this.battle.ended) {
      this.message = `Kampf vorbei (${this.battle.result.endReason}) – «Replay» drücken`;
    }
  }

  /** Bildbereich der Iso-Ansicht (zwischen Kopfzeile, Truppenleiste und Knöpfen). */
  updateViewport() {
    const { width, height } = this.scenes.view;
    this.renderer.camera.setViewport(0, TOP, width - PANEL_W - 12, height - TOP - BAR);
    if (!this.cameraReady) {
      this.renderer.camera.reset();
      this.cameraReady = true;
    }
  }

  /**
   * Tipp in die Ansicht: Feld über screenToWorld bestimmen, Truppe absetzen.
   * @param {number} px @param {number} py Spielkoordinaten
   */
  deployAt(px, py) {
    if (this.live) return;
    const f = screenToWorld(px, py, this.renderer.camera);
    const cx = Math.floor(f.x);
    const cy = Math.floor(f.y);
    if (cx < 0 || cy < 0 || cx >= FIELD_SIZE || cy >= FIELD_SIZE) return;
    const playerId = this.twoVsTwo ? PLAYER_ID + (this.deployCount % 2) : PLAYER_ID;
    const r = queueDeploy(this.battle, {
      playerId, type: this.types[this.selected], cellX: cx, cellY: cy, tick: this.battle.tick,
    });
    if (r.ok) this.deployCount += 1;
    this.message = r.ok ? `${CONFIG.troops[this.types[this.selected]].name} kommt auf Feld ${cx}/${cy} …` : r.reason;
  }

  /** @param {{x: number, y: number, deltaY: number}} e */
  onWheel(e) {
    if (this.renderer.camera.contains(e.x, e.y)) this.renderer.camera.onWheel(e);
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of [...this.buttons, ...this.choiceButtons]) if (b.handle(e)) return;
    if (this.renderer.camera.handle(e)) return;
    if (e.type !== 'up') return;
    const { height } = this.scenes.view;
    if (e.y > height - BAR) {
      const index = Math.floor((e.x - 8) / this.slotWidth());
      if (index >= 0 && index < this.types.length) this.selected = index;
    }
  }

  /** @returns {number} Breite eines Truppen-Knopfs in der Leiste */
  slotWidth() {
    return Math.floor((this.scenes.view.width - PANEL_W - 28) / this.types.length);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    this.updateViewport();
    this.renderer.frame();
    this.renderer.renderBattle(ctx, this.battle, this.prev, alpha, {
      attacker: this.attackerColor, players: this.twoVsTwo ? [PLAYER_ID, PLAYER_ID + 1] : undefined,
    });
    this.drawTopBar(ctx);
    this.drawTroopBar(ctx);
    this.drawPanel(ctx);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawTopBar(ctx) {
    const b = this.battle;
    const left = Math.max(0, Math.ceil((b.durationTicks - b.tick) / CONFIG.battle.ticksPerSecond));
    const stars = b.result ? b.result.stars : (b.percent >= 50 ? 1 : 0)
      + (b.buildings.some((x) => CONFIG.buildings[x.type].townHall && !x.alive) ? 1 : 0) + (b.percent >= 100 ? 1 : 0);
    ctx.fillStyle = THEME.text;
    ctx.font = `bold 15px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const mm = Math.floor(left / 60);
    const ss = String(left % 60).padStart(2, '0');
    ctx.fillText(`⏱ ${mm}:${ss}    ${b.percent} %    ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`
      + `${this.live ? '    REPLAY' : ''}`, 10, TOP / 2);
    ctx.font = `11px ${THEME.font}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = THEME.textDim;
    const cam = this.renderer.camera;
    ctx.fillText(`${Math.round(this.renderer.fps)} FPS · Zoom ${cam.zoom.toFixed(2)}`, cam.viewport.x + cam.viewport.w - 4, TOP / 2);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawTroopBar(ctx) {
    const { height } = this.scenes.view;
    const w = this.slotWidth();
    const y = height - BAR + 4;
    this.types.forEach((type, i) => {
      const x = 8 + i * w;
      ctx.fillStyle = i === this.selected ? THEME.accent : THEME.backgroundLight;
      ctx.fillRect(x + 1, y, w - 2, BAR - 8);
      const art = TROOP_ART[type];
      const scale = Math.min(1, 22 / (art.box.ay * (art.scale ?? 1) * 0.8));
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1, y, w - 2, BAR - 8);
      ctx.clip();
      this.renderer.troops.icon(ctx, type, this.battle.research[type] ?? 1, this.attackerColor, x + w / 2, y + 25, scale);
      ctx.restore();
      ctx.fillStyle = i === this.selected ? '#1a1410' : THEME.text;
      ctx.font = `10px ${THEME.font}`;
      ctx.textAlign = 'center';
      ctx.fillText(`×${this.battle.reserve[type] ?? 0}`, x + w / 2, y + 33);
    });
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawPanel(ctx) {
    const { width } = this.scenes.view;
    const left = width - PANEL_W - 4;
    const w = Math.min(140, width - left - 10);
    const cx = left + w / 2;
    const half = (w - 4) / 2;
    const toggles = [`Wackeln: ${SETTINGS.shake ? 'an' : 'aus'}`, `Zahlen: ${SETTINGS.numbers ? 'an' : 'aus'}`,
      `2vs2: ${this.twoVsTwo ? 'an' : 'aus'}`, `Seite: ${this.attackerColor}`];
    this.buttons.forEach((b, i) => {
      if (i >= 4) b.label = toggles[i - 4];
      b.place(left + half / 2 + (i % 2) * (half + 4), TOP + 14 + Math.floor(i / 2) * 30, half, 26);
      b.render(ctx);
    });
    const art = VILLAGE_CHOICES[this.villageChoice];
    const labels = [
      `Dorf: ${VILLAGE_LABELS[art]}`,
      art === 'test' ? 'Layout: –' : `Layout ${this.layoutIndex + 1}: ${KOBOLD_LAYOUTS[art][this.layoutIndex].name}`,
      `Ante ${this.ante}`,
      `Armee: ${this.fullArmy ? 'alle Typen' : 'Start'}`,
      'Bot-Angriff',
      'Echter Kampf ▶',
    ];
    this.choiceButtons.forEach((b, i) => {
      b.label = labels[i];
      b.place(cx, TOP + 136 + i * 27, w, 24);
      b.render(ctx);
    });
    ctx.fillStyle = THEME.text;
    ctx.font = `12px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const words = this.message.split(' ');
    let line = '';
    let y = TOP + 126 + this.choiceButtons.length * 27;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > width - left - 10 && line) {
        ctx.fillText(line, left, y);
        y += 15;
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    ctx.fillText(line, left, y);
  }
}
