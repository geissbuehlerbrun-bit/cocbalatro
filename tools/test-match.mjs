/**
 * Tests für Match-Ablauf und Wirtschaft (src/core/match.js, economy.js).
 * Aufruf: npm test
 */
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { CONFIG } from '../src/config.js';
import {
  createMatch, advance, setReady, applyAction, submitRaidResult, submitPvpResult, snapshotForPvp,
  rollKoboldLayouts, pvpLoser,
} from '../src/core/match.js';
import { applyIncome, incomeAfterRaid, lootForKobold, trotzBonus } from '../src/core/economy.js';
import { createStartVillage, placeNew } from '../src/core/village.js';
import { checksum } from '../src/core/hash.js';
import { raidSeconds } from '../src/core/match-phases.js';

console.log('src/core/match.js + economy.js – Tests');

/** @typedef {import('../src/core/match.js').Match} Match */

/**
 * Wirft bei Ablehnung, sonst neuer Zustand.
 * @param {{ok: boolean, reason?: string, match?: any}} r
 * @returns {Match}
 */
function ok(r) {
  if (!r.ok) throw new Error(`abgelehnt: ${r.reason}`);
  return /** @type {Match} */ (r.match);
}

/** Leeres Kampfergebnis (nichts erreicht). @param {number} ticksUsed */
function nothing(ticksUsed) {
  return { stars: 0, percent: 0, ticksUsed, loot: { gold: 0, energy: 0 } };
}

/**
 * Spielt eine Ante mit Dummy-Spielern: tun nichts, Bauphasen laufen über
 * den Timer. pvp = [Ergebnis Seite 0, Ergebnis Seite 1].
 * @param {Match} m
 * @param {[object, object]} pvp
 * @param {object[]} [log] sammelt alle Ereignisse
 * @returns {Match}
 */
function playAnte(m, pvp, log = []) {
  const take = (/** @type {any} */ r) => { log.push(...r.events); return ok(r); };
  for (const raid of ['raidLager', 'buildA', 'raidFestung', 'buildB', 'lock']) {
    assertEqual(m.phase, raid, `Phase in Ante ${m.ante}`);
    if (raid.startsWith('raid')) {
      m = take(submitRaidResult(m, 0, nothing(100)));
      m = take(submitRaidResult(m, 1, nothing(100)));
      m = take(advance(m, m.tick));
    } else {
      m = take(advance(m, /** @type {number} */ (m.phaseEndsAtTick)));
    }
  }
  assertEqual(m.phase, 'pvp', 'Phase vor dem PvP');
  m = take(submitPvpResult(m, 0, pvp[0]));
  m = take(submitPvpResult(m, 1, pvp[1]));
  if (m.phase === 'result') m = take(advance(m, /** @type {number} */ (m.phaseEndsAtTick)));
  return m;
}

const WIN = { stars: 1, percent: 55, ticksUsed: 900 };
const ZERO = { stars: 0, percent: 0, ticksUsed: 900 };

function newMatch(extra = {}) {
  return ok(createMatch({ seed: 42, mode: '1v1', lives: 3, players: [1, 2], ...extra }));
}

test('Neues Match: Startdorf, Startarmee, Ante 1, Raid Kobold-Lager mit 60 s (Tutorial), «kurz» 45 s', () => {
  const m = newMatch();
  assertEqual(m.phase, 'raidLager', 'Phase');
  assertEqual(m.ante, 1, 'Ante');
  assertEqual(m.phaseEndsAtTick, 600, 'Timer (Tutorial «normal»)');
  assertEqual(newMatch({ tutorial: 'kurz' }).phaseEndsAtTick, 450, 'Timer «kurz»');
  assertEqual(m.sides.length, 2, 'Seiten');
  assertEqual(m.sides[0].village.gold, 300, 'Startgold');
  assertEqual(m.sides[1].army.troops.krieger, 10, 'Startarmee');
  assert(/^lager-[1-4]$/.test(m.koboldLayouts.lager), 'Lager-Layout');
  assert(/^festung-[1-4]$/.test(m.koboldLayouts.festung), 'Festungs-Layout');
  assertEqual(JSON.stringify(rollKoboldLayouts(42, 1)), JSON.stringify(m.koboldLayouts), 'Layout aus Seed');
});

test('Dummies mit je 0 Sternen: ab Ante 5 (Blutmond) je 1 Leben weg, Ende in Ante 7 unentschieden', () => {
  const B = CONFIG.match.bloodMoonFromAnte;
  assertEqual(B, 5, 'Blutmond ab Ante');
  let m = newMatch();
  for (let ante = 1; ante <= 7 && m.phase !== 'finished'; ante++) {
    m = playAnte(m, [ZERO, ZERO]);
    const expected = ante < B ? 3 : 3 - (ante - B + 1);
    assertEqual(m.sides[0].lives, expected, `Leben A nach Ante ${ante}`);
    assertEqual(m.sides[1].lives, expected, `Leben B nach Ante ${ante}`);
  }
  assertEqual(m.phase, 'finished', 'Phase');
  assertEqual(m.ante, 7, 'Ende in Ante');
  assertEqual(m.winner, 'draw', 'Sieger');
  assertEqual(m.sides[0].history.length, 7, 'Statistik-Einträge');
  assertEqual(m.sides[0].history[4].outcome, 'draw', 'Ante 5 unentschieden');
});

test('Seite A gewinnt jedes PvP → B nach 3 Antes bei 0 Leben, A gewinnt', () => {
  let m = newMatch();
  for (let i = 0; i < 3; i++) m = playAnte(m, [WIN, ZERO]);
  assertEqual(m.sides[1].lives, 0, 'Leben B');
  assertEqual(m.sides[0].lives, 3, 'Leben A');
  assertEqual(m.phase, 'finished', 'Phase');
  assertEqual(m.winner, 0, 'Sieger');
  assertEqual(m.sides[0].pvpStarsTotal, 3, 'Sterne-Summe A');
  assertEqual(m.sides[0].pvpPercentTotal, 165, 'Prozent-Summe A');
});

test('A, B, B, gleich, A (Blutmond) → A 1 Leben, B 0 Leben, A gewinnt', () => {
  let m = newMatch();
  m = playAnte(m, [WIN, ZERO]);
  m = playAnte(m, [ZERO, WIN]);
  m = playAnte(m, [ZERO, WIN]);
  assertEqual(m.sides[0].lives, 1, 'Leben A nach Ante 3');
  assertEqual(m.sides[1].lives, 2, 'Leben B nach Ante 3');
  m = playAnte(m, [ZERO, ZERO]);
  assertEqual(m.sides[0].lives + m.sides[1].lives, 3, 'Unentschieden vor dem Blutmond kostet nichts');
  m = playAnte(m, [WIN, ZERO]);
  assertEqual(m.sides[0].lives, 1, 'Leben A');
  assertEqual(m.sides[1].lives, 0, 'Leben B');
  assertEqual(m.sides[1].history[4].livesLost, 2, 'Blutmond kostet 2');
  assertEqual(m.winner, 0, 'Sieger');
});

test('Gleichstand-Regeln: Sterne → Prozent → weniger Ticks → unentschieden', () => {
  assertEqual(pvpLoser({ stars: 1, percent: 10, ticksUsed: 9 }, { stars: 2, percent: 0, ticksUsed: 900 }), 0, 'Sterne');
  assertEqual(pvpLoser({ stars: 1, percent: 60, ticksUsed: 9 }, { stars: 1, percent: 61, ticksUsed: 900 }), 0, 'Prozent');
  assertEqual(pvpLoser({ stars: 1, percent: 60, ticksUsed: 500 }, { stars: 1, percent: 60, ticksUsed: 501 }), 1, 'Zeit');
  assertEqual(pvpLoser({ stars: 1, percent: 60, ticksUsed: 500 }, { stars: 1, percent: 60, ticksUsed: 500 }), null, 'Gleich');
});

test('Beide gleichzeitig auf 0: mehr PvP-Sterne, dann mehr Prozent, sonst unentschieden', () => {
  const S = (/** @type {number} */ stars, /** @type {number} */ percent) => ({ stars, percent, ticksUsed: 900 });
  // 2 Leben: A gewinnt Ante 1 (B → 1), B gewinnt Ante 2 (A → 1), Ante 3–5
  // unentschieden; der Blutmond in Ante 5 kostet beide 1 → beide 0.
  let m = newMatch({ lives: 2 });
  for (const pvp of [[S(2, 60), S(0, 10)], [S(0, 10), S(1, 50)], [S(0, 0), S(0, 0)], [S(0, 0), S(0, 0)], [S(1, 50), S(1, 50)]]) {
    m = playAnte(m, /** @type {any} */ (pvp));
  }
  assertEqual(m.sides[0].lives + m.sides[1].lives, 0, 'beide auf 0');
  assertEqual(m.sides[0].pvpStarsTotal, 3, 'Sterne A');
  assertEqual(m.sides[1].pvpStarsTotal, 2, 'Sterne B');
  assertEqual(m.winner, 0, 'mehr Sterne gewinnt');
  // Gleich viele Sterne, B mehr Prozent
  let n = newMatch({ lives: 2 });
  for (const pvp of [[S(1, 60), S(0, 10)], [S(0, 10), S(1, 90)], [S(0, 0), S(0, 0)], [S(0, 0), S(0, 0)], [S(1, 50), S(1, 50)]]) {
    n = playAnte(n, /** @type {any} */ (pvp));
  }
  assertEqual(n.winner, 1, 'mehr Prozent gewinnt');
  // Alles gleich → unentschieden
  let d = newMatch({ lives: 1 });
  for (let i = 0; i < 5; i++) d = playAnte(d, [S(1, 50), S(1, 50)]);
  assertEqual(d.winner, 'draw', 'unentschieden');
});

test('Trotz-Bonus Ante 2 = 300 Gold / 200 Energie und geht an den Verlierer', () => {
  const b = trotzBonus(2);
  assertEqual(b.gold, 300, 'Gold');
  assertEqual(b.energy, 200, 'Energie');
  let m = newMatch();
  m = playAnte(m, [WIN, ZERO]);
  /** @type {any[]} */
  const log = [];
  m = playAnte(m, [WIN, ZERO], log);
  const bonus = log.find((e) => e.type === 'defianceBonus');
  assert(bonus && bonus.sideId === 1 && bonus.gold === 300 && bonus.energy === 200, 'Ereignis Trotz-Bonus');
  assert(!log.some((e) => e.type === 'defianceBonus' && e.sideId === 0), 'Sieger bekommt keinen Bonus');
});

test('Aktion eines Spielers für die falsche Seite wird abgelehnt', () => {
  let m = newMatch();
  m = ok(advance(m, /** @type {number} */ (m.phaseEndsAtTick) + 50)); // Raid-Timeout → Bauphase A
  assertEqual(m.phase, 'buildA', 'Phase');
  const r = applyAction(m, 1, { sideId: 1, type: 'train', troop: 'krieger', count: 1 });
  assert(!r.ok && /Seite/.test(r.reason ?? ''), `Grund: ${r.reason}`);
  const good = applyAction(m, 1, { sideId: 0, type: 'train', troop: 'krieger', count: 1 });
  assert(good.ok, 'eigene Seite geht');
  assertEqual(good.match.sides[0].army.troops.krieger, 11, 'Krieger');
  assertEqual(good.match.sides[0].village.energy, m.sides[0].village.energy - 25, 'Energie');
  assertEqual(m.sides[0].army.troops.krieger, 10, 'alter Zustand unverändert');
});

test('Bauaktion während Raid wird abgelehnt', () => {
  const m = newMatch();
  const r = applyAction(m, 1, { sideId: 0, type: 'placeNew', building: 'kanone', x: 2, y: 2 });
  assert(!r.ok && /Bauphase/.test(r.reason ?? ''), `Grund: ${r.reason}`);
  assert(!setReady(m, 1, true).ok, 'Bereit während Raid');
});

test('Raid-Gutschrift: Beute + Einkommen, Lagergrenze mit Überschuss-Ereignis', () => {
  const m = newMatch();
  const r = submitRaidResult(m, 0, { stars: 2, percent: 70, ticksUsed: 300, loot: { gold: 400, energy: 250 } });
  const v = ok(r).sides[0].village;
  assertEqual(v.gold, 300 + 400 + 100, 'Gold');
  assertEqual(v.energy, 200 + 250 + 75, 'Energie');
  const many = submitRaidResult(m, 1, { stars: 3, percent: 100, ticksUsed: 300, loot: { gold: 99999, energy: 0 } });
  assertEqual(ok(many).sides[1].village.gold, 300 + 400 + 100, 'Beute auf Maximum begrenzt');
  const rich = { ...m, sides: m.sides.map((s, i) => (i === 0 ? { ...s, village: { ...s.village, gold: 900 } } : s)) };
  const over = submitRaidResult(rich, 0, { stars: 1, percent: 50, ticksUsed: 300, loot: { gold: 400, energy: 0 } });
  const ev = over.events.find((e) => e.type === 'storageOverflow');
  assert(ev && ev.lostGold === 400, `Überschuss: ${JSON.stringify(ev)}`);
  assertEqual(ok(over).sides[0].village.gold, 1000, 'gekappt');
  assert(!submitRaidResult(ok(r), 0, nothing(1)).ok, 'doppelte Meldung abgelehnt');
});

test('Wirtschaft: Kobold-Beute pro Ante, Minen, Generatoren, applyIncome', () => {
  assertEqual(JSON.stringify(lootForKobold('lager', 1)), '{"gold":400,"energy":250}', 'Lager A1');
  assertEqual(JSON.stringify(lootForKobold('festung', 1)), '{"gold":700,"energy":400}', 'Festung A1');
  assertEqual(JSON.stringify(lootForKobold('lager', 3)), '{"gold":900,"energy":562}', 'Lager A3 (×2.25, abgerundet)');
  assertEqual(lootForKobold('festung', 9).gold, 3500, 'ab A5 ×5');
  let v = { ...createStartVillage(), gold: 5000 };
  v = /** @type {any} */ (placeNew(v, 'goldmine', 0, 0)).village;
  v = /** @type {any} */ (placeNew(v, 'energiegenerator', 3, 0)).village;
  v = { ...v, buildings: v.buildings.map((b) => (b.type === 'goldmine' ? { ...b, level: 2 } : b)) };
  const inc = incomeAfterRaid(v);
  assertEqual(inc.gold, 100 + 83, 'Gold mit Mine Stufe 2');
  assertEqual(inc.energy, 75 + 60, 'Energie mit Generator');
  const a = applyIncome(createStartVillage(), 800, 700);
  assertEqual(a.village.gold, 1000, 'Gold-Grenze');
  assertEqual(a.lostGold, 100, 'Gold verfällt');
  assertEqual(a.lostEnergy, 100, 'Energie verfällt');
});

test('Tutorial: Bereit erst danach; Kanone, Upgrade und 3 Krieger sind gratis', () => {
  let m = ok(advance(newMatch(), 650));
  assertEqual(m.phase, 'buildA', 'Phase');
  assertEqual(m.phaseEndsAtTick, 650 + 900, 'Bauphase A in Ante 1 = 90 s');
  assert(!setReady(m, 1, true).ok, 'ohne Tutorial nicht bereit');
  const gold = m.sides[0].village.gold;
  const energy = m.sides[0].village.energy;
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialPlaceCannon', x: 2, y: 2 }));
  assert(!applyAction(m, 1, { sideId: 0, type: 'tutorialPlaceCannon', x: 6, y: 2 }).ok, 'Kanone nur einmal');
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialUpgradeCannon' }));
  assert(!applyAction(m, 1, { sideId: 0, type: 'tutorialUpgradeCannon' }).ok, 'Upgrade nur einmal');
  for (let i = 0; i < 3; i++) {
    assert(!setReady(m, 1, true).ok, `vor Krieger ${i + 1} nicht bereit`);
    m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialTrain' }));
    assertEqual(m.sides[0].tutorial.trained, i + 1, 'Zähler Gratis-Truppen');
  }
  assert(!applyAction(m, 1, { sideId: 0, type: 'tutorialTrain' }).ok, 'nur 3 Gratis-Krieger');
  const s = m.sides[0];
  assertEqual(s.village.gold, gold, 'Gold unverändert');
  assertEqual(s.village.energy, energy, 'Energie unverändert');
  assertEqual(s.village.buildings.find((b) => b.type === 'kanone')?.level, 2, 'Kanone Stufe 2');
  assertEqual(s.army.troops.krieger, 13, 'Krieger');
  m = ok(setReady(m, 1, true));
  m = ok(advance(m, m.tick));
  assertEqual(m.phase, 'buildA', 'Gegner noch nicht bereit');
});

test('Tutorial «normal»: erster Lager-Raid 60 s, danach 45 s; «kurz» 45 s', () => {
  const m = newMatch();
  assertEqual(m.phase, 'raidLager', 'Start mit Lager');
  assertEqual(m.phaseEndsAtTick - m.tick, CONFIG.timers.raidLagerTutorial * CONFIG.battle.ticksPerSecond, 'Phase 60 s');
  assertEqual(raidSeconds('lager', 1, 'normal'), CONFIG.timers.raidLagerTutorial, 'Ante 1 normal');
  assertEqual(raidSeconds('lager', 1, 'kurz'), CONFIG.timers.koboldCamp, 'Ante 1 kurz');
  assertEqual(raidSeconds('lager', 2, 'normal'), CONFIG.timers.koboldCamp, 'Ante 2');
  assertEqual(raidSeconds('festung', 1, 'normal'), CONFIG.timers.koboldFortress, 'Festung');
});

test('2vs2: Tutorial-Schritte erledigt der Spieler, der zuerst tippt', () => {
  let m = ok(createMatch({ seed: 9, mode: '2v2', players: [[1, 2], [3, 4]], tutorial: 'normal' }));
  m = ok(advance(m, 650));
  assertEqual(m.phase, 'buildA', 'Phase');
  m = ok(applyAction(m, 2, { sideId: 0, type: 'tutorialPlaceCannon', x: 2, y: 2 }));
  assert(!applyAction(m, 1, { sideId: 0, type: 'tutorialPlaceCannon', x: 6, y: 2 }).ok, 'Mitspieler kann nicht nochmals');
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialUpgradeCannon' }));
  m = ok(applyAction(m, 2, { sideId: 0, type: 'tutorialTrain' }));
  m = ok(applyAction(m, 1, { sideId: 0, type: 'tutorialTrain' }));
  m = ok(applyAction(m, 2, { sideId: 0, type: 'tutorialTrain' }));
  assert(m.sides[0].tutorial.troops, 'Seite 0 fertig');
  assert(!m.sides[1].tutorial.kanone, 'Seite 1 unberührt');
  assert(!applyAction(m, 3, { sideId: 0, type: 'tutorialTrain' }).ok, 'fremde Seite');
});

test('Option «kurz»: Tutorial automatisch; alle bereit → Bauphase endet sofort', () => {
  let m = ok(advance(newMatch({ tutorial: 'kurz' }), 500));
  for (const s of m.sides) {
    assert(s.tutorial.kanone && s.tutorial.upgrade && s.tutorial.troops, `Seite ${s.sideId} Tutorial`);
  }
  m = ok(setReady(m, 1, true));
  m = ok(setReady(m, 2, true));
  m = ok(advance(m, 510));
  assertEqual(m.phase, 'raidFestung', 'Phase');
  assertEqual(m.phaseEndsAtTick, 510 + 600, 'Festung 60 s ab jetzt');
});

test('2vs2: gemeinsames Dorf; alle 4 müssen bereit sein; Inventar blockiert Bereit', () => {
  let m = ok(createMatch({ seed: 7, mode: '2v2', players: [[1, 2], [3, 4]], tutorial: 'kurz' }));
  m = ok(advance(m, 500));
  m = ok(applyAction(m, 2, { sideId: 0, type: 'placeNew', building: 'mauer', x: null, y: null }));
  assert(!setReady(m, 1, true).ok, 'Gebäude im Inventar');
  const wall = m.sides[0].village.buildings.find((b) => b.x === null);
  m = ok(applyAction(m, 1, { sideId: 0, type: 'move', id: wall?.id, x: 0, y: 0 }));
  for (const p of [1, 2, 3]) m = ok(setReady(m, p, true));
  m = ok(advance(m, 600));
  assertEqual(m.phase, 'buildA', '3 von 4 bereit');
  m = ok(setReady(m, 4, true));
  m = ok(advance(m, 601));
  assertEqual(m.phase, 'raidFestung', 'alle 4 bereit');
  assert(!createMatch({ seed: 1, mode: '2v2', players: [1, 2, 3] }).ok, 'falsche Spielerzahl');
});

test('Snapshot in Sperre: eingefroren, vollständig; Bauen in der Sperre abgelehnt', () => {
  let m = ok(advance(newMatch({ tutorial: 'kurz' }), 500));
  m = ok(advance(m, /** @type {number} */ (m.phaseEndsAtTick))); // → Festung
  m = ok(advance(m, /** @type {number} */ (m.phaseEndsAtTick) + 50)); // Timeout → Bauphase B
  assertEqual(m.phase, 'buildB', 'Phase');
  assert(!snapshotForPvp(m, 0).ok, 'noch kein Snapshot');
  m = ok(advance(m, /** @type {number} */ (m.phaseEndsAtTick)));
  assertEqual(m.phase, 'lock', 'Sperre');
  const snap = snapshotForPvp(m, 0);
  assert(snap.ok && Object.isFrozen(snap.village) && Object.isFrozen(snap.village.buildings[0]), 'eingefroren');
  assertEqual(snap.ok && snap.village.buildings.length, m.sides[0].village.buildings.length, 'Gebäude');
  assert(!applyAction(m, 1, { sideId: 0, type: 'train', troop: 'krieger', count: 1 }).ok, 'Bauen in Sperre');
});

test('Timeouts: fehlende Ergebnisse zählen als 0; advance holt mehrere Phasen nach', () => {
  const m = ok(advance(newMatch({ tutorial: 'kurz' }), 100000));
  assert(m.ante > 1, `Ante ${m.ante}`);
  assertEqual(m.sides[0].history[0].outcome, 'draw', 'beide ohne Ergebnis');
  assert(m.sides[0].village.gold > 300, 'Grundeinkommen trotzdem gutgeschrieben');
});

test('Determinismus: gleicher Seed + gleiche Eingaben → gleiche Prüfsumme', () => {
  const run = () => {
    let m = newMatch({ tutorial: 'kurz' });
    m = playAnte(m, [WIN, ZERO]);
    m = playAnte(m, [ZERO, { stars: 2, percent: 80, ticksUsed: 600 }]);
    return checksum(m);
  };
  assertEqual(run(), run(), 'Prüfsumme');
  assert(CONFIG.match.modes.includes('2v2'), 'Modus 2v2 in CONFIG');
});

summary();
