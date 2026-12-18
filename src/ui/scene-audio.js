/**
 * Ton in den Szenen (Prompt 23): verbindet Bedienung und Kampf mit
 * src/audio. Die Szenen rufen nur kleine Haken auf:
 *   - wireAudio(scenes): erste Berührung entsperrt den Ton, Knöpfe tippen,
 *     Fehler-Meldungen klingen dumpf und vibrieren (abschaltbar)
 *   - soundSink(sink, village): Kaufen klimpert, Upgrade spielt ein Arpeggio
 *   - BattleAudio: Kampf-Ereignisse, Countdown, Musik-Tempo, Sterne, Leben
 */
import { CONFIG } from '../config.js';
import { AUDIO, panFor } from '../audio/engine.js';
import { playSfx } from '../audio/sfx.js';
import { MUSIC, battleTrack, raidTempo } from '../audio/music.js';
import { BattleSound } from '../audio/battle-sound.js';
import { buzz, vibrate } from '../audio/haptics.js';
import { fieldToIso } from '../render/iso.js';
import { STARS_AT } from './battle-result-card.js';
import { UI_EVENTS } from './ui-events.js';

const UIC = CONFIG.battleUi;

/** Haken setzen und Ton bei der ersten Berührung entsperren. @param {{pointerTarget?: EventTarget}} [o] */
export function wireAudio(o = {}) {
  UI_EVENTS.press = () => playSfx('tap');
  UI_EVENTS.error = () => { playSfx('error'); buzz('error'); };
  UI_EVENTS.vibrate = (p) => { vibrate(p); };
  UI_EVENTS.coin = (step) => playSfx('coin', { step, key: 'coin' });
  UI_EVENTS.starBurst = () => vibrate(CONFIG.juice.starVibrateMs);
  const target = o.pointerTarget ?? globalThis.window;
  if (!target?.addEventListener) return;
  const unlock = () => AUDIO.unlock();
  // Handy-Regel: erst nach einer Berührung; danach bei jeder wieder wecken
  for (const type of ['pointerdown', 'touchend', 'keydown']) target.addEventListener(type, unlock, { passive: true });
  globalThis.document?.addEventListener?.('visibilitychange', () => {
    const ctx = /** @type {any} */ (AUDIO.ctx);
    if (!ctx) return;
    if (globalThis.document.hidden) ctx.suspend?.().catch?.(() => {});
    else ctx.resume?.().catch?.(() => {});
  });
}

/**
 * Bau-Aktionen mit Ton: Kaufen, Ausbilden, Forschen klimpern; Upgrades
 * spielen ein Arpeggio (Stufe 5 länger). Fehler meldet die Szene per Toast.
 * @param {{apply: (a: any) => {ok: boolean, reason?: string}, setReady: (r: boolean) => any}} sink
 * @param {() => any} village
 */
export function soundSink(sink, village) {
  return {
    /** @param {any} a */
    apply: (a) => {
      const r = sink.apply(a);
      if (!r?.ok) return r;
      if (a.type === 'placeNew' || a.type === 'train' || a.type === 'research' || a.type === 'tutorialPlaceCannon') playSfx('buy');
      if (a.type === 'upgrade' || a.type === 'tutorialUpgradeCannon') {
        const b = village()?.buildings?.find((x) => x.id === a.id);
        playSfx('upgrade', { level: b?.level ?? 2 });
      }
      if (a.type === 'upgradeAllWalls') playSfx('upgrade', { level: 2 });
      return r;
    },
    /** @param {boolean} ready */
    setReady: (ready) => sink.setReady(ready),
  };
}

/** Musik für eine Szene. @param {'titel' | 'dorf' | 'raid' | 'blutmond' | null} name */
export function music(name) {
  if (name) MUSIC.play(name);
  else MUSIC.stop();
}

/** Ton der Kampf-Szene. */
export class BattleAudio {
  constructor() {
    this.sound = new BattleSound();
    this.lastCount = -1;
    this.cardAt = -1;
    this.cardDone = 0;
  }

  /** Neuer Kampf: passende Musik. @param {{ante?: number}} setup */
  enter(setup) {
    this.lastCount = -1;
    this.cardAt = -1;
    this.cardDone = 0;
    MUSIC.play(battleTrack(setup.ante ?? 1));
  }

  /**
   * Pro Bild.
   * @param {any} sc Kampf-Szene @param {number} now
   */
  update(sc, now) {
    const cam = sc.renderer.camera;
    const width = sc.scenes.view.width;
    const panAt = (/** @type {number} */ fx, /** @type {number} */ fy) => {
      const w = fieldToIso(fx, fy);
      return panFor((w.x - cam.x) * cam.zoom + cam.viewport.x + cam.viewport.w / 2, width);
    };
    if (sc.phase === 'countdown') {
      const left = Math.ceil(UIC.countdownSeconds - (now - sc.phaseStart) / 1000);
      if (left !== this.lastCount && left > 0) playSfx('countdown', { key: `count${left}` });
      this.lastCount = left;
    } else if (this.lastCount > 0) {
      this.lastCount = 0;
      playSfx('countdown', { high: true, key: 'countGo' });
    }
    if (sc.phase !== 'countdown') this.sound.sync(sc.battle, panAt);
    if (sc.phase === 'fight') {
      const ticksLeft = sc.battle.durationTicks - sc.battle.tick;
      MUSIC.setTempo(raidTempo(ticksLeft / CONFIG.battle.ticksPerSecond));
    }
    this.card(sc.card, now);
  }

  /** Ergebnis-Karte: Sterne nacheinander, verlorenes Leben. @param {any} card @param {number} now */
  card(card, now) {
    if (!card.info) { this.cardAt = -1; return; }
    if (this.cardAt !== card.shownAt) {
      this.cardAt = card.shownAt;
      this.cardDone = 0;
      MUSIC.setTempo(1);
    }
    const t = now - card.shownAt;
    const info = card.info;
    const stars = info.mine?.stars ?? 0;
    while (this.cardDone < stars && t >= STARS_AT + this.cardDone * UIC.starIntervalMs) {
      this.cardDone++;
      playSfx('star', { n: this.cardDone, key: `star${this.cardDone}` });
    }
    const lost = (info.livesBefore?.[0] ?? 0) - (info.livesAfter?.[0] ?? 0);
    const lifeAt = STARS_AT + 3 * UIC.starIntervalMs + UIC.countUpMs * 0.5;
    if (lost > 0 && this.cardDone < 10 && t >= lifeAt) {
      this.cardDone = 10;
      playSfx('lifeLost');
      buzz('lifeLost');
    }
  }
}
