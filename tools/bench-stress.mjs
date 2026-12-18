/**
 * Messung der Kampf-Logik im Stresstest (Prompt 25): 70 Krieger + Golem +
 * 6 Heiler gegen ein volles RH5-Dorf mit 75 Mauern. Gibt Zeit pro Tick
 * (Mittel, 95 %, Maximum), neue A*-Suchen (gesamt, höchstens pro Tick),
 * Truppen, Ergebnis und Prüfsumme aus. Ohne Grafik.
 * Aufruf: node tools/bench-stress.mjs [Wiederholungen]
 */
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { createBattle, queueDeploy, step } from '../src/core/battle.js';
import { stressDeployPlan, stressParams } from '../src/core/stress-village.js';

/** Einen Stresstest-Kampf rechnen und messen. */
export function runStress() {
  const battle = createBattle(stressParams());
  for (const p of stressDeployPlan(battle.grid, CONFIG.battle.fieldSize)) {
    const r = queueDeploy(battle, { playerId: 1, ...p });
    if (!r.ok) throw new Error(`Absetzen abgelehnt: ${r.reason}`);
  }
  /** @type {number[]} */
  const ms = [];
  let maxSearches = 0;
  let maxTroops = 0;
  while (!battle.ended) {
    const before = battle.grid.pathSearches;
    const t0 = performance.now();
    step(battle);
    ms.push(performance.now() - t0);
    maxSearches = Math.max(maxSearches, battle.grid.pathSearches - before);
    maxTroops = Math.max(maxTroops, battle.troops.length);
  }
  const sorted = [...ms].sort((a, b) => a - b);
  return {
    ticks: ms.length,
    avgMs: ms.reduce((a, b) => a + b, 0) / ms.length,
    p95Ms: sorted[Math.floor(sorted.length * 0.95)],
    maxMs: sorted[sorted.length - 1],
    totalMs: ms.reduce((a, b) => a + b, 0),
    searches: battle.grid.pathSearches,
    maxSearchesPerTick: maxSearches,
    maxTroops,
    percent: battle.result?.percent,
    stars: battle.result?.stars,
    checksum: battle.result?.checksum,
  };
}

const runs = Number(process.argv[2] ?? 5);
runStress(); // aufwärmen (JIT)
const results = Array.from({ length: runs }, () => runStress());
const best = (/** @type {string} */ k) => Math.min(...results.map((r) => /** @type {any} */ (r)[k]));
const r0 = results[0];
console.log(`Stresstest-Logik (${runs} Läufe, jeweils bester Wert)`);
console.log(`  Ticks ${r0.ticks}, Truppen max ${r0.maxTroops}, Ergebnis ${r0.percent} % / ${r0.stars}★, Prüfsumme ${r0.checksum}`);
console.log(`  ms/Tick: Mittel ${best('avgMs').toFixed(3)}, 95 % ${best('p95Ms').toFixed(3)}, Max ${best('maxMs').toFixed(2)}`);
console.log(`  Gesamt ${best('totalMs').toFixed(0)} ms, A*-Suchen ${r0.searches} (max ${r0.maxSearchesPerTick} pro Tick)`);
