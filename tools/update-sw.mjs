/**
 * Schreibt sw.js neu (Prompt 25): Liste aller Spieldateien und eine Version
 * aus dem Inhalt aller Dateien. Ändert sich irgendeine Datei, ändert sich
 * die Version → der Browser findet einen neuen Service Worker → das Spiel
 * zeigt «Update verfügbar – neu laden».
 * Aufruf: node tools/update-sw.mjs  (npm test prüft, dass sw.js aktuell ist)
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** Ordner und Einzeldateien, die das Spiel im Browser lädt. */
const DIRS = ['src', 'data', 'assets', 'icons'];
const FILES = ['index.html', 'styles.css', 'manifest.webmanifest', 'privacy.html', 'impressum.html', 'legal.css'];
const SKIP = /(^|\/)\.|\.md$|LICENSE/;

/** @param {string} dir relativ @returns {string[]} */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(ROOT + dir).sort()) {
    const rel = `${dir}/${name}`;
    if (SKIP.test(rel)) continue;
    if (statSync(ROOT + rel).isDirectory()) out.push(...walk(rel));
    else out.push(rel);
  }
  return out;
}

/** @returns {string[]} alle zu cachenden Dateien (relativ, sortiert) */
export function gameFiles() {
  return [...FILES, ...DIRS.flatMap(walk)];
}

/** @returns {string} Inhalt von sw.js */
export function swSource() {
  const files = gameFiles();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(ROOT + f));
  const version = hash.digest('hex').slice(0, 12);
  const template = readFileSync(ROOT + 'tools/sw-template.js', 'utf8');
  return template
    .replace('__VERSION__', version)
    .replace('/* __FILES__ */ []', JSON.stringify(['./', ...files], null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(ROOT + 'sw.js', swSource());
  console.log(`sw.js geschrieben (${gameFiles().length} Dateien)`);
}
