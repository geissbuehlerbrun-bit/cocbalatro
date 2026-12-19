/**
 * Texte und Werte für die Bauphase: Info-Zeile pro Gebäude, Werte einer
 * Stufe, Unterschied zur nächsten Stufe, Truppen-Steckbrief mit Konter.
 * Liest nur CONFIG und die reinen Rechenfunktionen aus src/core.
 */
import { CONFIG } from '../config.js';
import { buildingStats } from '../core/village-stats.js';
import { troopStats } from '../core/army.js';

const TPS = CONFIG.battle.ticksPerSecond;

/** Kategorien als Reiter im Shop (Reihenfolge = Anzeige). */
export const SHOP_TABS = Object.freeze([
  { id: 'defense', label: 'Verteidigung' },
  { id: 'trap', label: 'Fallen' },
  { id: 'wall', label: 'Mauern' },
  { id: 'economy', label: 'Wirtschaft' },
  { id: 'main', label: 'Haupt' },
]);

/** Bewegt sich mit dem Spieler, gehört nicht in Kobold-Dörfer. @param {string} type */
export function playerBuilding(type) {
  const d = CONFIG.buildings[type];
  return !d.kobold && (CONFIG.limits[type] ?? [0])[4] > 0;
}

/**
 * Kurze Info-Zeile für die Shop-Karte.
 * @param {string} type
 * @returns {string}
 */
export function infoLine(type) {
  const d = CONFIG.buildings[type];
  if (d.category === 'defense') {
    const hits = d.hitsGround && d.hitsAir ? 'Boden und Luft' : d.hitsAir ? 'nur Luft' : 'Boden';
    const range = d.minRange ? `${d.minRange} bis ${d.range}` : `${d.range}`;
    let extra = '';
    if (d.splashRadius) extra = ', Flächenschaden';
    if (d.coneDeg) extra = `, Kegel ${d.coneDeg}°`;
    if (d.hidden) extra = ', unsichtbar';
    return `Trifft ${hits}, Reichweite ${range}${extra}`;
  }
  switch (type) {
    case 'mauer': return `${d.hp} HP, blockiert den Weg`;
    case 'bombe': return `${d.damage} Schaden in r ${d.splashRadius}, nur Boden`;
    case 'federfalle': return `Wirft Bodentruppen weg (bis ${d.maxSlotsRemoved} Plätze)`;
    case 'luftmine': return `${d.damage} Schaden an einer Lufttruppe`;
    case 'goldmine': return `+${d.producesGold} Gold pro Raid`;
    case 'energiegenerator': return `+${d.producesEnergy} Energie pro Raid`;
    case 'goldlager': return `+${d.storesGold} Lagergrenze Gold`;
    case 'energiespeicher': return `+${d.storesEnergy} Lagergrenze Energie`;
    case 'rathaus': return 'Bestimmt, was du bauen darfst';
    case 'kaserne': return 'Schaltet neue Truppen frei';
    case 'armeelager': return `${d.capacity} Plätze, +${d.capacityPerLevel} pro Stufe`;
    case 'labor': return 'Truppen erforschen';
    default: return '';
  }
}

/**
 * Werte eines Gebäudes auf einer Stufe (für Info-Leiste und Upgrade).
 * @param {string} type
 * @param {number} level
 * @returns {Array<{label: string, value: number, unit?: string}>}
 */
export function buildingValues(type, level) {
  const d = CONFIG.buildings[type];
  const s = buildingStats(type, level);
  /** @type {Array<{label: string, value: number, unit?: string}>} */
  const out = [];
  if (d.category !== 'trap') out.push({ label: 'HP', value: Math.round(s.hp100 / 100) });
  if (d.category === 'defense') {
    out.push({ label: 'Schaden', value: Math.round((s.dmgPerHit100 * TPS) / s.attackIntervalTicks / 100), unit: '/s' });
    out.push({ label: 'Reichweite', value: d.range });
  }
  if (d.damage) out.push({ label: 'Schaden', value: Math.round(s.trapDamage100 / 100) });
  if (type === 'goldmine') out.push({ label: 'Gold/Raid', value: d.producesGold + d.producesGoldPerLevel * (level - 1) });
  if (type === 'energiegenerator') {
    out.push({ label: 'Energie/Raid', value: d.producesEnergy + d.producesEnergyPerLevel * (level - 1) });
  }
  if (type === 'goldlager') out.push({ label: 'Lager', value: d.storesGold + d.storesGoldPerLevel * (level - 1) });
  if (type === 'energiespeicher') out.push({ label: 'Lager', value: d.storesEnergy + d.storesEnergyPerLevel * (level - 1) });
  if (type === 'armeelager') out.push({ label: 'Plätze', value: d.capacity + d.capacityPerLevel * (level - 1) });
  return out;
}

/**
 * Unterschiede zwischen zwei Stufen, z. B. «Schaden 54 → 64».
 * @param {string} type @param {number} from @param {number} to
 * @returns {string[]}
 */
export function upgradeDiff(type, from, to) {
  const a = buildingValues(type, from);
  const b = buildingValues(type, to);
  /** @type {string[]} */
  const lines = [];
  a.forEach((v, i) => { if (b[i] && b[i].value !== v.value) lines.push(`${v.label} ${v.value} → ${b[i].value}`); });
  if (type === 'rathaus') lines.push('Neue Gebäude und höhere Stufen');
  if (type === 'kaserne') {
    const unlock = CONFIG.kaserneUnlocks[to];
    if (unlock) lines.push(`Neu: ${unlock.map((t) => CONFIG.troops[t].name).join(', ')}`);
  }
  if (type === 'labor') lines.push(`Forschung bis Stufe ${to}`);
  return lines;
}

/**
 * Werte einer Truppe auf einer Forschungsstufe.
 * @param {string} type @param {number} level
 */
export function troopValues(type, level) {
  const t = CONFIG.troops[type];
  const s = troopStats(type, level);
  const dps = s.dmgPerHit100 ? Math.round((s.dmgPerHit100 * TPS) / t.attackInterval / 100) : 0;
  const heal = s.healPerPulse100 ? Math.round((s.healPerPulse100 * TPS) / t.attackInterval / 100) : 0;
  return { hp: Math.round(s.hp100 / 100), dps, heal, range: t.range, speed: t.speed };
}

const TARGET_TEXT = Object.freeze({
  any: 'nächstes Gebäude', defense: 'nur Verteidigungen', resource: 'Ressourcengebäude', wall: 'Mauern',
  follow: 'folgt Bodentruppen',
});

/** Konter in einem Satz (Spieltipps, keine Zahlen). */
const COUNTERS = Object.freeze({
  krieger: 'Mörser und Flammenwerfer räumen Gruppen weg.',
  bogenschuetze: 'Schwach gegen Mörser und Bomben, weil wenig HP.',
  pluenderer: 'Verteidigungen nahe den Lagern stoppen sie schnell.',
  sprengmeister: 'Bogentürme und Bomben erwischen sie vor der Mauer.',
  schildtraeger: 'Viele schwache Mauerreihen halten ihn lange auf.',
  katapult: 'Die Ballista mit grosser Reichweite erreicht ihn hinten.',
  magier: 'Bomben und Kanonen treffen ihn, bevor er feuert.',
  bombenballon: 'Luftabwehr und Luftminen holen ihn vom Himmel.',
  heiler: 'Luftabwehr zielt zuerst auf ihn.',
  greif: 'Luftabwehr und Bogentürme zusammen schaffen ihn.',
  steingolem: 'Langsam: Fallen und viel Schaden auf einen Punkt.',
});

/**
 * Steckbrief für den Info-Knopf.
 * @param {string} type @param {number} level
 * @returns {string[]}
 */
export function troopInfo(type, level) {
  const t = CONFIG.troops[type];
  const v = troopValues(type, level);
  const power = t.healPerSecond ? `heilt ${v.heal}/s` : t.oneShot ? `einmalig ${t.wallDamage} an Mauern` : `Schaden ${v.dps}/s`;
  return [
    `${t.name} · Stufe ${level}${t.air ? ' · Luft' : ''}`,
    `HP ${v.hp} · ${power} · Reichweite ${t.range}`,
    `Ziel: ${TARGET_TEXT[/** @type {keyof typeof TARGET_TEXT} */ (t.target)]}`,
    `Konter: ${COUNTERS[/** @type {keyof typeof COUNTERS} */ (type)] ?? '–'}`,
  ];
}

/** Ausbildbare Truppen in Kasernen-Reihenfolge. */
export function trainableTroops() {
  return Object.keys(CONFIG.troops).filter((t) => CONFIG.troops[t].trainable)
    .sort((a, b) => CONFIG.troops[a].kaserneLevel - CONFIG.troops[b].kaserneLevel);
}
