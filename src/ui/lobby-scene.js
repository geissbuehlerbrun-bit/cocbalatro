/**
 * Mehrspieler-Lobby (Prompt 19, SPEC 11/12). Ablauf:
 * verbinden → Name (einmal, gemerkt) → Menü (Raum erstellen / Beitreten)
 * → Raum: Teams Blau/Rot, Teamwechsel per Tipp, Host startet, sobald alle
 * Plätze besetzt und verbunden sind. Eingaben nur über Tasten-Kacheln.
 * Ohne firebase-config.js läuft alles im Offline-Testmodus (ein Tab).
 * ?fake=N lässt N Bots dem eigenen Raum beitreten; Tipp auf einen Bot
 * trennt bzw. verbindet ihn.
 * Prompt 22: enter({rejoin: code}) tritt einem laufenden Match wieder bei
 * (vom Titelbild «Zurück ins Spiel»); beim Erstellen räumt der Host seine
 * alten Räume auf.
 */
import { CONFIG } from '../config.js';
import { THEME } from '../render/theme.js';
import { pixelText } from './pixel-font.js';
import { PixelButton, UI, minTouch } from './pixel-ui.js';
import { Toasts } from './toast.js';
import { TileKeypad } from './lobby-keypad.js';
import { hitRoom, shareCode } from './lobby-room.js';
import { startNetSession } from './net-session.js';
import { rematchUpdate, startRematch } from './lobby-rematch.js';
import { drawCreate, drawError, drawKeys, drawMenu, drawMessage, drawRoom } from './lobby-draw.js';
import { NetMatchHost } from '../net/net-match.js';
import { connect, fakeCount, hasArtifactRoom, hasFirebase } from '../net/net.js';
import { spawnBot } from './bot-spawn.js';
import { FakePlayers } from '../net/fake-players.js';
import {
  cleanupRooms, createRoom, joinRoom, keepPresence, leaveRoom, loadName, normalizeCode, saveName, startRoom, switchSide,
  watchRoom,
} from '../net/room.js';
import { music } from './scene-audio.js';

const HOSTED = 'koboldRaid.hostedRooms';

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

/** @param {string} key @returns {string[]} */
function readList(key) {
  try {
    const v = JSON.parse(store()?.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** @param {string} key @param {string[]} list */
function writeList(key, list) {
  try {
    store()?.setItem(key, JSON.stringify(list));
  } catch {
    // kein Speicher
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
    this.fakes = new FakePlayers(fakeCount(), spawnBot);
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
    /** alter Raum, auf dessen Revanche gewartet wird (lobby-rematch.js) */
    this.waitRematch = '';
  }

  /** @param {{rejoin?: string}} [params] */
  async enter(params = {}) {
    this.scenes.ticker = null;
    this.listenKeys(true);
    this.rejoin = params.rejoin ?? '';
    if (!this.session) music('titel');
    if (this.room) return;
    this.name = loadName(store()) || this.name; // evtl. in den Einstellungen geändert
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
    if (this.rejoin) { this.db.goOnline(); this.invite = this.rejoin; } // Rückkehr ins laufende Match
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
    const r = await this.busy('Raum wird erstellt …', async () => {
      const old = await cleanupRooms(db, readList(HOSTED)).catch(() => readList(HOSTED)); // alte eigene Räume löschen
      const made = await createRoom(db, { ...this.options, name: this.name });
      writeList(HOSTED, made.ok ? [...old, made.code].slice(-10) : old);
      return made;
    });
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
    if (rematchUpdate(this, room)) return;
    if (room.code !== this.code) return;
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    if (!room.meta || (room.meta.state === 'finished' && !this.session) || (this.room && !room.players[db.uid])) {
      this.close();
      this.toasts.show('Der Raum wurde geschlossen.');
      return;
    }
    const before = this.room;
    this.room = room;
    if (room.meta.state === 'playing' && !this.session && !this.launching) this.launch(room);
    if (before && before.meta.hostId !== db.uid && room.meta.hostId === db.uid && room.meta.state === 'lobby') this.toasts.show('Du bist jetzt Host.', false);
  }

  /** Test «App schliessen»: nur die Beobachtung beenden (kein Verlassen). */
  detach() {
    for (const stop of this.stops) stop();
    this.stops = [];
    this.session = null;
    this.netHost = null;
    this.room = null;
    this.hits = null;
    this.code = '';
    this.state = 'menu';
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

  /** Host: Match anlegen (NetMatchHost schreibt meta + match), 1vs1 und 2vs2. */
  async start() {
    const db = /** @type {import('../net/db.js').NetDb} */ (this.db);
    const host = new NetMatchHost(db, this.code);
    this.netHost = host; // schon jetzt: meta «playing» startet die Sitzung evtl. noch während startRoom
    const r = await startRoom(db, this.code, (meta, players) => host.start(meta, players))
      .catch((err) => ({ ok: false, reason: `Netzwerkfehler: ${err.message ?? err}` }));
    if (!r.ok) { host.stop(); this.netHost = null; this.toasts.show(/** @type {any} */ (r).reason); }
  }

  /** Match läuft: Szenen übernehmen (auch nach Neuladen). @param {any} room */
  async launch(room) {
    this.launching = true;
    try {
      const rejoin = room.code === this.rejoin;
      this.rejoin = '';
      this.session = await startNetSession(this.scenes, {
        db: /** @type {any} */ (this.db), room, host: this.netHost, rejoin,
        onLeave: () => { this.session = null; this.netHost = null; this.scenes.go('lobby'); this.leave(); },
        onRematch: () => {
          this.waitRematch = this.code;
          this.session = null;
          this.netHost = null;
          this.scenes.go('lobby');
          startRematch(this);
        },
        dev: {
          close: () => this.detach(), // «App schliessen»: Raum nicht verlassen, Bots spielen weiter
          bots: () => this.fakes.bots.map((b) => ({ name: b.name, online: b.online, toggle: () => this.fakes.toggle(b.uid) })),
        },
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
    const online = hasFirebase() || hasArtifactRoom();
    const mode = hasFirebase() ? 'Online' : hasArtifactRoom() ? 'Online (Artefakt)' : 'Offline-Testmodus (ein Tab)';
    pixelText(ctx, mode, width - 8, 10, { size: 6, align: 'right', color: online ? UI.green : UI.energy });
    if (this.fakes.count > 0) pixelText(ctx, `${this.fakes.count} Fake-Spieler`, width - 8, 20, { size: 6, align: 'right', color: UI.energy });
    const draw = {
      connecting: () => drawMessage(this, ctx, 'Verbinde …'),
      busy: () => drawMessage(this, ctx, this.busyText),
      error: () => drawError(this, ctx, t),
      name: () => drawKeys(this, ctx, t, 'Wie heisst du?', this.nameKeys, `${this.nameKeys.value}_`),
      join: () => drawKeys(this, ctx, t, 'Raum-Code eingeben', this.codeKeys, this.codeSlots()),
      menu: () => drawMenu(this, ctx, t),
      create: () => drawCreate(this, ctx, t),
      room: () => drawRoom(this, ctx, t),
    };
    draw[this.state]();
    for (const b of this.buttons) b.render(ctx);
    this.toasts.render(ctx, width / 2, 8);
  }

  /** «AB__» für die Code-Eingabe. */
  codeSlots() {
    return this.codeKeys.value.padEnd(NET.roomCodeLength, '_').split('').join(' ');
  }
}
