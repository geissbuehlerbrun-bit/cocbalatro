/**
 * Bot-Test (Prompt 11, SPEC 13): Strategien spielen Round-Robin komplette
 * Matches gegeneinander (Kobold-Raids + PvP mit runFast) und die Kennzahlen
 * werden mit den Zielwerten aus SPEC 13 verglichen.
 *
 * Aufruf: node tools/bot-test.mjs --matches 1000 --lives 3 --seed 1 --strategies alle
 *         (--strategies masse,luft,turtle für eine Auswahl, --workers n)
 * Schreibt zusätzlich docs/balance-report.md.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runMatch } from './lib/bot-match.mjs';
import { STRATEGY_NAMES } from '../src/core/ai/strategies.js';
import { evaluate, renderConsole, renderMarkdown } from './lib/bot-report.mjs';

/** Matches pro Auftrag an einen Worker. */
const CHUNK = 4;

if (!isMainThread) {
  parentPort?.on('message', (/** @type {any} */ jobs) => {
    if (jobs === null) process.exit(0);
    const results = jobs.map((/** @type {any} */ j) => {
      try {
        return runMatch(j);
      } catch (err) {
        return { error: String(/** @type {Error} */ (err).stack ?? err), job: j };
      }
    });
    parentPort?.postMessage(results);
  });
} else {
  await main();
}

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const raw = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) raw[argv[i].slice(2)] = argv[i + 1] ?? '';
  }
  const strategies = !raw.strategies || raw.strategies === 'alle' ? [...STRATEGY_NAMES] : raw.strategies.split(',');
  for (const s of strategies) {
    if (!STRATEGY_NAMES.includes(s)) throw new Error(`Unbekannte Strategie «${s}». Möglich: ${STRATEGY_NAMES.join(', ')}`);
  }
  if (strategies.length < 2) throw new Error('Mindestens 2 Strategien nötig.');
  return {
    matches: Number(raw.matches ?? 1000),
    lives: Number(raw.lives ?? 3),
    seed: Number(raw.seed ?? 1),
    workers: Number(raw.workers ?? availableParallelism()),
    strategies,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  // Round-Robin: jedes geordnete Paar (Seiten getauscht), Matches reihum verteilt
  const pairs = [];
  for (const a of opts.strategies) for (const b of opts.strategies) if (a !== b) pairs.push([a, b]);
  const jobs = [];
  for (let k = 0; k < opts.matches; k++) {
    jobs.push({ seed: opts.seed * 1_000_003 + k, strategies: pairs[k % pairs.length], lives: opts.lives });
  }
  console.log(`Bot-Test: ${opts.matches} Matches, ${opts.strategies.length} Strategien (${pairs.length} Paarungen), `
    + `${opts.lives} Leben, Seed ${opts.seed}, ${opts.workers} Worker`);

  const started = Date.now();
  /** @type {any[]} */
  const results = [];
  let next = 0;
  let shown = -1;
  const progress = () => {
    const pct = Math.floor((100 * results.length) / jobs.length);
    // Ohne Terminal nur alle 10 % eine Zeile
    if (!process.stdout.isTTY) {
      if (Math.floor(pct / 10) === shown) return;
      shown = Math.floor(pct / 10);
      console.log(`  ${String(pct).padStart(3)} %  ${results.length}/${jobs.length}  ${((Date.now() - started) / 1000).toFixed(0)} s`);
      return;
    }
    const bar = '█'.repeat(Math.floor(pct / 4)).padEnd(25, '░');
    const secs = ((Date.now() - started) / 1000).toFixed(0);
    process.stdout.write(`\r  ${bar} ${String(pct).padStart(3)} %  ${results.length}/${jobs.length}  ${secs} s `);
  };
  await new Promise((resolve, reject) => {
    let running = 0;
    const file = fileURLToPath(import.meta.url);
    for (let w = 0; w < Math.min(opts.workers, Math.ceil(jobs.length / CHUNK)); w++) {
      const worker = new Worker(file);
      running += 1;
      const feed = () => {
        if (next >= jobs.length) {
          worker.postMessage(null);
          return;
        }
        worker.postMessage(jobs.slice(next, next + CHUNK));
        next += CHUNK;
      };
      worker.on('message', (batch) => {
        results.push(...batch);
        progress();
        feed();
      });
      worker.on('error', reject);
      worker.on('exit', () => {
        running -= 1;
        if (running === 0) resolve(null);
      });
      feed();
    }
  });
  if (process.stdout.isTTY) process.stdout.write('\n');

  const errors = results.filter((r) => r.error);
  if (errors.length) {
    console.error(`${errors.length} Matches mit Fehler, z. B.:\n${errors[0].error}`);
    process.exitCode = 1;
  }
  const ok = results.filter((r) => !r.error).sort((a, b) => a.seed - b.seed);
  const report = evaluate(ok, opts);
  console.log(renderConsole(report));
  const seconds = Math.round((Date.now() - started) / 1000);
  const date = new Date().toISOString().slice(0, 10);
  const target = fileURLToPath(new URL('../docs/balance-report.md', import.meta.url));
  writeFileSync(target, renderMarkdown(report, { date, seconds }));
  console.log(`\nBericht geschrieben: docs/balance-report.md (${seconds} s)`);
}
