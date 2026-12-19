/**
 * Upgrade-Dialoge: ein Gebäude (Gold / Energie / Gemischt mit
 * Schieberegler, Rathaus nur Gold), eine Mauer-Reihe gemeinsam und «Alle
 * Mauern upgraden» mit Vorschau («12 Mauern auf Stufe 2 für 48 Gold»).
 * Preise kommen aus den reinen Rechenfunktionen; bezahlt wird nur über
 * den actionSink.
 */
import { CONFIG } from '../../config.js';
import { findBuilding } from '../../core/village-base.js';
import { upgradeAllWalls, upgradeCost } from '../../core/village-upgrades.js';
import { upgradeDiff } from '../build-info.js';
import { UI } from '../pixel-ui.js';

/**
 * @typedef {object} UpgradeHost
 * @property {() => import('../../core/village-base.js').Village} village
 * @property {import('../action-sink.js').ActionSink} sink
 * @property {import('./dialog.js').Dialog} dialog
 * @property {(text: string, error?: boolean) => void} toast
 * @property {(ids: number[]) => void} onUpgraded  Funken, neues Aussehen
 */

/**
 * Bezahl-Möglichkeiten für einen Preis.
 * @param {number} price @param {number} gold @param {number} energy @param {boolean} energyAllowed
 */
export function payOptions(price, gold, energy, energyAllowed) {
  const byGold = gold >= price;
  const byEnergy = energyAllowed && energy >= price;
  const mixed = energyAllowed && !byGold && !byEnergy && gold + energy >= price;
  return { byGold, byEnergy, mixed, minGold: Math.max(0, price - energy), maxGold: Math.min(price, gold) };
}

/**
 * Upgrade-Dialog für ein Gebäude.
 * @param {UpgradeHost} host @param {number} id
 */
export function openUpgrade(host, id) {
  const vil = host.village();
  const b = findBuilding(vil, id);
  if (!b) return;
  const quote = upgradeCost(vil, id);
  if (!quote.ok) { host.toast(quote.reason); return; }
  const name = CONFIG.buildings[b.type].name;
  const price = quote.amount;
  const energyAllowed = quote.allowedCurrencies.includes('energy');
  const opt = payOptions(price, vil.gold, vil.energy, energyAllowed);
  /** @param {number} gold @param {number} energy */
  const pay = (gold, energy) => {
    const r = host.sink.apply({ type: 'upgrade', id, gold, energy });
    if (!r.ok) { host.toast(r.reason ?? 'Geht nicht.'); return; }
    host.dialog.close();
    host.onUpgraded([id]);
  };
  const slider = opt.mixed
    ? { min: opt.minGold, max: opt.maxGold, value: opt.maxGold,
      label: (/** @type {number} */ v) => `${v} Gold + ${price - v} Energie` }
    : undefined;
  /** @type {import('./dialog.js').DialogButton[]} */
  const buttons = [
    { label: `Mit Gold zahlen (${price})`, onPress: () => pay(price, 0), disabled: !opt.byGold, fill: UI.goldDark },
  ];
  if (energyAllowed) {
    buttons.push({ label: `Mit Energie zahlen (${price})`, onPress: () => pay(0, price), disabled: !opt.byEnergy,
      fill: UI.energyDark });
  }
  if (slider) {
    buttons.push({ label: 'Gemischt zahlen', row: 1, fill: UI.greenDark,
      onPress: () => pay(slider.value, price - slider.value) });
  }
  const lines = [`Stufe ${b.level} → ${quote.toLevel}`, ...upgradeDiff(b.type, b.level, quote.toLevel)];
  if (!energyAllowed) lines.push('Das Rathaus kostet nur Gold.');
  if (!opt.byGold && !opt.byEnergy && !opt.mixed) lines.push('Zu wenig Gold und Energie.');
  host.dialog.show({ title: `${name} upgraden`, lines, buttons, slider, width: 360, align: 'bottom', dim: false });
}

/**
 * Mauer-Reihe gemeinsam upgraden (eine Währung für alle).
 * @param {UpgradeHost} host @param {number[]} ids
 */
export function openGroupUpgrade(host, ids) {
  const vil = host.village();
  /** @type {Array<{id: number, amount: number}>} */
  const quotes = [];
  for (const id of ids) {
    const q = upgradeCost(vil, id);
    if (q.ok) quotes.push({ id, amount: q.amount });
  }
  if (quotes.length === 0) { host.toast('Diese Mauern sind schon auf der höchsten Stufe.'); return; }
  const total = quotes.reduce((s, q) => s + q.amount, 0);
  /** @param {'gold' | 'energy'} cur */
  const pay = (cur) => {
    let done = 0;
    for (const q of quotes) {
      const r = host.sink.apply({ type: 'upgrade', id: q.id, gold: cur === 'gold' ? q.amount : 0, energy: cur === 'energy' ? q.amount : 0 });
      if (!r.ok) { host.toast(r.reason ?? 'Geht nicht.'); break; }
      done += 1;
    }
    host.dialog.close();
    if (done > 0) host.onUpgraded(quotes.slice(0, done).map((q) => q.id));
  };
  host.dialog.show({
    title: `${quotes.length} Mauern upgraden`,
    lines: [`Zusammen ${total}`, 'Jede Mauer steigt um 1 Stufe.'],
    buttons: [
      { label: `Mit Gold (${total})`, onPress: () => pay('gold'), disabled: vil.gold < total, fill: UI.goldDark },
      { label: `Mit Energie (${total})`, onPress: () => pay('energy'), disabled: vil.energy < total, fill: UI.energyDark },
    ],
    width: 360, align: 'bottom', dim: false,
  });
}

/**
 * Was «Alle Mauern upgraden» mit einer Währung bewirken würde (Simulation).
 * @param {import('../../core/village-base.js').Village} vil @param {'gold' | 'energy'} currency
 * @returns {{count: number, cost: number, text: string}}
 */
export function allWallsPreview(vil, currency) {
  const r = upgradeAllWalls(vil, currency);
  if (!r.ok || r.count === 0) return { count: 0, cost: 0, text: currency === 'gold' ? 'Mit Gold: keine Mauer' : 'Mit Energie: keine Mauer' };
  const cost = currency === 'gold' ? vil.gold - r.village.gold : vil.energy - r.village.energy;
  const before = new Map(vil.buildings.map((b) => [b.id, b.level]));
  const levels = new Set(r.village.buildings.filter((b) => b.type === 'mauer' && b.level !== before.get(b.id)).map((b) => b.level));
  const to = levels.size === 1 ? `auf Stufe ${[...levels][0]}` : 'je +1 Stufe';
  const unit = currency === 'gold' ? 'Gold' : 'Energie';
  return { count: r.count, cost, text: `${r.count} Mauern ${to} für ${cost} ${unit}` };
}

/**
 * «Alle Mauern upgraden» mit Währungswahl.
 * @param {UpgradeHost} host
 */
export function openAllWalls(host) {
  const vil = host.village();
  const g = allWallsPreview(vil, 'gold');
  const e = allWallsPreview(vil, 'energy');
  /** @param {'gold' | 'energy'} currency */
  const pay = (currency) => {
    const before = new Map(host.village().buildings.map((b) => [b.id, b.level]));
    const r = host.sink.apply({ type: 'upgradeAllWalls', currency });
    host.dialog.close();
    if (!r.ok) { host.toast(r.reason ?? 'Geht nicht.'); return; }
    const changed = host.village().buildings.filter((b) => b.type === 'mauer' && b.level !== before.get(b.id)).map((b) => b.id);
    host.onUpgraded(changed);
  };
  host.dialog.show({
    title: 'Alle Mauern upgraden',
    lines: [g.text, e.text],
    buttons: [
      { label: 'Mit Gold', onPress: () => pay('gold'), disabled: g.count === 0, fill: UI.goldDark },
      { label: 'Mit Energie', onPress: () => pay('energy'), disabled: e.count === 0, fill: UI.energyDark },
    ],
    width: 380,
  });
}
