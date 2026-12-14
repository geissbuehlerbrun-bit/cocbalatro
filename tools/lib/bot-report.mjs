/**
 * Auswertung des Bot-Tests (tools/bot-test.mjs): Kennzahlen aus den
 * Match-Rohdaten und Vergleich mit den Zielwerten aus SPEC 13.
 */
import { CONFIG } from '../../src/config.js';

/** Zielwerte SPEC 13 (Prüfung als Funktion, Text für die Tabelle). */
const TARGETS = {
  winRate: { text: '35–65 %', ok: (/** @type {number} */ v) => v >= 35 && v <= 65 },
  pvpAvg: { text: '40–60 %', ok: (/** @type {number} */ v) => v >= 40 && v <= 60 },
  threeStar: { text: '< 15 %', ok: (/** @type {number} */ v) => v < 15 },
  draws: { text: '< 5 %', ok: (/** @type {number} */ v) => v < 5 },
  troopShare: { text: '≤ 40 % der Plätze', ok: (/** @type {number} */ v) => v <= 40 },
  troopUse: { text: '≥ 15 % der Armeen', ok: (/** @type {number} */ v) => v >= 15 },
  koboldA1: { text: '60–80 %', ok: (/** @type {number} */ v) => v >= 60 && v <= 80 },
  comeback: { text: '≥ 30 %', ok: (/** @type {number} */ v) => v >= 30 },
  duration: { text: '14–20 min (3 Leben)', ok: (/** @type {number} */ v) => v >= 14 && v <= 20 },
};

const TRAINABLE = Object.keys(CONFIG.troops).filter((t) => CONFIG.troops[t].trainable);

/** @param {number} a @param {number} b */
const pct = (a, b) => (b === 0 ? 0 : (100 * a) / b);
/** @param {number[]} xs */
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/**
 * @param {any[]} results aus runMatch
 * @param {{strategies: string[], lives: number, matches: number, seed: number}} opts
 */
export function evaluate(results, opts) {
  /** @type {Record<string, {played: number, wins: number, draws: number}>} */
  const per = {};
  /** @type {Record<string, Record<string, {played: number, wins: number}>>} */
  const matrix = {};
  for (const s of opts.strategies) {
    per[s] = { played: 0, wins: 0, draws: 0 };
    matrix[s] = {};
    for (const o of opts.strategies) matrix[s][o] = { played: 0, wins: 0 };
  }
  const pvp = [];
  const koboldA1 = [];
  let matchDraws = 0;
  let firstLosers = 0;
  let comebacks = 0;
  const durations = [];
  const antes = [];
  let rounds = 0;
  let timeDecided = 0;
  for (const r of results) {
    if (r.winner === 'draw') matchDraws += 1;
    antes.push(r.antes);
    durations.push(r.durationTicks / (60 * CONFIG.battle.ticksPerSecond));
    koboldA1.push(...r.koboldA1);
    for (const id of [0, 1]) {
      const s = r.strategies[id];
      const o = r.strategies[1 - id];
      per[s].played += 1;
      matrix[s][o].played += 1;
      if (r.winner === id) {
        per[s].wins += 1;
        matrix[s][o].wins += 1;
      }
      if (r.winner === 'draw') per[s].draws += 1;
      if (r.firstLoss[id] !== null) {
        firstLosers += 1;
        if (r.winner === id) comebacks += 1;
      }
    }
    for (const p of r.pvp) pvp.push({ ...p, strategy: r.strategies[p.sideId], enemy: r.strategies[1 - p.sideId] });
    for (let i = 0; i + 1 < r.pvp.length; i += 2) {
      rounds += 1;
      if (r.pvp[i].stars === r.pvp[i + 1].stars && r.pvp[i].percent === r.pvp[i + 1].percent) timeDecided += 1;
    }
  }

  // Truppen-Anteile in Gewinner-Armeen (Plätze) und Verbreitung ab Ante 3
  /** @type {Record<string, number[]>} */
  const shares = Object.fromEntries(TRAINABLE.map((t) => [t, []]));
  /** @type {Record<string, number>} */
  const presence = Object.fromEntries(TRAINABLE.map((t) => [t, 0]));
  let armiesFrom3 = 0;
  for (const p of pvp) {
    let total = 0;
    for (const [t, n] of Object.entries(p.troops)) total += CONFIG.troops[t].slots * /** @type {number} */ (n);
    if (p.win && total > 0) {
      for (const t of TRAINABLE) shares[t].push(pct(CONFIG.troops[t].slots * (p.troops[t] ?? 0), total));
    }
    if (p.ante >= 3) {
      armiesFrom3 += 1;
      for (const t of TRAINABLE) if ((p.troops[t] ?? 0) > 0) presence[t] += 1;
    }
  }
  const troopShare = Object.fromEntries(TRAINABLE.map((t) => [t, mean(shares[t])]));
  const troopUse = Object.fromEntries(TRAINABLE.map((t) => [t, pct(presence[t], armiesFrom3)]));

  const winRates = Object.fromEntries(opts.strategies.map((s) => [s, pct(per[s].wins, per[s].played)]));
  const pvpDraws = pct(pvp.filter((p) => p.draw).length, pvp.length);
  const avgByStrategy = Object.fromEntries(opts.strategies.map((s) => [s,
    mean(pvp.filter((p) => p.strategy === s).map((p) => p.percent))]));

  /** @type {Record<string, {n: number, percent: number, threeStar: number, townHall: number, seconds: number}>} */
  const byAnte = {};
  for (const p of pvp) {
    const a = (byAnte[p.ante] ??= { n: 0, percent: 0, threeStar: 0, townHall: 0, seconds: 0 });
    a.n += 1;
    a.percent += p.percent;
    a.threeStar += p.stars === 3 ? 1 : 0;
    a.townHall += p.townHall;
    a.seconds += p.ticksUsed / CONFIG.battle.ticksPerSecond;
  }
  const conceded = Object.fromEntries(opts.strategies.map((s) => [s,
    mean(pvp.filter((p) => p.enemy === s).map((p) => p.percent))]));

  return {
    opts, matches: results.length, byAnte, conceded, timeDecided: pct(timeDecided, rounds), per, matrix, winRates, avgByStrategy,
    pvpAvg: mean(pvp.map((p) => p.percent)),
    threeStar: pct(pvp.filter((p) => p.stars === 3).length, pvp.length),
    pvpDraws,
    matchDraws: pct(matchDraws, results.length),
    troopShare, troopUse,
    koboldA1: mean(koboldA1),
    comeback: pct(comebacks, firstLosers),
    duration: mean(durations),
    durationMin: Math.min(...durations),
    durationMax: Math.max(...durations),
    antes: mean(antes),
    pvpCount: pvp.length,
    armiesFrom3,
  };
}

/** @param {number} v */
const f1 = (v) => v.toFixed(1);

/**
 * Zeilen der Zieltabelle: [Kennzahl, Wert, Ziel, ✓/✗].
 * @param {ReturnType<typeof evaluate>} r
 */
function rows(r) {
  /** @type {string[][]} */
  const out = [];
  /** @param {string} name @param {number} v @param {keyof typeof TARGETS} key @param {string} [unit] */
  const add = (name, v, key, unit = ' %') => {
    out.push([name, `${f1(v)}${unit}`, TARGETS[key].text, TARGETS[key].ok(v) ? '✓' : '✗']);
  };
  for (const s of r.opts.strategies) add(`Siegquote ${s}`, r.winRates[s], 'winRate');
  add('PvP-Schnitt', r.pvpAvg, 'pvpAvg');
  add('3 Sterne im PvP', r.threeStar, 'threeStar');
  add('Unentschieden (PvP-Runden)', r.pvpDraws, 'draws');
  add('Unentschieden (Matches)', r.matchDraws, 'draws');
  for (const t of TRAINABLE) add(`Plätze ${t} in Siegerarmeen`, r.troopShare[t], 'troopShare');
  for (const t of TRAINABLE) add(`Armeen mit ${t} ab Ante 3`, r.troopUse[t], 'troopUse');
  add('Kobold-Lager Ante 1 (Startarmee)', r.koboldA1, 'koboldA1');
  add('Siegquote nach 1. PvP-Niederlage', r.comeback, 'comeback');
  if (r.opts.lives === 3) add('Geschätzte Matchdauer', r.duration, 'duration', ' min');
  return out;
}

/**
 * Konsolen-Tabelle.
 * @param {ReturnType<typeof evaluate>} r
 */
export function renderConsole(r) {
  const table = rows(r);
  const w = [0, 1, 2].map((i) => Math.max(...table.map((row) => row[i].length)));
  const lines = table.map((row) => `  ${row[3]}  ${row[0].padEnd(w[0])}  ${row[1].padStart(w[1])}   Ziel ${row[2]}`);
  const pass = table.filter((row) => row[3] === '✓').length;
  return [
    '',
    ...lines,
    '',
    `  ${pass}/${table.length} Zielwerte erreicht · Ø ${f1(r.antes)} Antes · Dauer ${f1(r.durationMin)}–${f1(r.durationMax)} min`,
  ].join('\n');
}

/**
 * Markdown-Bericht für docs/balance-report.md.
 * @param {ReturnType<typeof evaluate>} r
 * @param {{date: string, seconds: number}} meta
 */
export function renderMarkdown(r, meta) {
  const table = rows(r);
  const pass = table.filter((row) => row[3] === '✓').length;
  const s = r.opts.strategies;
  const lines = [
    '# Balance-Bericht (Bot-Test)',
    '',
    `Stand: ${meta.date} · erzeugt mit \`node tools/bot-test.mjs --matches ${r.opts.matches} --lives ${r.opts.lives} `
      + `--seed ${r.opts.seed} --strategies ${s.length === 7 ? 'alle' : s.join(',')}\` (${meta.seconds} s)`,
    '',
    `${r.matches} Matches, ${r.pvpCount} PvP-Angriffe, Ø ${f1(r.antes)} Antes pro Match. `
      + `Zielwerte aus SPEC 13: **${pass}/${table.length} erreicht**.`,
    '',
    '## Zielwerte',
    '',
    '| | Kennzahl | Wert | Ziel |',
    '|---|---|---:|---|',
    ...table.map((row) => `| ${row[3]} | ${row[0]} | ${row[1]} | ${row[2]} |`),
    '',
    '## Siegquote Zeile gegen Spalte (%)',
    '',
    `| | ${s.join(' | ')} |`,
    `|---|${s.map(() => '---:').join('|')}|`,
    ...s.map((a) => `| **${a}** | ${s.map((b) => (a === b ? '–'
      : f1(pct(r.matrix[a][b].wins, r.matrix[a][b].played)))).join(' | ')} |`),
    '',
    '## PvP je Strategie',
    '',
    '| Strategie | Ø % im Angriff | Ø % kassiert als Verteidiger |',
    '|---|---:|---:|',
    ...s.map((a) => `| ${a} | ${f1(r.avgByStrategy[a])} | ${f1(r.conceded[a])} |`),
    '',
    '## PvP nach Ante',
    '',
    '| Ante | Angriffe | Ø % | 3 Sterne | Ø Rathaus | Ø Kampfzeit |',
    '|---:|---:|---:|---:|---:|---:|',
    ...Object.keys(r.byAnte).map(Number).sort((a, b) => a - b).map((a) => {
      const v = r.byAnte[a];
      return `| ${a} | ${v.n} | ${f1(v.percent / v.n)} | ${f1(pct(v.threeStar, v.n))} % | `
        + `${(v.townHall / v.n).toFixed(2)} | ${f1(v.seconds / v.n)} s |`;
    }),
    '',
    `PvP-Runden, in denen beide gleich viele Sterne und Prozent hatten (Entscheid nur über die Zeit): `
      + `**${f1(r.timeDecided)} %**.`,
    '',
    '## Methode',
    '',
    '- Jedes geordnete Strategie-Paar (Seiten getauscht) spielt gleich oft; jedes Match hat einen eigenen Seed.',
    '- Matches laufen komplett über `src/core/match.js` (Tutorial «kurz»): Kobold-Raids und PvP als echte',
    '  Kämpfe mit `runFast`, Bauphasen mit Bau-KI und Layout-KI (`src/core/ai/`).',
    '- Angriffs-KI mit Schwierigkeit 80; sie sieht keine Fallen und keine versteckten Blitztürme.',
    '- Matchdauer = Kämpfe (je Phase der längere) + 2 × 40 s Bauzeit + Sperre + Ergebnis-Anzeige.',
    '- Unentschieden: «PvP-Runden» zählt Runden mit gleichem Ergebnis, «Matches» unentschiedene Matches.',
    '',
  ];
  return lines.join('\n');
}
