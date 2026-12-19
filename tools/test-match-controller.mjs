/**
 * Tests für den Match-Controller (Prompt 17) ohne Grafik: Ein Bot spielt
 * als «Spieler» ein komplettes Einzelspieler-Match gegen die KI. Der Bot
 * benutzt dieselben Wege wie die Szenen: Bau-Aktionen über den Host
 * (actionSink), Kämpfe über setup.onDone. Dazu: Speichern/Fortsetzen,
 * Zwischenkarten, Schwierigkeiten, Konter-Strategie.
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import { Rng } from '../src/core/rng.js';
import { runFast } from '../src/core/battle.js';
import { autoPlace } from '../src/core/village.js';
import { planBuild } from '../src/core/ai/builder.js';
import { planLayout } from '../src/core/ai/layout.js';
import { MatchController } from '../src/ui/match-controller.js';
import { aiBattle, chooseStrategy, counterStrategy, readyDelayTicks } from '../src/ui/match-ai.js';
import { loadMatch, SAVE_KEY } from '../src/ui/match-save.js';

console.log('src/ui Match-Controller – Tests');

/** Speicher wie localStorage. */
function memoryStore() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return /** @type {any} */ ({
    getItem: (/** @type {string} */ k) => m.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => { m.set(k, String(v)); },
    removeItem: (/** @type {string} */ k) => { m.delete(k); },
    saves: 0,
  });
}

/**
 * Bot, der die Szenen ersetzt. Antworten kommen erst im nächsten Schritt
 * (wie im Browser), nie mitten im Aufruf des Controllers.
 * @param {number} seed
 */
function botView(seed) {
  const rng = new Rng(seed);
  /** @type {Array<() => void>} */
  const queue = [];
  const log = { cards: /** @type {string[]} */ ([]), battles: 0, pvp: 0, builds: 0, end: /** @type {any} */ (null), opponents: 0 };
  const view = {
    card(/** @type {any} */ card, /** @type {() => void} */ onDone) {
      log.cards.push(card.title);
      if (!card.hold) queue.push(onDone);
    },
    battle(/** @type {any} */ setup) {
      queue.push(() => {
        log.battles += 1;
        const b = aiBattle(setup.params, setup.params.attackerArmy, 70, rng);
        const result = runFast(b);
        if (setup.pvp) {
          log.pvp += 1;
          // wie die Ergebnis-Karte: braucht den KI-Angriff
          if (setup.pvp.opponent?.result) log.opponents += 1;
        }
        setup.onDone({ result, inputs: b.inputs, info: null });
      });
    },
    build(/** @type {any} */ host) {
      queue.push(() => {
        log.builds += 1;
        const m = host.match;
        if (m.ante === 1 && m.phase === 'buildA' && m.tutorialMode === 'normal') {
          for (const type of ['tutorialPlaceCannon', 'tutorialUpgradeCannon', 'tutorialTrain', 'tutorialTrain', 'tutorialTrain']) {
            assert(host.apply({ type }).ok, type);
          }
        }
        for (const a of planBuild(host.side.village, host.side.army, 'ausgeglichen', rng)) host.apply(a);
        host.apply({ type: 'arrange', positions: planLayout(host.side.village, 'kern', rng) });
        for (const b of host.side.village.buildings) {
          if (b.x !== null) continue;
          const r = autoPlace(host.side.village, b.id);
          if (r.ok) {
            const p = r.village.buildings.find((x) => x.id === b.id);
            host.apply({ type: 'move', id: b.id, x: p.x, y: p.y });
          }
        }
        assert(host.setReady(true).ok, `Spieler bereit (${host.readyCheck().reason ?? ''})`);
      });
    },
    end(/** @type {any} */ s) { log.end = s; },
  };
  /** Ein Schritt: erst eine Antwort des Bots, dann ein Tick. @param {MatchController} c */
  const step = (c) => {
    const f = queue.shift();
    if (f) f();
    c.tick();
  };
  return { view, log, step, queue };
}

/** @param {MatchController} c @param {ReturnType<typeof botView>} bot @param {number} [maxSteps] */
function playToEnd(c, bot, maxSteps = 400000) {
  let n = 0;
  while (!bot.log.end && n < maxSteps) { bot.step(c); n += 1; }
  return n;
}

test('Komplettes Match: Bot als Spieler gegen KI (Mittel, 2 Leben, Tutorial normal)', () => {
  const store = memoryStore();
  const bot = botView(5);
  const c = new MatchController({ view: bot.view, store });
  c.start({ lives: 2, difficulty: 'mittel', tutorial: 'normal', seed: 1234 });
  const steps = playToEnd(c, bot);
  const s = bot.log.end;
  assert(s, `Match nicht fertig nach ${steps} Schritten (Phase ${c.match.phase}, Ante ${c.match.ante})`);
  assert(['win', 'loss', 'draw'].includes(s.outcome), s.outcome);
  assertEqual(s.antes, c.match.ante);
  assert(s.antes >= 2, 'mindestens 2 Antes bei 2 Leben');
  assertEqual(bot.log.pvp, s.antes);
  assertEqual(bot.log.opponents, s.antes);
  assertEqual(bot.log.battles, s.antes * 3);
  assertEqual(bot.log.builds, s.antes * 2);
  assert(s.bestTroop !== '–' && s.longestSeconds > 0, 'Statistik gefüllt');
  assert(bot.log.cards.includes('PvP!') && bot.log.cards.includes('Ante 1') && bot.log.cards.includes('Kobold-Festung'), 'Zwischenkarten');
  assertEqual(store.getItem(SAVE_KEY), null);
  console.log(`    (${s.outcome}, ${s.antes} Antes, Sterne ${s.pvpStars}:${s.aiStars}, beste Truppe ${s.bestTroop}, ${steps} Schritte)`);
});

test('Blutmond-Karte ab Ante 5 und Match mit 5 Leben (Schwer, Tutorial kurz)', () => {
  const bot = botView(9);
  const c = new MatchController({ view: bot.view, store: memoryStore() });
  c.start({ lives: 5, difficulty: 'schwer', tutorial: 'kurz', seed: 77 });
  playToEnd(c, bot);
  assert(bot.log.end, 'fertig');
  if (bot.log.end.antes >= CONFIG.match.bloodMoonFromAnte) assert(bot.log.cards.includes('Blutmond!'), 'Blutmond gezeigt');
  else assert(!bot.log.cards.includes('Blutmond!'), 'kein Blutmond vor Ante 5');
});

test('Speichern nach jeder Phase und Fortsetzen nach «App schliessen»', () => {
  const store = memoryStore();
  const bot = botView(3);
  const c = new MatchController({ view: bot.view, store });
  c.start({ lives: 1, difficulty: 'leicht', tutorial: 'kurz', seed: 42 });
  let n = 0;
  while (!(c.match.phase === 'buildB') && n < 100000) { bot.step(c); n += 1; }
  const saved = loadMatch(store);
  assert(saved, 'Spielstand vorhanden');
  assertEqual(saved.match.phase, 'buildB');
  // «App schliessen»: neuer Controller und neuer Bot, gleicher Speicher
  const bot2 = botView(3);
  const c2 = new MatchController({ view: bot2.view, store });
  c2.resume(loadMatch(store));
  assertEqual(c2.match.phase, 'buildB');
  assertEqual(bot2.queue.length, 1);
  playToEnd(c2, bot2);
  assert(bot2.log.end, 'fortgesetztes Match fertig');
  assertEqual(loadMatch(store), null);
});

test('KI: Bereit nach 10–30 s, Strategie je Schwierigkeit', () => {
  for (let ante = 1; ante <= 20; ante++) {
    const t = readyDelayTicks(5, ante, 'buildA') / CONFIG.battle.ticksPerSecond;
    assert(t >= 10 && t <= 30, `Verzögerung ${t}`);
  }
  const o = { seed: 1, ante: 2, phase: 'buildA', fixed: 'turtle', lastPlayerVillage: null };
  assertEqual(chooseStrategy('mittel', o), 'turtle');
  assertEqual(chooseStrategy('schwer', o), 'ausgeglichen');
  const noAir = { buildings: [{ type: 'kanone', x: 1 }, { type: 'kanone', x: 5 }, { type: 'moerser', x: 9 }] };
  assertEqual(counterStrategy(noAir), 'luft');
  const strong = { buildings: [{ type: 'bogenturm', x: 1 }, { type: 'luftabwehr', x: 2 }, { type: 'kanone', x: 3 },
    { type: 'moerser', x: 4 }, { type: 'bogenturm', x: 5 }] };
  assertEqual(counterStrategy(strong), 'schild_magier');
});

summary();
