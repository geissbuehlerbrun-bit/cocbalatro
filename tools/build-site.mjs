/**
 * Stellt die fertige Webseite in einem Ordner zusammen (Standard: _site/),
 * für GitHub Pages und für die App-Hülle (app/www). Kein Build-Schritt im
 * eigentlichen Sinn: die Spieldateien werden nur unverändert kopiert, damit
 * keine Tests, Doku oder Werkzeuge mit veröffentlicht werden.
 * Aufruf: node tools/build-site.mjs [zielordner]
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { gameFiles } from './update-sw.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** zusätzlich zu den Spieldateien: Service Worker und Lizenztexte */
const EXTRA = ['sw.js', 'LICENSES'];

/**
 * @param {string} target Zielordner (wird geleert)
 * @returns {number} Anzahl kopierter Einträge
 */
export function buildSite(target) {
  const out = resolve(ROOT, target);
  if (out === resolve(ROOT)) throw new Error('Ziel darf nicht der Projektordner sein');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const files = [...gameFiles(), ...EXTRA];
  for (const f of files) {
    if (!existsSync(ROOT + f)) throw new Error(`${f} fehlt`);
    cpSync(ROOT + f, `${out}/${f}`, { recursive: true });
  }
  // GitHub Pages: keine Jekyll-Verarbeitung (Ordner mit _ bleiben sichtbar)
  writeFileSync(`${out}/.nojekyll`, '');
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2] ?? '_site';
  console.log(`${buildSite(target)} Einträge nach ${target}/ kopiert`);
}
