/**
 * Tests für Handy und PWA (Prompt 25): sw.js aktuell, Manifest mit Icons,
 * Icons als echte PNG, Tippflächen mind. 44 pt, Bild-Drosselung.
 * Aufruf: npm test
 */
import { readFileSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { test, assert, assertEqual, summary } from './lib/testing.mjs';
import { swSource, gameFiles } from './update-sw.mjs';
import { iconPng } from './make-icons.mjs';
import { Button } from '../src/ui/button.js';
import { frameCap } from '../src/ui/device.js';
import { minTouch } from '../src/ui/pixel-ui.js';
import { CONFIG } from '../src/config.js';

console.log('Handy und PWA – Tests');

const ROOT = new URL('..', import.meta.url);
const read = (/** @type {string} */ f) => readFileSync(new URL(f, ROOT));

test('sw.js ist aktuell (sonst: node tools/update-sw.mjs)', () => {
  assert(read('sw.js').toString() === swSource(), 'sw.js veraltet');
});

test('Service Worker cacht alle Spieldateien, die es gibt', () => {
  const files = gameFiles();
  for (const f of ['index.html', 'styles.css', 'manifest.webmanifest', 'src/main.js', 'data/kobold-layouts.js',
    'assets/fonts/press-start-2p-latin.woff2', 'assets/fonts/fredoka-600-latin.woff2', 'icons/icon-192.png', 'icons/icon-512.png']) {
    assert(files.includes(f), f);
  }
  for (const f of files) assert(existsSync(new URL(f, ROOT)), `${f} fehlt`);
  assert(!files.some((f) => f.endsWith('.md')), 'keine Doku im Cache');
});

test('Manifest: Name, Querformat, Vollbild, Icons 192/512', () => {
  const m = JSON.parse(read('manifest.webmanifest').toString());
  assertEqual(m.name, 'Kobold-Raid');
  assertEqual(m.orientation, 'landscape');
  assertEqual(m.display, 'fullscreen');
  const sizes = m.icons.map((/** @type {any} */ i) => i.sizes);
  assert(sizes.includes('192x192') && sizes.includes('512x512'), sizes.join());
  for (const i of m.icons) assert(existsSync(new URL(i.src, ROOT)), i.src);
});

test('Icons sind PNG in der richtigen Grösse und aktuell (tools/make-icons.mjs)', () => {
  for (const size of [192, 512]) {
    const png = read(`icons/icon-${size}.png`);
    assertEqual(png.subarray(1, 4).toString(), 'PNG');
    assertEqual(png.readUInt32BE(16), size);
    assertEqual(png.readUInt32BE(20), size);
    assert(png.equals(iconPng(size)), `icon-${size}.png neu erzeugen`);
  }
  // Ecke = Hintergrund, Mitte = farbig (Bild ist nicht leer)
  const png = iconPng(32 * 2);
  const idat = png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8);
  const raw = inflateSync(idat);
  const row = 64 * 4 + 1;
  const px = (/** @type {number} */ x, /** @type {number} */ y) => [...raw.subarray(y * row + 1 + x * 4, y * row + 5 + x * 4)];
  assert(px(0, 0).join() !== px(32, 34).join(), 'Mitte anders als Ecke');
});

test('Tippfläche: kleine Knöpfe reagieren auf 44 pt, Nachbarn behalten ihre Fläche', () => {
  const view = { scale: 1.1 };
  Button.minHit = minTouch(view);
  assertEqual(Button.minHit, Math.ceil(CONFIG.battleUi.minTouchPt / 1.1));
  const a = new Button('A', () => {});
  const b = new Button('B', () => {});
  a.place(100, 100, 20, 20); // gezeichnet 90..110
  b.place(124, 100, 20, 20); // gezeichnet 114..134
  Button.drawn = [a, b];
  assert(a.contains(100, 100 - Button.minHit / 2 + 1), 'oben vergrössert');
  assert(!a.contains(100, 100 - Button.minHit / 2 - 2), 'nicht grösser als nötig');
  assert(a.contains(112, 100), 'Lücke zwischen den Knöpfen gehört dem näheren Rand');
  assert(!a.contains(116, 100), 'Fläche von B bleibt B');
  assert(b.contains(116, 100));
  Button.minHit = 0;
  Button.drawn = [];
  assert(!a.contains(100, 85), 'ohne Mindestgrösse wie gezeichnet');
});

test('Drosselung: Sparsam 30, ruhige Bauphase 30, sonst frei', () => {
  const P = CONFIG.performance;
  assertEqual(frameCap(0, 'battle', 99999, false), 0);
  assertEqual(frameCap(30, 'battle', 0, false), 30);
  assertEqual(frameCap(0, 'build', 0, false), 0, 'Eingabe gerade eben');
  assertEqual(frameCap(0, 'build', P.idleAfterMs + 1, true), 0, 'Kamera gleitet noch');
  assertEqual(frameCap(0, 'build', P.idleAfterMs + 1, false), P.idleFps);
  assertEqual(frameCap(30, 'build', P.idleAfterMs + 1, false), Math.min(30, P.idleFps));
});

test('index.html: kein Pull-to-Refresh, Safe-Area, Manifest und Icons verlinkt', () => {
  const css = read('styles.css').toString();
  assert(/overscroll-behavior:\s*none/.test(css), 'overscroll-behavior');
  assert(css.includes('safe-area-inset-bottom') && css.includes('safe-area-inset-left'), 'safe-area');
  const html = read('index.html').toString();
  assert(html.includes('viewport-fit=cover') && html.includes('manifest.webmanifest') && html.includes('apple-touch-icon'));
});

summary();
