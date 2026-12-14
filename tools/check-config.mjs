/**
 * Prüft src/config.js auf Vollständigkeit und Plausibilität.
 * Aufruf: npm run check
 */
import { CONFIG } from '../src/config.js';

const TROOP_FIELDS = [
  'id', 'name', 'slots', 'hp', 'dps', 'attackInterval', 'range', 'speed',
  'target', 'air', 'splashRadius', 'cost', 'kaserneLevel',
];
const BUILDING_FIELDS = [
  'id', 'name', 'size', 'hp', 'dps', 'attackInterval', 'range', 'minRange',
  'hitsGround', 'hitsAir', 'splashRadius', 'coneDeg', 'hidden', 'revealRange',
  'cost', 'maxLevel', 'category', 'countsForPercent',
];
const TROOP_TARGETS = ['any', 'defense', 'resource', 'wall', 'follow'];
const CATEGORIES = ['defense', 'trap', 'wall', 'main', 'economy', 'other'];

/** @type {string[]} */
const errors = [];

/**
 * Prüft, ob alle Pflichtfelder vorhanden sind und die id zum Schlüssel passt.
 * @param {string} kind
 * @param {Record<string, object>} entries
 * @param {string[]} fields
 */
function checkRequired(kind, entries, fields) {
  for (const [key, entry] of Object.entries(entries)) {
    for (const field of fields) {
      if (!(field in entry)) errors.push(`${kind} «${key}»: Feld «${field}» fehlt`);
    }
    if (entry.id !== key) errors.push(`${kind} «${key}»: id «${entry.id}» passt nicht zum Schlüssel`);
  }
}

/**
 * Sucht rekursiv nach negativen oder ungültigen Zahlen.
 * @param {unknown} value
 * @param {string} path
 */
function checkNumbers(value, path) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) errors.push(`${path}: keine gültige Zahl`);
    else if (value < 0) errors.push(`${path}: negative Zahl ${value}`);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) checkNumbers(child, `${path}.${key}`);
  }
}

checkRequired('Truppe', CONFIG.troops, TROOP_FIELDS);
checkRequired('Gebäude', CONFIG.buildings, BUILDING_FIELDS);

for (const t of Object.values(CONFIG.troops)) {
  if (!TROOP_TARGETS.includes(t.target)) errors.push(`Truppe «${t.id}»: unbekanntes Ziel «${t.target}»`);
  if (!Number.isInteger(t.attackInterval)) errors.push(`Truppe «${t.id}»: attackInterval muss ganze Ticks sein`);
  if (t.splitInto && !CONFIG.troops[t.splitInto.troop]) {
    errors.push(`Truppe «${t.id}»: splitInto verweist auf unbekannte Truppe «${t.splitInto.troop}»`);
  }
}

for (const b of Object.values(CONFIG.buildings)) {
  if (!CATEGORIES.includes(b.category)) errors.push(`Gebäude «${b.id}»: unbekannte Kategorie «${b.category}»`);
  if (!Number.isInteger(b.attackInterval)) errors.push(`Gebäude «${b.id}»: attackInterval muss ganze Ticks sein`);
  if (!(b.id in CONFIG.limits)) errors.push(`Gebäude «${b.id}»: kein Eintrag in CONFIG.limits`);
}

for (const [id, values] of Object.entries(CONFIG.limits)) {
  if (!CONFIG.buildings[id]) errors.push(`Limit «${id}»: unbekanntes Gebäude`);
  if (!Array.isArray(values) || values.length !== 5) errors.push(`Limit «${id}»: braucht genau 5 Werte`);
}

for (const [level, ids] of Object.entries(CONFIG.kaserneUnlocks)) {
  for (const id of ids) {
    if (!CONFIG.troops[id]) errors.push(`Kaserne St. ${level}: unbekannte Truppe «${id}»`);
  }
}

checkNumbers(CONFIG, 'CONFIG');

if (!Object.isFrozen(CONFIG) || !Object.isFrozen(CONFIG.troops.krieger)) {
  errors.push('CONFIG ist nicht tief eingefroren');
}

if (errors.length === 0) {
  console.log('OK');
} else {
  console.log(`${errors.length} Fehler:`);
  for (const e of errors) console.log(` - ${e}`);
  process.exitCode = 1;
}
