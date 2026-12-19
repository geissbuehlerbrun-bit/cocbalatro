/**
 * Erzeugt die Bild-Vorlagen für die Store-Apps aus der Pixel-Art des
 * Icons (tools/make-icons.mjs), ohne Glättung vergrössert:
 *   app/assets/icon-only.png        1024×1024  (App Store, iOS-Icon)
 *   app/assets/icon-foreground.png  1024×1024  (Android adaptiv, transparent)
 *   app/assets/icon-background.png  1024×1024  (Android adaptiv, Hintergrund)
 *   app/assets/splash.png / splash-dark.png  2732×2732 (Startbild)
 *   app/store/play-icon-512.png       512×512  (Google Play Store-Eintrag)
 *   app/store/feature-graphic.png    1024×500  (Google Play «Funktionsgrafik»)
 * Alle Grössen für iOS und Android macht danach «npx @capacitor/assets
 * generate» im Ordner app/ (siehe docs/APP-STORES.md).
 * Aufruf: node tools/make-app-assets.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C, encodePng, iconPixels } from './make-icons.mjs';

/** 5×7-Pixelbuchstaben für den Titel (nur die nötigen Zeichen). */
const FONT = {
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
};

const NONE = [0, 0, 0, 0];
/** Hintergrundfarben des Icons (fallen beim Ausschneiden weg) */
const BACKDROP = new Set([C.bg.join(), C.bgLight.join()]);

/** Einfaches RGBA-Bild. */
class Picture {
  /** @param {number} w @param {number} h @param {number[]} fill */
  constructor(w, h, fill) {
    this.w = w;
    this.h = h;
    this.px = Buffer.alloc(w * h * 4);
    this.rect(0, 0, w, h, fill);
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number[]} c */
  rect(x, y, w, h, c) {
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) this.px.set(c, (j * this.w + i) * 4);
    }
  }

  /**
   * Icon-Kunst einsetzen. @param {number} x @param {number} y @param {number} scale
   * @param {boolean} cutout dunklen Hintergrund weglassen (transparent lassen)
   */
  icon(x, y, scale, cutout) {
    const art = iconPixels();
    art.forEach((row, j) => row.forEach((c, i) => {
      if (cutout && BACKDROP.has(c.join())) return;
      this.rect(x + i * scale, y + j * scale, scale, scale, c);
    }));
  }

  /** Text in Pixelbuchstaben, mittig. @param {string} text @param {number} cx @param {number} y @param {number} s */
  text(text, cx, y, s) {
    const w = text.length * 6 * s - s;
    let x = Math.round(cx - w / 2);
    for (const ch of text) {
      const g = FONT[/** @type {keyof typeof FONT} */ (ch)];
      if (g) {
        for (const [dx, dy, col] of [[s, s, C.rim], [0, 0, C.gold]]) {
          g.forEach((row, j) => [...row].forEach((b, i) => {
            if (b === '1') this.rect(x + i * s + /** @type {number} */ (dx), y + j * s + /** @type {number} */ (dy), s, s, /** @type {number[]} */ (col));
          }));
        }
      }
      x += 6 * s;
    }
  }

  png() { return encodePng(this.w, this.h, this.px); }
}


/** @returns {Record<string, Buffer>} Pfad (relativ zu app/) → PNG */
export function appAssets() {
  const iconOnly = new Picture(1024, 1024, C.bg);
  iconOnly.icon(0, 0, 32, false);
  // Android adaptiv: Motiv in der sicheren Mitte (66 %), Rest transparent
  const fg = new Picture(1024, 1024, NONE);
  fg.icon(512 - 16 * 21, 512 - 16 * 21, 21, true);
  const bg = new Picture(1024, 1024, C.bg);
  const splash = new Picture(2732, 2732, C.bg);
  splash.icon(1366 - 16 * 16, 1366 - 16 * 16 - 120, 16, true);
  splash.text('KOBOLD-RAID', 1366, 1366 + 200, 14);
  const play = new Picture(512, 512, C.bg);
  play.icon(0, 0, 16, false);
  const feature = new Picture(1024, 500, C.bgLight);
  feature.rect(0, 250, 1024, 250, C.bg);
  feature.icon(60, 90, 10, true);
  feature.text('KOBOLD-RAID', 660, 210, 8);
  return {
    'assets/icon-only.png': iconOnly.png(),
    'assets/icon-foreground.png': fg.png(),
    'assets/icon-background.png': bg.png(),
    'assets/splash.png': splash.png(),
    'assets/splash-dark.png': splash.png(),
    'store/play-icon-512.png': play.png(),
    'store/feature-graphic.png': feature.png(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = fileURLToPath(new URL('../app/', import.meta.url));
  for (const [file, png] of Object.entries(appAssets())) {
    mkdirSync(app + file.replace(/\/[^/]+$/, ''), { recursive: true });
    writeFileSync(app + file, png);
    console.log(`app/${file} geschrieben (${Math.round(png.length / 1024)} KB)`);
  }
}
