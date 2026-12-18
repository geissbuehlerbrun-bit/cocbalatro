/**
 * Erzeugt die App-Icons (Prompt 25) per Code als PNG: ein Kobold-Kopf in
 * Pixel-Art auf einem Goldschild, 32 × 32 Kunst-Pixel, ohne Glättung auf
 * 192 und 512 Pixel vergrössert. Reines Node (zlib), keine Abhängigkeiten.
 * Aufruf: node tools/make-icons.mjs  → icons/icon-192.png, icons/icon-512.png
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ART = 32;

/** @param {string} hex @returns {number[]} */
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

/** Farben des Icons (auch für App-Splash). */
export const C = {
  bg: rgb('#1a1410'), bgLight: rgb('#2a1f16'), rim: rgb('#3a1a06'),
  gold: rgb('#f2c94c'), goldDark: rgb('#c98a1e'), goldLight: rgb('#fff1a8'),
  skin: rgb('#6fb33d'), skinDark: rgb('#4a8a26'), skinLight: rgb('#9ad65c'),
  eye: rgb('#ffe14a'), pupil: rgb('#1a1410'), tooth: rgb('#fffbe0'), mouth: rgb('#3a1408'),
  ink: rgb('#120c08'), red: rgb('#d8432f'),
};

/**
 * Kunst-Pixel des Icons.
 * @returns {number[][][]} [y][x] = RGBA
 */
export function iconPixels() {
  /** @type {number[][][]} */
  const px = Array.from({ length: ART }, () => Array.from({ length: ART }, () => C.bg));
  const rect = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number[]} */ c) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < ART && j < ART) px[j][i] = c;
  };
  const disc = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {number[]} */ c) => {
    for (let j = 0; j < ART; j++) for (let i = 0; i < ART; i++) if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r * r) px[j][i] = c;
  };
  // Hintergrund mit leichtem Verlauf (Pixel-Stufen)
  for (let j = 0; j < ART; j++) if (j < 12) rect(0, j, ART, 1, C.bgLight);
  // Goldschild (innerhalb der sicheren Zone für runde Masken)
  disc(16, 16, 12.5, C.rim);
  disc(16, 16, 11.5, C.goldDark);
  disc(16, 15.5, 10.5, C.gold);
  rect(9, 7, 4, 1, C.goldLight);
  rect(8, 8, 2, 3, C.goldLight);
  // Kobold-Kopf
  disc(16, 17, 7, C.ink);
  disc(16, 17, 6.2, C.skin);
  rect(12, 12, 8, 1, C.skinLight);
  // spitze Ohren
  for (let k = 0; k < 5; k++) {
    rect(5 + k, 13 + Math.floor(k / 2), 1, 3 - Math.floor(k / 2), k === 0 ? C.ink : C.skinDark);
    rect(26 - k, 13 + Math.floor(k / 2), 1, 3 - Math.floor(k / 2), k === 0 ? C.ink : C.skinDark);
  }
  rect(10, 14, 2, 2, C.skin);
  rect(20, 14, 2, 2, C.skin);
  // Augen
  rect(12, 15, 3, 2, C.eye);
  rect(17, 15, 3, 2, C.eye);
  rect(13, 15, 1, 2, C.pupil);
  rect(18, 15, 1, 2, C.pupil);
  // grinsender Mund mit Zähnen
  rect(12, 19, 8, 2, C.mouth);
  rect(13, 19, 1, 1, C.tooth);
  rect(18, 19, 1, 1, C.tooth);
  rect(11, 18, 1, 1, C.mouth);
  rect(20, 18, 1, 1, C.mouth);
  // kleine rote Feder auf dem Kopf
  rect(16, 8, 1, 3, C.red);
  rect(17, 7, 1, 2, C.red);
  return px;
}

/** CRC32 für PNG-Blöcke. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/**
 * PNG (RGBA, 8 Bit) aus rohen Pixeln.
 * @param {number} w @param {number} h
 * @param {Uint8Array | Buffer} rgba w*h*4 Bytes, Zeile für Zeile
 * @returns {Buffer}
 */
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // Filter: keiner
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * PNG des Icons, ganzzahlig ohne Glättung vergrössert.
 * @param {number} size Ausgabegrösse in Pixeln
 * @returns {Buffer}
 */
export function iconPng(size) {
  const art = iconPixels();
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ay = Math.floor((y * ART) / size);
    for (let x = 0; x < size; x++) rgba.set(art[ay][Math.floor((x * ART) / size)], (y * size + x) * 4);
  }
  return encodePng(size, size, rgba);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('../icons/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  for (const size of [192, 512]) {
    writeFileSync(`${dir}icon-${size}.png`, iconPng(size));
    console.log(`icons/icon-${size}.png geschrieben`);
  }
}
