/**
 * Mehrspieler-Lobby (Prompt 19, SPEC 11/12). Ablauf:
 * verbinden → Name (einmal, gemerkt) → Menü (Raum erstellen / Beitreten)
 * → Raum: Teams Blau/Rot, Teamwechsel per Tipp, Host startet, sobald alle
 * Plätze besetzt und verbunden sind. Eingaben nur über Tasten-Kacheln.
 * Ohne firebase-config.js läuft alles im Offline-Testmodus (ein Tab).
 * ?fake=N lässt N Bots dem eigenen Raum beitreten; Tipp auf einen Bot
 * trennt bzw. verbindet ihn.
 */
import { CONFIG } from '../config.js';
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch, pixelPanel } from './pixel-ui.js';
import { Toasts } from './toast.js';
import { TileKeypad } from './lobby-keypad.js';
import { hitRoom, renderRoom, shareCode } from './lobby-room.js';
import { startNetSession } from './net-session.js';
import { drawCreate, drawMenu } from './lobby-draw.js';
import { NetMatchHost } from '../net/net-match.js';
import { connect, connectFake, fakeCount, hasFirebase } from '../net/net.js';
import { FakePlayers } from '../net/fake-players.js';
import {
  canStart, createRoom, joinRoom, keepPresence, leaveRoom, loadName, normalizeCode, saveName, startRoom, switchSide, watchRoom,
} from '../net/room.js';

const NET = CONFIG.net;
const LIVES = CONFIG.match.lives;
const BROWN = { fill: '#5a4a3a', light: '#9a8a7a' };
const NAME_LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'];

/** @typedef {'connecting' | 'error' | 'name' | 'menu' | 'create' | 'join' | 'busy' | 'room'} LobbyState */

/** @returns {Storage | null} */
function store() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export class LobbyScene {
  /** @param {import('./scenes.js').SceneManager} scenes */
  constructor(scenes) {
    this.scenes = scenes;
    this.toasts = new Toasts();
    /** @type {LobbyState} */
    this.state = 'connecting';
    /** @type {import('../net/db.js').NetDb | null} */
    this.db = null;
    this.name = loadName(store());
    /** @type {import('../net/room.js').RoomOptions} */
    this.options = { mode: '1v1', lives: LIVES.default, tutorial: 'normal' };
    /** @type {{code: string, meta: any, players: Record<string, any>} | null} */
    this.room = null;
    this.code = '';
    /** @type {Array<() => void>} */
    this.stops = [];
    /** @type {import('./lobby-room.js').RoomHits | null} */
    this.hits = null;
    this.fakes = new FakePlayers(fakeCount(), connectFake);
    this.error = '';
    this.invite = '';
    this.busyText = '';
    this.nameKeys = new TileKeypad({ letters: NAME_LETTERS, maxLen: NET.nameMax, words: true, onDone: (v) => this.setName(v) });
    this.codeKeys = new TileKeypad({ letters: [...NET.codeLetters], maxLen: NET.roomCodeLength, onDone: (v) => this.join(v) });
    this.b = {
      create: new PixelButton('Raum erstellen', () => { this.state = 'create'; }),
      join: new PixelButton('Beitreten', () => { this.codeKeys.reset(); this.state = 'join'; }),
      rename: new PixelButton('Name ändern', () => { this.nameKeys.reset(this.name); this.state = 'name'; }, BROWN),
      back: new PixelButton('Zurück', () => this.back(), BROWN),
      retry: new PixelButton('Nochmals', () => this.enter()),
      open: new PixelButton('Erstellen', () => this.create()),
      m1: new PixelButton('1 gegen 1', () => { this.options.mode = '1v1'; }),
      m2: new PixelButton('2 gegen 2', () => { this.options.mode = '2v2'; }),
      minus: new PixelButton('-', () => { this.options.lives = Math.max(LIVES.min, this.options.lives - 1); }),
      plus: new PixelButton('+', () => { this.options.lives = Math.min(LIVES.max, this.options.lives + 1); }),
      tn: new PixelButton('Normal', () => { this.options.tutorial = 'normal'; }),
      tk: new PixelButton('Kurz', () => { this.options.tutorial = 'kurz'; }),
      start: new PixelButton('Starten', () => this.start()),
      share: new PixelButton('Code teilen', () => shareCode(this.code, this.toasts), { fill: UI.energyDark, light: UI.energy }),
      leave: new PixelButton('Verlassen', () => this.leave(), { fill: UI.redDark, light: '#e88' }),
    };
    /** @type {((e: KeyboardEvent) => void) | null} */
    this.keyHandler = null;
    /** @type {any} laufendes Netz-Match */
    this.session = null;
    /** @type {NetMatchHost | null} */
    this.netHost = null;
    this.launching = false;
  }

  async enter() {
    this.scenes.ticker = null;
    this.listenKeys(true);
    if (this.room) return;
    this.state = 'connecting';
    try {
      this.db = await connect();
    } catch (err) {
      this.error = 'Verbindung fehlgeschlagen. Internet und firebase-config.js prüfen.';
      console.warn(err);
      this.state = 'error';
      return;
    }
    this.invite = normalizeCode(new URLSearchParams(globalThis.location?.search ?? '').get('raum') ?? '');
    if (!this.name) { this.nameKeys.reset(); this.state = 'name'; return; }
    this.state = 'menu';
    this.followInvite();
  }

  exit() {
    this.listenKeys(false);
  }

  /** Echte Tastatur auf dem Desktop (zusätzlich zu den Kacheln). @param {boolean} on */
  listenKeys(on) {
    if (typeof window === 'undefined') return;
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = null;
    if (!on) return;
    this.keyHandler = (e) => {
      const pad = this.state === 'name' ? this.nameKeys : this.state === 'join' ? this.codeKeys : null;
      if (pad?.key(e.key)) e.preventDefault();
      else if (e.key === 'Escape') this.back();
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  /** @param {string} v */
  setName(v) {
    this.name = v.trim().slice(0, NET.nameMax);
    saveName(store(), this.name);
    this.state = 'menu';
    this.followInvite();
  }

  /** Einladungs-Link (?raum=ABCD): einmal direkt beitreten. */
  followInvite() {
    const code = this.invite;
    this.invite = '';
    if (code.length === NET.roomCodeLength) this.join(code);
  }

  back() {
    if (this.state === 'room' || this.state === 'busy' || this.state === 'connecting') return;
    if (this.state === 'create' || this.state === 'join' || (this.state === 'name' && this.name)) this.state = 'menu';
    else this.scenes.go('title');
  }

  /** Wartet auf eine Raum-Aktion und zeigt so lange «busy». @param {string} text @param {() => Promise<any>} fn */
  async busy(text, fn) {
    const before = this.state;
    this.state = 'busy';
    this.busyText = text;
    try {
      const r = await fn();
      if (r && r.ok === false) { this.toasts.show(r.reason); this.state = before; }
      return r;
    } catch (err) {
      console.warn(err);
      this.toasts.show('Netzwerkfehler. Nochmals versuchen.');
      this.state = before;
      return null;
    }
  }

  async create() {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const r = await this.busy('Raum wird erstellt …', () => createRoom(db, { ...this.options, name: this.name }));
    if (r?.ok) this.openRoom(r.code);
  }

  /** @param {string} code */
  async join(code) {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const c = normalizeCode(code);
    const r = await this.busy(`Trete ${c} bei …`, () => joinRoom(db, c, this.name));
    if (r?.ok) this.openRoom(c);
    else this.codeKeys.reset();
  }

  /** Raum beobachten, Anwesenheit halten, Bots folgen lassen. @param {string} code */
  openRoom(code) {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    this.code = code;
    this.room = null;
    this.state = 'room';
    this.stops = [keepPresence(db, code), watchRoom(db, code, (room) => this.onRoom(room))];
    if (this.fakes.count > 0) this.fakes.follow(code).catch((err) => console.warn('Fake-Spieler:', err));
  }

  /** @param {{code: string, meta: any, players: Record<string, any>}} room */
  onRoom(room) {
    if (room.code !== this.code) return;
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    if (!room.meta || room.meta.state === 'finished' || (this.room && !room.players[db.uid])) {
      this.close();
      this.toasts.show('Der Raum wurde geschlossen.');
      return;
    }
    const before = this.room;
    this.room = room;
    if (room.meta.state === 'playing' && room.meta.mode === '1v1' && !this.session && !this.launching) this.launch(room);
    if (before && before.meta.hostId !== db.uid && room.meta.hostId === db.uid && room.meta.state === 'lobby') this.toasts.show('Du bist jetzt Host.', false);
  }

  /** Beobachtung beenden, zurück ins Menü. */
  close() {
    for (const stop of this.stops) stop();
    this.stops = [];
    this.room = null;
    this.hits = null;
    this.code = '';
    this.state = 'menu';
    this.fakes.leave().catch(() => {});
  }

  async leave() {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const code = this.code;
    for (const stop of this.stops) stop();
    this.stops = [];
    await this.fakes.leave().catch(() => {});
    await leaveRoom(db, code).catch((err) => console.warn(err));
    this.close();
  }

  /** Host: Match anlegen (NetMatchHost schreibt meta + match). Nur 1vs1. */
  async start() {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    if (this.room?.meta.mode !== '1v1') { this.toasts.show('2 gegen 2 im Netz folgt bald.'); return; }
    const host = new NetMatchHost(db, this.code);
    const r = await startRoom(db, this.code, (meta, players) => host.start(meta, players))
      .catch((err) => ({ ok: false, reason: `Netzwerkfehler: ${err.message ?? err}` }));
    if (!r.ok) { this.toasts.show(/** @type {any} */ (r).reason); return; }
    this.netHost = host;
  }

  /** Match läuft: Szenen übernehmen (auch nach Neuladen). @param {any} room */
  async launch(room) {
    this.launching = true;
    try {
      this.session = await startNetSession(this.scenes, {
        db: /** @type {any} */ (this.db), room, host: this.netHost, botDbs: this.fakes.bots.map((b) => b.db),
        onLeave: () => { this.session = null; this.netHost = null; this.scenes.go('lobby'); this.leave(); },
      });
    } catch (err) {
      this.toasts.show(`Match: ${/** @type {Error} */ (err).message}`);
    } finally {
      this.launching = false;
    }
  }

  /** Aktive Knöpfe je Zustand. */
  get buttons() {
    const b = this.b;
    switch (this.state) {
      case 'error': return [b.retry, b.back];
      case 'name': return this.name ? [b.back] : [];
      case 'menu': return [b.create, b.join, b.rename, b.back];
      case 'create': return [b.m1, b.m2, b.minus, b.plus, b.tn, b.tk, b.open, b.back];
      case 'join': return [b.back];
      case 'room': return this.room?.meta.state === 'playing' ? [b.leave] : [b.start, b.share, b.leave];
      default: return [];
    }
  }

  /** @param {import('./pointer.js').GamePointerEvent} e */
  onPointer(e) {
    for (const b of this.buttons) if (b.handle(e)) return;
    if (this.state === 'name' && this.nameKeys.handle(e)) return;
    if (this.state === 'join' && this.codeKeys.handle(e)) return;
    if (this.state === 'room' && e.type === 'up') this.tapRoom(e.x, e.y);
  }

  /** @param {number} x @param {number} y */
  tapRoom(x, y) {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const hit = hitRoom(this.hits, x, y);
    if (!hit || this.room?.meta.state !== 'lobby') return;
    if (hit.kind === 'row' && this.fakes.has(hit.uid)) { this.fakes.toggle(hit.uid); return; }
    const side = hit.kind === 'team' ? hit.side : this.room.players[hit.uid]?.side;
    if (side === this.room.players[db.uid]?.side || side === undefined) return;
    switchSide(db, this.code, side).then((r) => { if (!r.ok) this.toasts.show(r.reason); }).catch(() => this.toasts.show('Netzwerkfehler.'));
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} _alpha
   */
  render(ctx, _alpha) {
    const view = this.scenes.view;
    const { width, height } = view;
    const t = minTouch(view);
    ctx.fillStyle = THEME.background;
    ctx.fillRect(0, 0, width, height);
    const mode = hasFirebase() ? 'Online' : 'Offline-Testmodus (ein Tab)';
    pixelText(ctx, mode, width - 8, 10, { size: 6, align: 'right', color: hasFirebase() ? UI.green : UI.energy });
    if (this.fakes.count > 0) pixelText(ctx, `${this.fakes.count} Fake-Spieler`, width - 8, 20, { size: 6, align: 'right', color: UI.energy });
    const draw = {
      connecting: () => this.drawMessage(ctx, 'Verbinde …'),
      busy: () => this.drawMessage(ctx, this.busyText),
      error: () => this.drawError(ctx, t),
      name: () => this.drawKeys(ctx, t, 'Wie heisst du?', this.nameKeys, `${this.nameKeys.value}_`),
      join: () => this.drawKeys(ctx, t, 'Raum-Code eingeben', this.codeKeys, this.codeSlots()),
      menu: () => drawMenu(this, ctx, t),
      create: () => drawCreate(this, ctx, t),
      room: () => this.drawRoom(ctx, t),
    };
    draw[this.state]();
    for (const b of this.buttons) b.render(ctx);
    this.toasts.render(ctx, width / 2, 8);
  }

  /** «AB__» für die Code-Eingabe. */
  codeSlots() {
    return this.codeKeys.value.padEnd(NET.roomCodeLength, '_').split('').join(' ');
  }

  /** @param {CanvasRenderingContext2D} ctx @param {string} text */
  drawMessage(ctx, text) {
    const { width, height } = this.scenes.view;
    const dots = '.'.repeat(1 + Math.floor(performance.now() / 400) % 3);
    pixelText(ctx, text.replace(/ …$/, ''), width / 2, height / 2, { size: 8, align: 'center' });
    pixelText(ctx, dots, width / 2, height / 2 + 16, { size: 8, align: 'center', color: UI.gold });
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} t */
  drawError(ctx, t) {
    const { width, height } = this.scenes.view;
    pixelText(ctx, this.error, width / 2, height / 2 - 30, { size: 6, align: 'center', color: UI.red });
    this.b.retry.place(width / 2 - 80, height / 2 + 10, 140, t);
    this.b.back.place(width / 2 + 80, height / 2 + 10, 140, t);
  }

  /**
   * Eingabe mit Kacheln.
   * @param {CanvasRenderingContext2D} ctx @param {number} t @param {string} title
   * @param {TileKeypad} pad @param {string} shown
   */
  drawKeys(ctx, t, title, pad, shown) {
    const { width, height } = this.scenes.view;
    pixelText(ctx, title, width / 2, 18, { size: 8, align: 'center', color: UI.gold });
    const fw = Math.min(width - 40, 300);
    pixelPanel(ctx, width / 2 - fw / 2, 30, fw, 30);
    pixelText(ctx, shown, width / 2, 46, { size: 12, align: 'center' });
    const bottom = this.buttons.length ? t + 16 : 8;
    pad.layout(12, 68, width - 24, height - 68 - bottom, t);
    pad.render(ctx);
    this.b.back.place(70, height - t / 2 - 6, 120, t);
  }

  /** @param {CanvasRenderingContext2D} ctx @param {number} t */
  drawRoom(ctx, t) {
    const { width, height } = this.scenes.view;
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const b = this.b;
    const room = this.room;
    const by = height - t / 2 - 8;
    if (!room) { this.drawMessage(ctx, 'Lade Raum …'); b.leave.place(width / 2, by, 160, t); return; }
    const w = Math.min(width - 24, 460);
    this.hits = renderRoom(ctx, { x: width / 2 - w / 2, y: 8, w, h: height - t - 24 }, room, db.uid, (uid) => this.fakes.has(uid), t);
    if (room.meta.state === 'playing') {
      this.hits = null;
      pixelPanel(ctx, width / 2 - 150, by - t - 34, 300, 28, UI.greenDark, UI.green);
      pixelText(ctx, 'Match läuft …', width / 2, by - t - 20, { size: 6, align: 'center' });
      b.leave.place(width / 2, by, 160, t);
      return;
    }
    const host = room.meta.hostId === db.uid;
    const ready = canStart(room);
    b.start.visible = host && ready;
    b.share.place(width / 2 - 170, by, 150, t);
    b.start.place(width / 2, by, 150, t);
    b.leave.place(width / 2 + 170, by, 150, t);
    if (!b.start.visible) {
      const wait = host ? 'Warte auf alle Spieler …' : 'Warte auf den Host …';
      pixelText(ctx, wait, width / 2, by, { size: 6, align: 'center', color: UI.dim });
    }
  }
}
