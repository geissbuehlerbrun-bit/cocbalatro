/**
 * Prüfungen vor einer Veröffentlichung (läuft auch in der GitHub Action):
 * 1) Firebase-Regeln: nirgends offenes Lesen/Schreiben, alles nur mit
 *    Anmeldung (auth != null), Wurzel gesperrt.
 * 2) Versionsnummern stimmen überein (CONFIG.net.gameVersion, package.json,
 *    app/package.json, Android versionName, iOS MARKETING_VERSION).
 * 3) Datenschutz, Impressum und Lizenzen sind da; die Datenschutzerklärung
 *    nennt dieselbe Raum-Lebensdauer wie CONFIG.
 * Aufruf: npm run release-check
 */
import { existsSync, readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';

const ROOT = new URL('..', import.meta.url);
const read = (/** @type {string} */ f) => readFileSync(new URL(f, ROOT), 'utf8');
/** @type {string[]} */
const errors = [];

// 1) Regeln
const rules = JSON.parse(read('database.rules.json')).rules;
if (rules['.read'] !== false || rules['.write'] !== false) errors.push('Regeln: Wurzel muss .read/.write = false haben');
let count = 0;
/** @param {any} node @param {string} path */
function walk(node, path) {
  for (const [key, value] of Object.entries(node)) {
    if (key === '.read' || key === '.write') {
      count++;
      const ok = value === false || (typeof value === 'string' && (value === 'auth != null' || value.startsWith('auth != null &&')));
      if (!ok) errors.push(`Regeln: ${path}/${key} erlaubt Zugriff ohne Anmeldung: ${String(value).slice(0, 60)}`);
    } else if (value && typeof value === 'object') walk(value, `${path}/${key}`);
  }
}
walk(rules, '');

// 2) Versionen
const version = CONFIG.net.gameVersion;
const pkg = JSON.parse(read('package.json')).version;
if (pkg !== version) errors.push(`package.json version ${pkg} ≠ CONFIG.net.gameVersion ${version}`);
if (existsSync(new URL('app/package.json', ROOT))) {
  const app = JSON.parse(read('app/package.json')).version;
  if (app !== version) errors.push(`app/package.json version ${app} ≠ ${version}`);
}
/** native Projekte: [Datei, Muster mit der Version in Gruppe 1] */
const NATIVE = [
  ['app/android/app/build.gradle', /versionName "([^"]+)"/],
  ['app/ios/App/App.xcodeproj/project.pbxproj', /MARKETING_VERSION = ([^;]+);/],
];
for (const [file, re] of /** @type {[string, RegExp][]} */ (NATIVE)) {
  if (!existsSync(new URL(file, ROOT))) continue;
  const found = read(file).match(re)?.[1];
  if (found !== version) errors.push(`${file}: Version ${found} ≠ ${version}`);
}

// 3) Seiten und Lizenzen
for (const f of ['privacy.html', 'impressum.html', 'LICENSES/OFL-PressStart2P.txt', 'LICENSES/OFL-Fredoka.txt', 'LICENSES/Apache-2.0-Firebase.txt', 'LICENSES/README.md']) {
  if (!existsSync(new URL(f, ROOT))) errors.push(`${f} fehlt`);
}
if (existsSync(new URL('privacy.html', ROOT))) {
  const p = read('privacy.html');
  if (!p.includes(`${CONFIG.net.roomTtlHours} Stunden`) || !p.includes(`${CONFIG.net.roomTtlHours} hours`)) {
    errors.push(`privacy.html nennt nicht «${CONFIG.net.roomTtlHours} Stunden» / «hours»`);
  }
}

if (errors.length) {
  console.log(`Release-Prüfung FEHLGESCHLAGEN:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`Release-Prüfung OK: ${count} Regeln mit Anmeldung, Version ${version}, Datenschutz/Impressum/Lizenzen vorhanden.`);
}
