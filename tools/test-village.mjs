/**
 * Tests für das Dorf-Modell (src/core/village.js) und die Armee
 * (src/core/army.js). Aufruf: npm test
 */
import { test, assert, assertEqual, expectOk, expectFail, summary } from './lib/testing.mjs';
import {
  createStartVillage, validateVillage, canPlace, placeNew, move, upgradeCost, upgrade,
  upgradeAllWalls, storageCap, addResources, allPlaced, autoPlace, buildingStats,
  percentBuildings, serializeVillage, deserializeVillage, limitsFor, countOf,
} from '../src/core/village.js';
import {
  createStartArmy, slotsUsed, slotsMax, train, dismiss, research, researchCost, troopStats, validateArmy,
} from '../src/core/army.js';
import { checksum } from '../src/core/hash.js';

console.log('src/core/village.js + army.js – Tests');

/**
 * Dorf mit beliebig viel Gold/Energie (Lagergrenze wird ignoriert).
 * @param {object} [patch]
 */
function richVillage(patch = {}) {
  return { ...createStartVillage(), gold: 5000, energy: 5000, ...patch };
}

/**
 * Hebt das Rathaus direkt auf eine Stufe (nur für Tests).
 * @param {ReturnType<typeof createStartVillage>} v
 * @param {number} level
 */
function withTownHall(v, level) {
  return {
    ...v,
    townHallLevel: level,
    buildings: v.buildings.map((b) => (b.type === 'rathaus' ? { ...b, level } : { ...b })),
  };
}

test('Startdorf ist gültig und entspricht SPEC 5', () => {
  const v = createStartVillage();
  expectOk(validateVillage(v), 'validateVillage');
  assertEqual(v.townHallLevel, 1, 'Rathaus-Stufe');
  assertEqual(v.gold, 300, 'Gold');
  assertEqual(v.energy, 200, 'Energie');
  assertEqual(countOf(v, 'mauer'), 8, 'Mauern');
  assertEqual(countOf(v, 'kaserne'), 1, 'Kaserne');
  assertEqual(countOf(v, 'armeelager'), 1, 'Armeelager');
  const hall = v.buildings.find((b) => b.type === 'rathaus');
  assert(hall && hall.x === 11 && hall.y === 11, 'Rathaus nicht in der Mitte');
  assert(allPlaced(v), 'nicht alles platziert');
  const army = createStartArmy();
  assertEqual(army.troops.krieger, 10, 'Krieger');
  assertEqual(army.troops.bogenschuetze, 6, 'Bogenschützen');
  expectOk(validateArmy(army, v), 'validateArmy');
});

test('Überlappung wird abgelehnt', () => {
  const v = createStartVillage();
  expectFail(canPlace(v, 'kanone', 12, 12), 'Kanone im Rathaus');
  expectFail(canPlace(v, 'kanone', 8, 14), 'Kanone auf Mauer (9,16)');
  expectFail(canPlace(v, 'kanone', 24, 0), 'Kanone über den Rand');
  expectOk(canPlace(v, 'kanone', 0, 0), 'Kanone in freier Ecke');
});

test('3. Kanone bei RH1 wird abgelehnt', () => {
  let v = richVillage();
  v = expectOk(placeNew(v, 'kanone', 0, 0), '1. Kanone').village;
  v = expectOk(placeNew(v, 'kanone', 4, 0), '2. Kanone').village;
  const reason = expectFail(placeNew(v, 'kanone', 8, 0), '3. Kanone');
  assert(reason.includes('Limit'), `falsche Meldung: ${reason}`);
  assertEqual(limitsFor(1).get('kanone'), 2, 'Limit Kanone RH1');
});

test('Bauen kostet Gold und prüft das Geld', () => {
  const v = createStartVillage();
  const r = expectOk(placeNew(v, 'kanone', 0, 0), 'Kanone');
  assertEqual(r.village.gold, 300 - 120, 'Gold nach Bau');
  expectFail(placeNew({ ...v, gold: 100 }, 'kanone', 0, 0), 'zu wenig Gold');
  assertEqual(v.gold, 300, 'Original verändert');
});

test('Upgrade-Kosten Kanone: St. 2 = 90, St. 3 = 180', () => {
  let v = richVillage();
  const placed = expectOk(placeNew(v, 'kanone', 0, 0), 'Kanone');
  v = placed.village;
  const q2 = expectOk(upgradeCost(v, placed.id), 'Kosten St. 2');
  assertEqual(q2.amount, 90, 'Kosten St. 2');
  assertEqual(q2.allowedCurrencies.join(), 'gold,energy', 'Währungen');
  v = expectOk(upgrade(v, placed.id, 50, 40), 'Upgrade gemischt').village;
  expectFail(upgradeCost(v, placed.id), 'St. 3 bei RH1 (Max = RH + 1)');
  v = withTownHall(v, 2);
  assertEqual(expectOk(upgradeCost(v, placed.id), 'Kosten St. 3').amount, 180, 'Kosten St. 3');
});

test('Upgrade: Summe muss genau stimmen', () => {
  const v = richVillage();
  const placed = expectOk(placeNew(v, 'kanone', 0, 0), 'Kanone');
  expectFail(upgrade(placed.village, placed.id, 80, 0), 'zu wenig bezahlt');
  expectFail(upgrade(placed.village, placed.id, 100, 0), 'zu viel bezahlt');
});

test('Rathaus-Upgrade mit Energie wird abgelehnt', () => {
  const v = richVillage();
  const hall = v.buildings.find((b) => b.type === 'rathaus');
  const q = expectOk(upgradeCost(v, hall.id), 'Rathaus-Kosten');
  assertEqual(q.amount, 400, 'Rathaus St. 2');
  assertEqual(q.allowedCurrencies.join(), 'gold', 'nur Gold');
  expectFail(upgrade(v, hall.id, 0, 400), 'nur Energie');
  expectFail(upgrade(v, hall.id, 300, 100), 'gemischt');
  const r = expectOk(upgrade(v, hall.id, 400, 0), 'mit Gold');
  assertEqual(r.village.townHallLevel, 2, 'townHallLevel');
});

test('Mauer-Upgrade St. 2 kostet 4; «Alle Mauern» schwächste zuerst', () => {
  const v = createStartVillage();
  const wall = v.buildings.find((b) => b.type === 'mauer');
  assertEqual(expectOk(upgradeCost(v, wall.id), 'Mauer').amount, 4, 'Mauer St. 2');
  const r = expectOk(upgradeAllWalls({ ...v, gold: 18 }, 'gold'), 'alle Mauern');
  assertEqual(r.count, 4, 'bezahlbare Mauern mit 18 Gold');
  assertEqual(r.village.gold, 2, 'Restgold');
  const upgraded = r.village.buildings.filter((b) => b.type === 'mauer' && b.level === 2).map((b) => b.id);
  const lowestIds = v.buildings.filter((b) => b.type === 'mauer').map((b) => b.id).slice(0, 4);
  assertEqual(upgraded.join(), lowestIds.join(), 'Reihenfolge nach ID');
  const r2 = expectOk(upgradeAllWalls(r.village, 'energy'), 'mit Energie');
  assertEqual(r2.count, 4, 'restliche Mauern mit Energie');
  assertEqual(r2.village.energy, 200 - 16, 'Energie');
});

test('Lagergrenze schneidet Überschuss ab', () => {
  const v = createStartVillage();
  assertEqual(storageCap(v).gold, 1000, 'Basis Gold');
  assertEqual(storageCap(v).energy, 800, 'Basis Energie');
  const r = addResources(v, 900, 50);
  assertEqual(r.village.gold, 1000, 'Gold gekappt');
  assertEqual(r.lostGold, 200, 'verlorenes Gold');
  assertEqual(r.village.energy, 250, 'Energie');
  assertEqual(r.lostEnergy, 0, 'keine verlorene Energie');
  const withLager = expectOk(placeNew(v, 'goldlager', 0, 0), 'Goldlager').village;
  assertEqual(storageCap(withLager).gold, 2000, 'mit Goldlager');
});

test('Kaserne St. 1 kann keinen Magier ausbilden', () => {
  const v = richVillage();
  const reason = expectFail(train(v, { troops: {} }, 'magier', 1), 'Magier');
  assert(reason.includes('Kaserne'), `falsche Meldung: ${reason}`);
  const r = expectOk(train(v, { troops: {} }, 'krieger', 3), 'Krieger');
  assertEqual(r.army.troops.krieger, 3, 'Krieger');
  assertEqual(r.village.energy, 5000 - 75, 'Energie');
});

test('Armeelager St. 1 erlaubt 20 Plätze', () => {
  const v = richVillage();
  assertEqual(slotsMax(v), 20, 'Plätze');
  const army = createStartArmy();
  assertEqual(slotsUsed(army), 16, 'Startarmee');
  expectOk(train(v, army, 'krieger', 4), '4 Krieger passen');
  expectFail(train(v, army, 'krieger', 5), '5 Krieger passen nicht');
  const r = expectOk(dismiss(army, 'krieger', 10), 'zurückgeben');
  assertEqual(r.army.troops.krieger, undefined, 'Krieger weg');
  assertEqual(slotsUsed(r.army), 6, 'Plätze nach Rückgabe');
});

test('Forschung braucht Labor und Energie', () => {
  let v = richVillage();
  expectFail(researchCost(v, 'krieger'), 'ohne Labor');
  v = withTownHall(v, 2);
  v = expectOk(placeNew(v, 'labor', 0, 0), 'Labor bauen').village;
  expectFail(researchCost(v, 'krieger'), 'Labor St. 1 → Forschung St. 2 nicht möglich');
  const lab = v.buildings.find((b) => b.type === 'labor');
  v = expectOk(upgrade(v, lab.id, 300, 0), 'Labor St. 2').village;
  assertEqual(expectOk(researchCost(v, 'krieger'), 'Kosten').amount, 100, 'Forschung St. 2');
  v = expectOk(research(v, 'krieger'), 'erforschen').village;
  assertEqual(v.research.krieger, 2, 'Stufe');
  assertEqual(troopStats('krieger', 2).hp100, 13800, 'Krieger-HP St. 2 (+15 %)');
});

test('Gebäudewerte mit Stufen (buildingStats)', () => {
  const k1 = buildingStats('kanone', 1);
  const k5 = buildingStats('kanone', 5);
  assertEqual(k1.hp100, 57000, 'Kanone HP St. 1');
  assertEqual(k5.hp100, 102600, 'Kanone HP St. 5');
  assertEqual(k1.dmgPerHit100, 4320, 'Kanone Schaden St. 1');
  assertEqual(k1.rangeFP, 7000, 'Reichweite');
  assertEqual(buildingStats('mauer', 3).hp100, 43000, 'Mauer St. 3');
  assertEqual(buildingStats('rathaus', 2).hp100, 190000, 'Rathaus St. 2');
  assertEqual(buildingStats('moerser', 1).minRangeFP, 4000, 'Mörser Mindestreichweite');
  const v = createStartVillage();
  assertEqual(percentBuildings(v).length, 3, 'Prozent-Gebäude im Startdorf');
});

test('Verschieben, Inventar und autoPlace', () => {
  let v = richVillage();
  const hall = v.buildings.find((b) => b.type === 'rathaus');
  expectFail(move(v, hall.id, 6, 11), 'Rathaus auf die Kaserne');
  const moved = expectOk(move(v, hall.id, 18, 18), 'Rathaus verschieben').village;
  assertEqual(moved.gold, v.gold, 'Verschieben ist gratis');
  const inv = expectOk(placeNew(createStartVillage(), 'kanone', null, null), 'Kanone ins Inventar');
  assert(!allPlaced(inv.village), 'Inventar zählt als platziert');
  const a = expectOk(autoPlace(inv.village, inv.id), 'autoPlace').village;
  const b = expectOk(autoPlace(inv.village, inv.id), 'autoPlace 2').village;
  assert(allPlaced(a), 'nach autoPlace nicht platziert');
  assertEqual(checksum(a), checksum(b), 'autoPlace nicht deterministisch');
  expectOk(validateVillage(a), 'Dorf nach autoPlace');
  const cannon = a.buildings.find((x) => x.id === inv.id);
  const dist = Math.max(Math.abs(cannon.x + 1.5 - 13), Math.abs(cannon.y + 1.5 - 13));
  assert(dist <= 4, `Kanone nicht neben dem Rathaus (${cannon.x},${cannon.y})`);
});

test('Funktionen verändern das Original nie', () => {
  const v = richVillage();
  const before = checksum(v);
  placeNew(v, 'kanone', 0, 0);
  upgradeAllWalls(v, 'gold');
  addResources(v, 100, 100);
  train(v, createStartArmy(), 'krieger', 1);
  assertEqual(checksum(v), before, 'Dorf wurde verändert');
});

test('Serialisierung und validateVillage', () => {
  const v = expectOk(placeNew(createStartVillage(), 'kanone', 0, 0), 'Kanone').village;
  const text = serializeVillage(v);
  const back = expectOk(deserializeVillage(text), 'deserialize').village;
  assertEqual(checksum(back), checksum(v), 'Rundreise');
  expectFail(deserializeVillage('{kaputt'), 'kaputtes JSON');
  expectFail(deserializeVillage(text.replace('"version":1', '"version":2')), 'falsche Version');
  const overlap = { ...v, buildings: v.buildings.map((b) => (b.type === 'kanone' ? { ...b, x: 11, y: 11 } : b)) };
  expectFail(validateVillage(overlap), 'Überlappung');
  const tooHigh = { ...v, buildings: v.buildings.map((b) => (b.type === 'kanone' ? { ...b, level: 3 } : b)) };
  expectFail(validateVillage(tooHigh), 'Stufe über RH + 1');
  expectFail(validateVillage({ ...v, gold: 5000 }), 'über Lagergrenze');
  expectFail(validateVillage({ ...v, gold: 1.5 }), 'Kommazahl');
  expectFail(validateArmy({ troops: { magier: 1 } }, v), 'Magier nicht freigeschaltet');
});

summary();
