/**
 * Browser-Seite des Einzelspieler-Matches: verbindet den Match-Controller
 * mit den Szenen. Der Controller ruft nur den «view» auf; hier wird daraus
 * ein Szenenwechsel (Zwischenkarte, Kampf, Bauphase, Match-Ende).
 * Die Szenen-Verwaltung ruft den Controller als «ticker» 10× pro Sekunde.
 */
import { MatchController } from './match-controller.js';
import { defaultStore } from './match-save.js';
import { HINTS, RAID_STEPS, SHORT_STEPS, buildSteps } from './tutorial-steps.js';

/**
 * Startet ein neues Match oder setzt ein gespeichertes fort.
 * @param {import('./scenes.js').SceneManager} scenes
 * @param {{options?: import('./match-controller.js').MatchOptions, saved?: any}} what
 * @returns {MatchController}
 */
export function startSession(scenes, what) {
  const store = defaultStore();
  const overlay = scenes.overlay;
  /** Leben des Spielers beim letzten Blick (für «erste Niederlage») */
  let lives = -1;
  const checkLoss = () => {
    const now = controller.match?.sides[0].lives ?? lives;
    if (lives >= 0 && now < lives) overlay?.hintOnce('firstLoss', HINTS.firstLoss);
    lives = now;
  };
  const toMenu = () => {
    scenes.ticker = null;
    overlay?.clear();
    scenes.go('title');
  };
  /** @type {import('./match-controller.js').MatchView} */
  const view = {
    card: (card, onDone) => {
      checkLoss();
      scenes.go('match-card', { card, onDone });
      if (card.moon) overlay?.hintOnce('bloodMoon', HINTS.bloodMoon);
    },
    battle: (setup) => {
      checkLoss();
      scenes.go('battle', setup);
      if (setup.tutorial) overlay?.play('raid', [...RAID_STEPS]);
      if (setup.pvp) overlay?.hintOnce('firstPvp', HINTS.firstPvp);
    },
    build: (host) => {
      checkLoss();
      overlay?.clear('raid');
      scenes.go('build', { host, managed: true, onMenu: toMenu });
      const m = host.match;
      if (m.ante === 1 && m.phase === 'buildA') {
        if (m.tutorialMode === 'kurz') overlay?.play('build-kurz', [...SHORT_STEPS]);
        else overlay?.play('build', buildSteps(m, host.side));
      }
    },
    end: (summary) => {
      scenes.ticker = null;
      overlay?.clear();
      scenes.go('match-end', {
        summary,
        again: () => {
          const { seed: _seed, ...options } = summary.options;
          startSession(scenes, { options });
        },
        menu: toMenu,
      });
    },
  };
  const controller = new MatchController({ view, store });
  scenes.ticker = controller;
  if (what.saved) controller.resume(what.saved);
  else if (what.options) controller.start(what.options);
  return controller;
}
