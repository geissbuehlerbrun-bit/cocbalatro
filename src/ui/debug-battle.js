/**
 * Debug-Szene «Kampf-Test»: Schlachtfeld von oben als Kästchen.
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
import { FP } from '../core/fixed.js';
import { FIELD_SIZE, cellIndex } from '../core/grid.js';
import { createBattle, loadInputs, queueDeploy, step, surrender } from '../core/battle.js';
import { createStartVillage } from '../core/village.js';
import { createStartArmy } from '../core/army.js';
import { buildKoboldVillage, koboldLoot } from '../core/kobold.js';
import { queueSimpleAttack } from '../core/kobold-bot.js';
import { KOBOLD_LAYOUTS } from '../../data/kobold-layouts.js';

const PLAYER_ID = 1;
/** Auswahl «Dorf»: Testdorf (PvP) oder Kobold-Art. */
const VILLAGE_CHOICES = Object.freeze(['test', 'lager', 'festung']);
const VILLAGE_LABELS = Object.freeze({ test: 'Test-Dorf', lager: 'Kobold-Lager', festung: 'Kobold-Festung' });
const MAX_DEBUG_ANTE = 8;
const TOP = 26;
const BAR = 46;
const COLORS = Object.freeze({
  ground: '#3d4a2c', border: '#2b2a22', noDeploy: 'rgba(210, 50, 40, 0.28)',
  building: '#8f8a80', defense: '#c0443a', wall: '#7a5532', trap: '#d9c45a',
  hpBack: '#222', hpFront: '#6fd35f', shot: 'rgba(255, 230, 120, 0.8)',
});
const TROOP_COLORS = Object.freeze({
  krieger: '#f2d16b', bogenschuetze: '#f29bd0', pluenderer: '#f5a25d', sprengmeister: '#ff6a3d',
  schildtraeger: '#9ad0ff', katapult: '#c9a27e', magier: '#b38cff', bombenballon: '#ff9f9f',
  heiler: '#ffffff', greif: '#7fe3d0', steingolem: '#9b9b9b', miniGolem: '#bdbdbd',
});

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
    ];
    this.villageChoice = 0;
    this.layoutIndex = 0;
    this.ante = 1;
    this.fullArmy = true;
    this.choiceButtons = [
      new Button('', () => { this.villageChoice = (this.villageChoice + 1) % VILLAGE_CHOICES.length; this.start(); }),
      new Button('', () => { this.layoutIndex = (this.layoutIndex + 1) % KOBOLD_LAYOUTS.lager.length; this.start(); }),
      new Button('', () => { this.ante = (this.ante % MAX_DEBUG_ANTE) + 1; this.start(); }),
      new Button('', () => { this.fullArmy = !this.fullArmy; this.start(); }),
      new Button('Bot-Angriff', () => this.botAttack()),
    ];
    this.types = Object.keys(TEST_ARMY.troops);
    this.selected = 0;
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

  /** @returns {{ox: number, oy: number, cell: number}} */
  layout() {
    const { height } = this.scenes.view;
    const cell = Math.floor((height - TOP - BAR - 4) / FIELD_SIZE);
    return { ox: 8, oy: TOP + 2, cell };
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of [...this.buttons, ...this.choiceButtons]) if (b.handle(e)) return;
    if (e.type !== 'up') return;
    const { height } = this.scenes.view;
    if (e.y > height - BAR) {
      const index = Math.floor((e.x - 8) / this.slotWidth());
      if (index >= 0 && index < this.types.length) this.selected = index;
      return;
    }
    const { ox, oy, cell } = this.layout();
    const cx = Math.floor((e.x - ox) / cell);
    const cy = Math.floor((e.y - oy) / cell);
    if (cx < 0 || cy < 0 || cx >= FIELD_SIZE || cy >= FIELD_SIZE || this.live) return;
    const r = queueDeploy(this.battle, {
      playerId: PLAYER_ID, type: this.types[this.selected], cellX: cx, cellY: cy, tick: this.battle.tick,
    });
    this.message = r.ok ? `${CONFIG.troops[this.types[this.selected]].name} kommt …` : r.reason;
  }

  /** @returns {number} Breite eines Truppen-Knopfs in der Leiste */
  slotWidth() {
    return Math.floor((this.scenes.view.width - 16) / this.types.length);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha) {
    const { width, height } = this.scenes.view;
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    this.drawField(ctx);
    this.drawTroops(ctx, alpha);
    this.drawTopBar(ctx);
    this.drawTroopBar(ctx);
    this.drawPanel(ctx);
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawField(ctx) {
    const { ox, oy, cell } = this.layout();
    const battle = this.battle;
    const mask = battle.grid.deployMask();
    for (let cy = 0; cy < FIELD_SIZE; cy++) {
      for (let cx = 0; cx < FIELD_SIZE; cx++) {
        const border = cx < 2 || cy < 2 || cx >= FIELD_SIZE - 2 || cy >= FIELD_SIZE - 2;
        ctx.fillStyle = border ? COLORS.border : COLORS.ground;
        ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
        if (!mask[cellIndex(cx, cy)]) {
          ctx.fillStyle = COLORS.noDeploy;
          ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
        }
      }
    }
    for (const b of battle.buildings) {
      if (!b.alive) continue;
      if (b.isTrap && !b.triggered) continue; // für den Angreifer unsichtbar
      if (b.hidden && !b.revealed) continue;
      const x = ox + b.x * cell;
      const y = oy + b.y * cell;
      const s = b.size * cell;
      ctx.fillStyle = b.isWall ? COLORS.wall : b.isTrap ? COLORS.trap
        : b.category === 'defense' ? COLORS.defense : COLORS.building;
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      if (b.hp100 < b.maxHp100 && !b.isTrap) this.hpBar(ctx, x + 1, y - 3, s - 2, b.hp100 / b.maxHp100);
    }
    const scale = cell / FP;
    ctx.strokeStyle = COLORS.shot;
    ctx.lineWidth = 1;
    for (const e of battle.events) {
      if (e.t !== 'shoot' || e.tick < battle.tick - 2) continue;
      const from = battle.buildingById.get(e.from);
      if (!from) continue;
      ctx.beginPath();
      ctx.moveTo(ox + (from.x + from.size / 2) * cell, oy + (from.y + from.size / 2) * cell);
      ctx.lineTo(ox + e.x * scale, oy + e.y * scale);
      ctx.stroke();
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  drawTroops(ctx, alpha) {
    const { ox, oy, cell } = this.layout();
    const scale = cell / FP;
    for (const t of this.battle.troops) {
      const p = this.prev.get(t.id) ?? t;
      const x = ox + (p.x + (t.x - p.x) * alpha) * scale;
      const y = oy + (p.y + (t.y - p.y) * alpha) * scale;
      const r = Math.max(2, cell * (t.type === 'steingolem' ? 0.5 : 0.3));
      ctx.fillStyle = TROOP_COLORS[t.type] ?? '#fff';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (t.air) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (t.hp100 < t.maxHp100) this.hpBar(ctx, x - r, y - r - 3, r * 2, t.hp100 / t.maxHp100);
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} f Anteil 0..1
   */
  hpBar(ctx, x, y, w, f) {
    ctx.fillStyle = COLORS.hpBack;
    ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = COLORS.hpFront;
    ctx.fillRect(x, y, w * f, 2);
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
      ctx.fillStyle = TROOP_COLORS[type];
      ctx.beginPath();
      ctx.arc(x + w / 2, y + 10, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i === this.selected ? '#1a1410' : THEME.text;
      ctx.font = `10px ${THEME.font}`;
      ctx.textAlign = 'center';
      ctx.fillText(CONFIG.troops[type].name.slice(0, 7), x + w / 2, y + 23);
      ctx.fillText(`×${this.battle.reserve[type] ?? 0}`, x + w / 2, y + 33);
    });
  }

  /** @param {CanvasRenderingContext2D} ctx */
  drawPanel(ctx) {
    const { width } = this.scenes.view;
    const { ox, cell } = this.layout();
    const left = ox + FIELD_SIZE * cell + 12;
    const w = Math.min(140, width - left - 10);
    const cx = left + w / 2;
    const half = (w - 4) / 2;
    this.buttons.forEach((b, i) => {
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
    ];
    this.choiceButtons.forEach((b, i) => {
      b.label = labels[i];
      b.place(cx, TOP + 78 + i * 30, w, 26);
      b.render(ctx);
    });
    ctx.fillStyle = THEME.text;
    ctx.font = `12px ${THEME.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const words = this.message.split(' ');
    let line = '';
    let y = TOP + 70 + this.choiceButtons.length * 30;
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
