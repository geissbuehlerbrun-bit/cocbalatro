/**
 * Galerie-Teil «Effekte» (Prompt 14): eine kleine Bühne mit Verteidigungen,
 * Zielgebäude und Truppen. Der Knopf «Effekte» spielt alle Geschosse und
 * Effekte nacheinander ab. Die Bühne ist ein Schein-Kampf: Sie schreibt nur
 * Einträge in events (im selben Format wie src/core), und der Effekt-
 * Regisseur macht daraus die Grafik – genau wie im echten Kampf.
 */
import { CONFIG } from '../config.js';
import { FP, angleBucket } from '../core/fixed.js';
import { depthKey, fieldToIso, isoToField, sortByDepth } from '../render/iso.js';
import { pickAnim } from '../render/troops/troop-artist.js';

const STEP_TICKS = 16;

/**
 * @typedef {object} StageTroop
 * @property {number} id @property {string} type @property {number} level @property {number} team
 * @property {number} x @property {number} y Feld @property {boolean} air @property {number} dir
 */

export class FxStage {
  /** @param {number} wx @param {number} wy Welt-Punkt oben links der Bühne */
  constructor(wx, wy) {
    const f = isoToField(wx, wy);
    this.ox = Math.round(f.x);
    this.oy = Math.round(f.y);
    this.reset();
    this.playing = false;
    this.step = -1;
    this.label = '';
    this.t0 = 0;
    /** @type {boolean | undefined} Einstellung «Zahlen» vor der Vorführung */
    this.numbersBefore = undefined;
  }

  /** Bühne in den Anfangszustand. */
  reset() {
    const o = { x: this.ox, y: this.oy };
    /** @type {Array<{id: number, type: string, level: number, x: number, y: number, size: number, ruin?: boolean}>} */
    this.buildings = [];
    const add = (/** @type {string} */ type, /** @type {number} */ dx, /** @type {number} */ dy, L = 3) => {
      const b = { id: this.buildings.length + 1, type, level: L, x: o.x + dx, y: o.y + dy, size: CONFIG.buildings[type].size };
      this.buildings.push(b);
      return b;
    };
    // Verteidigungen im Kreis um das Zielgebäude (Mitte der Bühne = o + (8, 8))
    this.def = {
      kanone: add('kanone', 1, 6), bogenturm: add('bogenturm', 2, 1), moerser: add('moerser', 7, -1),
      luftabwehr: add('luftabwehr', 11, 2), flammenwerfer: add('flammenwerfer', 13, 6), blitzturm: add('blitzturm', 13, 10),
      ballista: add('ballista', 11, 13),
    };
    this.target = add('goldlager', 7, 7, 4);
    this.bombe = add('bombe', 4, 10, 2);
    this.feder = add('federfalle', 9, 13, 2);
    /** @type {StageTroop[]} */
    this.troops = [];
    const troop = (/** @type {string} */ type, /** @type {number} */ dx, /** @type {number} */ dy, dir = 2) => {
      const t = { id: 10001 + this.troops.length, type, level: 3, team: 1, x: o.x + dx, y: o.y + dy,
        air: CONFIG.troops[type].air, dir };
      this.troops.push(t);
      return t;
    };
    this.k = troop('krieger', 10.6, 9, 4);
    this.h = troop('heiler', 11.5, 8.2, 4);
    this.ballon = troop('bombenballon', 9, 4.5, 2);
    this.archer = troop('bogenschuetze', 5, 12.5, 7);
    this.mage = troop('magier', 7.5, 12, 6);
    this.cat = troop('katapult', 3.5, 14.5, 7);
    this.spreng = troop('sprengmeister', 6.4, 8.4, 0);
    /** @type {StageTroop | undefined} durchs Portal gerufen, dann von der Federfalle geschleudert */
    this.portalTroop = undefined;
    this.battle = { tick: 0, events: /** @type {any[]} */ ([]), pending: /** @type {any[]} */ ([]),
      buildingById: new Map(this.buildings.map((b) => [b.id, b])), troops: [] };
  }

  /** Mitte der Bühne (Welt) für die Kamera. */
  center() {
    return fieldToIso(this.ox + 9, this.oy + 6.5, 10);
  }

  /**
   * Grasfläche unter der Bühne.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawFloor(ctx) {
    const c = [[-2, -3], [17, -3], [17, 17], [-2, 17]].map(([x, y]) => fieldToIso(this.ox + x, this.oy + y));
    ctx.fillStyle = '#4f7a2c';
    ctx.beginPath();
    c.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }

  /** Abspielen starten. @param {number} t ms */
  play(t) {
    this.reset();
    this.playing = true;
    this.t0 = t;
    this.step = -1;
  }

  /**
   * Ein Ereignis im Format von src/core anhängen.
   * @param {number} tick @param {object} e
   */
  emit(tick, e) {
    this.battle.events.push({ tick, ...e });
  }

  /**
   * Bühnenzeit fortschreiben, fällige Schritte auslösen.
   * @param {number} t ms @param {any} options Effekt-Einstellungen (Zahlen werden kurz angezeigt)
   */
  update(t, options) {
    if (!this.playing) return;
    const tick = Math.floor((t - this.t0) / 100);
    while (this.battle.tick < tick) {
      this.battle.tick += 1;
      this.runTick(this.battle.tick, options);
    }
  }

  /** @param {number} tick @param {any} options */
  runTick(tick, options) {
    const steps = this.steps();
    const i = Math.floor(tick / STEP_TICKS);
    const local = tick % STEP_TICKS;
    if (i >= steps.length) {
      if (local === 0 && i === steps.length) {
        this.label = 'Fertig – nochmals «Effekte» drücken';
        if (this.numbersBefore !== undefined) options.numbers = this.numbersBefore;
        this.numbersBefore = undefined;
      }
      if (i > steps.length + 1) this.playing = false;
      return;
    }
    if (local === 0) {
      this.step = i;
      this.label = `${i + 1}/${steps.length}: ${steps[i][0]}`;
      this.numbersBefore ??= options.numbers;
      options.numbers = steps[i][0] === 'Schadenszahlen' ? true : this.numbersBefore;
    }
    steps[i][1](local, tick);
  }

  /**
   * Die Schritte: [Name, (lokaler Tick, Tick) => Ereignisse].
   * @returns {Array<[string, (l: number, tick: number) => void]>}
   */
  steps() {
    const fp = (/** @type {number} */ v) => Math.round(v * FP);
    const at = (/** @type {StageTroop} */ t) => ({ x: fp(t.x), y: fp(t.y) });
    const center = (/** @type {{x: number, y: number, size: number}} */ b) => ({ x: fp(b.x + b.size / 2), y: fp(b.y + b.size / 2) });
    const shot = (/** @type {any} */ b, /** @type {StageTroop} */ t, /** @type {number} */ flight, r = 0) => (/** @type {number} */ l, /** @type {number} */ tick) => {
      if (l === 1) this.emit(tick, { t: 'shoot', from: b.id, to: t.id, projectile: b.type, flightTicks: flight, ...at(t) });
      if (l === 1 + flight) {
        this.emit(tick, { t: 'impact', from: b.id, ...at(t), r: fp(r) });
        this.emit(tick, { t: 'hit', from: b.id, to: t.id, kind: 'troop', dmg: 2400 });
      }
    };
    const troopHit = (/** @type {StageTroop} */ t, /** @type {any} */ b = this.target) => (/** @type {number} */ l, /** @type {number} */ tick) => {
      if (l === 2 || l === 9) this.emit(tick, { t: 'hit', from: t.id, to: b.id, kind: 'building', dmg: 3000 });
    };
    const d = this.def;
    return [
      ['Pfeil (Bogenturm)', shot(d.bogenturm, this.k, 3)],
      ['Kanonenkugel', shot(d.kanone, this.k, 3)],
      ['Mörserkugel mit Schatten', shot(d.moerser, this.k, 15, 1.5)],
      ['Ballista-Bolzen', shot(d.ballista, this.k, 4)],
      ['Rakete mit Rauchspur', shot(d.luftabwehr, this.ballon, 4)],
      ['Flammenkegel', (l, tick) => {
        const f = d.flammenwerfer;
        const dir = angleBucket(fp(this.k.x - f.x - 1), fp(this.k.y - f.y - 1));
        if (l % 3 === 1 && l < 12) this.emit(tick, { t: 'flame', from: f.id, dir, hits: [this.k.id] });
      }],
      ['Blitz', (l, tick) => {
        if (l % 4 === 1 && l < 12) this.emit(tick, { t: 'shoot', from: d.blitzturm.id, to: this.k.id, projectile: 'blitzturm', flightTicks: 0, ...at(this.k) });
      }],
      ['Pfeil (Bogenschütze)', troopHit(this.archer)],
      ['Katapult-Stein', (l, tick) => {
        const p = center(this.target);
        if (l === 1) this.emit(tick, { t: 'shoot', from: this.cat.id, to: this.target.id, ...p, impactTick: tick + 10 });
        if (l === 11) this.emit(tick, { t: 'impact', from: this.cat.id, ...p, r: FP });
      }],
      ['Feuerball (Magier)', troopHit(this.mage)],
      ['Nahkampf (Krieger)', troopHit(this.k)],
      ['Ballon-Bombe', troopHit(this.ballon, d.luftabwehr)],
      ['Bombe (Falle) mit Wackeln', (l, tick) => {
        if (l === 1) this.emit(tick, { t: 'trap', id: this.bombe.id, type: 'bombe', phase: 'fuse', explodeTick: tick + 5 });
        if (l === 6) this.emit(tick, { t: 'trap', id: this.bombe.id, type: 'bombe', phase: 'explode', ...center(this.bombe), r: fp(1.5), hits: [] });
      }],
      ['Sprengmeister', (l, tick) => {
        if (l !== 2) return;
        this.emit(tick, { t: 'explode', id: this.spreng.id, ...at(this.spreng), r: fp(1.5) });
        this.emit(tick, { t: 'death', id: this.spreng.id });
        this.troops = this.troops.filter((t) => t !== this.spreng);
      }],
      ['Heilen', (l, tick) => {
        if (l % 5 === 1) this.emit(tick, { t: 'heal', from: this.h.id, to: this.k.id, amount: 1500 });
      }],
      ['Schadenszahlen', (l, tick) => {
        if (l % 4 === 1) this.emit(tick, { t: 'hit', from: d.kanone.id, to: this.k.id, kind: 'troop', dmg: 1700 + l * 100 });
      }],
      ['Spawn-Portal', (l, tick) => {
        const input = { kind: 'deploy', playerId: 1, seq: 0, tick, execTick: tick + CONFIG.net.lockstepDelayTicks, type: 'krieger',
          cellX: this.feder.x, cellY: this.feder.y };
        if (l === 1) this.battle.pending.push(input);
        if (l === 1 + CONFIG.net.lockstepDelayTicks) {
          this.battle.pending = [];
          const t = { id: 10050, type: 'krieger', level: 5, team: 1, x: input.cellX + 0.5, y: input.cellY + 0.5, air: false, dir: 2 };
          this.portalTroop = t;
          this.troops.push(t);
          this.emit(tick, { t: 'spawn', id: t.id, type: t.type, x: fp(t.x), y: fp(t.y) });
        }
      }],
      ['Federfalle', (l, tick) => {
        const t = this.portalTroop;
        if (!t) return;
        if (l === 3) {
          this.emit(tick, { t: 'trap', id: this.feder.id, type: 'federfalle', phase: 'spring', removed: [t.id] });
          this.troops = this.troops.filter((x) => x !== t);
          this.portalTroop = undefined;
        }
      }],
      ['Gebäude-Zerstörung', (l, tick) => {
        if (l !== 2) return;
        this.emit(tick, { t: 'destroyed', id: this.target.id, by: this.k.id });
        this.target.ruin = true;
      }],
      ['Truppe stirbt (Grabstein)', (l, tick) => {
        if (l !== 1) return;
        this.emit(tick, { t: 'death', id: this.archer.id });
        this.troops = this.troops.filter((t) => t !== this.archer);
      }],
    ];
  }

  /**
   * Bühne zeichnen: Gebäude, Truppen, Effekte (über den Regisseur).
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../render/scene-renderer.js').SceneRenderer} r
   * @param {import('../render/troops/troop-artist.js').TeamStyle} style
   * @param {number} alpha Bruchteil des Ticks
   */
  draw(ctx, r, style, alpha) {
    const ms = r.time;
    const now = this.battle.tick + alpha;
    /** @type {Map<number, any>} */
    const infos = new Map(this.troops.map((t) => [t.id, t]));
    r.fx.sync(this.battle, ms, infos);
    r.fx.update(r.dt, now);
    r.fx.drawGround(ctx, this.battle, now, style.colorOf);
    /** @type {Array<{depth: number, layer: number, draw: () => void}>} */
    const list = [];
    for (const b of this.buildings) {
      const trap = CONFIG.buildings[b.type].category === 'trap';
      const item = { ...b, team: /** @type {'rot'} */ ('rot'), dir: 3, alpha: trap ? 0.6 : undefined };
      list.push({ depth: depthKey(b.x, b.y, b.size), layer: 1, draw: () => r.artist.draw(ctx, item, ms) });
    }
    for (const t of this.troops) {
      const a = pickAnim(ms, t.id, t.type, { moving: false, attacking: false, lastAttack: r.fx.attacks.get(t.id) });
      const view = { info: t, ...a, lift: r.troops.liftOf(t, ms, r.fx) };
      list.push({ depth: depthKey(t.x, t.y) + (t.air ? 0.5 : 0), layer: 2, draw: () => r.troops.draw(ctx, view, style) });
    }
    for (const d of r.fx.dying) list.push({ depth: depthKey(d.info.x, d.info.y), layer: 2, draw: () => r.troops.drawDying(ctx, d, ms, style) });
    for (const e of sortByDepth(list)) e.draw();
    for (const f of r.fx.flings) r.troops.drawFling(ctx, f, ms, style);
    r.fx.drawTop(ctx, now);
  }
}
