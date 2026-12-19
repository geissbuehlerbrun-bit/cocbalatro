/**
 * Kämpfe im Hintergrund (KI-Raids und KI-PvP): pro Logik-Tick wird nur
 * so lange gerechnet, wie CONFIG.singlePlayer.jobBudgetMs erlaubt, damit
 * das Spiel nicht ruckelt. Gerechnet wird mit step() aus core/battle.js,
 * also genau wie runFast – nur in Stücken.
 */
import { CONFIG } from '../config.js';
import { step } from '../core/battle.js';

/**
 * @typedef {object} BattleJob
 * @property {string} id
 * @property {any} battle
 * @property {(battle: any) => void} onDone
 * @property {(battle: any) => void} [onStep]  nach jedem Tick (z. B. Prüfsummen festhalten)
 */

export class BattleJobs {
  constructor() {
    /** @type {BattleJob[]} */
    this.jobs = [];
  }

  /** @param {BattleJob} job */
  add(job) {
    this.jobs.push(job);
  }

  /** @param {string} id */
  has(id) {
    return this.jobs.some((j) => j.id === id);
  }

  clear() {
    this.jobs = [];
  }

  /**
   * Rechnet höchstens budgetMs lang.
   * @param {number} [budgetMs]
   */
  work(budgetMs = CONFIG.singlePlayer.jobBudgetMs) {
    const start = performance.now();
    const n = CONFIG.singlePlayer.jobStepsPerCheck;
    while (this.jobs.length > 0 && performance.now() - start < budgetMs) {
      const job = this.jobs[0];
      for (let i = 0; i < n && !job.battle.ended; i++) {
        step(job.battle);
        job.onStep?.(job.battle);
      }
      if (job.battle.ended) {
        this.jobs.shift();
        job.onDone(job.battle);
      }
    }
  }

  /**
   * Einen Kampf sofort fertig rechnen (wenn sein Ergebnis gebraucht wird).
   * @param {string} id
   */
  finish(id) {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return;
    while (!job.battle.ended) {
      step(job.battle);
      job.onStep?.(job.battle);
    }
    this.jobs = this.jobs.filter((j) => j !== job);
    job.onDone(job.battle);
  }
}
