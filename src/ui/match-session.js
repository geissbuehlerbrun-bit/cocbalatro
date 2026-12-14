/**
 * Browser-Seite des Einzelspieler-Matches: verbindet den Match-Controller
 * mit den Szenen. Der Controller ruft nur den «view» auf; hier wird daraus
 * ein Szenenwechsel (Zwischenkarte, Kampf, Bauphase, Match-Ende).
 * Die Szenen-Verwaltung ruft den Controller als «ticker» 10× pro Sekunde.
 */
import { MatchController } from './match-controller.js';
import { defaultStore } from './match-save.js';

/**
 * Startet ein neues Match oder setzt ein gespeichertes fort.
 * @param {import('./scenes.js').SceneManager} scenes
 * @param {{options?: import('./match-controller.js').MatchOptions, saved?: any}} what
 * @returns {MatchController}
 */
export function startSession(scenes, what) {
  const store = defaultStore();
  const toMenu = () => {
    scenes.ticker = null;
    scenes.go('title');
  };
  /** @type {import('./match-controller.js').MatchView} */
  const view = {
    card: (card, onDone) => scenes.go('match-card', { card, onDone }),
    battle: (setup) => scenes.go('battle', setup),
    build: (host) => scenes.go('build', { host, managed: true, onMenu: toMenu }),
    end: (summary) => {
      scenes.ticker = null;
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
