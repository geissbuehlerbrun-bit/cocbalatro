/**
 * Replay teilen (Prompt 24): ein Kampf als kurzer Code für die Adresse
 * (?replay=…). Inhalt = kompakter Replay-Eintrag (replay-store.js) als JSON,
 * mit deflate komprimiert (CompressionStream) und base64url-kodiert.
 * Ohne CompressionStream (alte Browser) wird das JSON unkomprimiert kodiert.
 * Präfix: «z» = komprimiert, «j» = nur base64url.
 */
import { CONFIG } from '../config.js';

const VERSION = 1;

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} text */
function fromBase64Url(text) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Bytes durch einen (De-)Kompressions-Strom schicken.
 * @param {Uint8Array} bytes @param {CompressionStream | DecompressionStream} stream
 * @returns {Promise<Uint8Array>}
 */
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/**
 * Kampf → Teilen-Code.
 * @param {import('./replay-store.js').ReplayBattle} battle
 * @param {{opponent?: string}} [meta]
 * @returns {Promise<string>}
 */
export async function encodeReplay(battle, meta = {}) {
  const json = JSON.stringify({ v: VERSION, k: battle.kind, a: battle.ante, t: battle.title, o: meta.opponent ?? '',
    p: battle.p, i: battle.i, s: battle.stars, pc: battle.percent, c: battle.check ?? null });
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'undefined') return `j${toBase64Url(bytes)}`;
  return `z${toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
}

/**
 * Teilen-Code → Kampf (oder null, wenn beschädigt).
 * @param {string} code
 * @returns {Promise<{battle: import('./replay-store.js').ReplayBattle, opponent: string} | null>}
 */
export async function decodeReplay(code) {
  try {
    if (typeof code !== 'string' || code.length < 2 || code.length > CONFIG.menus.shareMaxChars) return null;
    let bytes = fromBase64Url(code.slice(1));
    if (code[0] === 'z') {
      if (typeof DecompressionStream === 'undefined') return null;
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    } else if (code[0] !== 'j') {
      return null;
    }
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (d.v !== VERSION || !d.p || !Array.isArray(d.p.b) || !Array.isArray(d.i) || !d.p.a) return null;
    return {
      battle: { kind: d.k, ante: Number(d.a) || 1, title: String(d.t ?? ''), p: d.p, i: d.i,
        stars: Number(d.s) || 0, percent: Number(d.pc) || 0, check: d.c ?? undefined },
      opponent: String(d.o ?? ''),
    };
  } catch {
    return null;
  }
}

/**
 * Link zum Teilen (gleiche Seite, Parameter ?replay=).
 * @param {string} code @param {{origin: string, pathname: string} | undefined} [loc]
 */
export function shareLink(code, loc = globalThis.location) {
  const base = loc ? `${loc.origin}${loc.pathname}` : '';
  return `${base}?replay=${code}`;
}

/** Code aus der aktuellen Adresse (oder ''). */
export function replayCodeFromUrl() {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('replay') ?? '';
  } catch {
    return '';
  }
}
