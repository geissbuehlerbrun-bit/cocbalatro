/**
 * Tests für die Veröffentlichung: Webseiten-Ordner ohne Doku und Werkzeuge,
 * App-Bilder in den richtigen Grössen, Release-Prüfung grün.
 * Aufruf: npm test
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { buildSite } from './build-site.mjs';
import { appAssets } from './make-app-assets.mjs';
import { CONFIG } from '../src/config.js';

console.log('Veröffentlichung – Tests');

test('build-site: Spiel, Datenschutz, Impressum, Lizenzen – keine Doku, Tests, App', () => {
  const dir = mkdtempSync(`${tmpdir()}/kr-site-`);
  try {
    buildSite(dir);
    for (const f of ['index.html', 'sw.js', 'privacy.html', 'impressum.html', 'legal.css', 'src/main.js',
      'src/ui/menus/credits-scene.js', 'LICENSES/OFL-PressStart2P.txt', '.nojekyll']) assert(existsSync(`${dir}/${f}`), f);
    for (const f of ['docs', 'tools', 'app', 'CLAUDE.md', 'package.json', 'database.rules.json']) assert(!existsSync(`${dir}/${f}`), `${f} darf nicht online`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('App-Bilder: Icon 1024, Splash 2732, Play-Icon 512, Funktionsgrafik 1024×500', () => {
  const size = (/** @type {Buffer} */ png) => [png.readUInt32BE(16), png.readUInt32BE(20)].join('x');
  const a = appAssets();
  assertEqual(size(a['assets/icon-only.png']), '1024x1024');
  assertEqual(size(a['assets/icon-foreground.png']), '1024x1024');
  assertEqual(size(a['assets/splash.png']), '2732x2732');
  assertEqual(size(a['store/play-icon-512.png']), '512x512');
  assertEqual(size(a['store/feature-graphic.png']), '1024x500');
  for (const [f, png] of Object.entries(a)) {
    const path = new URL(`../app/${f}`, import.meta.url);
    assert(existsSync(path) && readFileSync(path).equals(png), `app/${f} neu erzeugen: node tools/make-app-assets.mjs`);
  }
});

test('Release-Prüfung grün (Regeln, Versionen, Seiten)', () => {
  const r = spawnSync(process.execPath, [new URL('./check-release.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assertEqual(r.status, 0, r.stdout);
});

test('Datenschutz nennt Raum-Lebensdauer und keine Werbung/kein Tracking', () => {
  const p = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  assert(p.includes(`${CONFIG.net.roomTtlHours} Stunden`) && p.includes('kein Tracking') && p.includes('no tracking'), 'Text');
  assert(p.includes('europe-west1'), 'Region');
});

summary();
