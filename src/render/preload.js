/**
 * Vorladen beim Start (Prompt 25): Alle häufigen Sprites werden im
 * Hintergrund in die gemeinsamen Caches gezeichnet (Gebäude jeder Stufe,
 * drehbare Aufbauten in 8 Richtungen, Ruinen, gerade Mauerstücke,
 * Truppen-Bilder für Laufen und Angreifen). Gearbeitet wird in kleinen
 * Zeitscheiben, damit das Titelbild sofort erscheint und flüssig bleibt;
 * PRELOAD.progress (0..1) treibt den Ladebalken im Titel.
 */
import { CONFIG } from '../config.js';
import { SHARED_SPRITES } from './sprites.js';
import { ART, artBox, buildingDrawFn, wallDrawFn } from './buildings/index.js';
import { SHARED_SHEETS, TROOP_ART } from './troops/index.js';

/** Zeitscheibe pro Schritt (ms) und Pause dazwischen. */
const SLICE_MS = 8;

export const PRELOAD = {
  total: 0,
  done: 0,
  finished: false,
  /** Dauer bis fertig (ms), zur Messung */
  ms: 0,
  get progress() { return this.total ? this.done / this.total : 0; },
};

/**
 * Alle Aufgaben als Liste kleiner Funktionen.
 * @returns {Array<() => void>}
 */
export function preloadTasks() {
  /** @type {Array<() => void>} */
  const tasks = [];
  for (const type of Object.keys(CONFIG.buildings)) {
    const def = CONFIG.buildings[type];
    const box = artBox(type);
    if (type === 'mauer') {
      for (let L = 1; L <= def.maxLevel; L++) {
        for (const a of [{ n: 0, e: L, s: 0, w: L }, { n: L, e: 0, s: L, w: 0 }, { n: 0, e: 0, s: 0, w: 0 }]) {
          const key = `mauer_${L}_${a.n}${a.e}${a.s}${a.w}_0`;
          tasks.push(() => { SHARED_SPRITES.art(key, wallDrawFn(L, a, 0, 'wall'), box.w, box.h); });
        }
      }
      continue;
    }
    const art = ART[type];
    tasks.push(() => { SHARED_SPRITES.art(`ruine_${type}`, buildingDrawFn(type, 1, { team: 'blau', fill: 0, dir: 1 }, 'ruin'), box.w, box.h); });
    for (let L = 1; L <= def.maxLevel; L++) {
      for (const team of /** @type {const} */ (['blau', 'rot'])) {
        const o = { team, fill: art?.fill ? 4 : 0, dir: 1 };
        tasks.push(() => { SHARED_SPRITES.art(`${type}_${L}_${o.team}_${o.fill}`, buildingDrawFn(type, L, o, 'base'), box.w, box.h); });
      }
      if (art?.turret) {
        for (let dir = 0; dir < 8; dir++) {
          const o = { team: /** @type {'blau'} */ ('blau'), fill: 0, dir };
          tasks.push(() => { SHARED_SPRITES.art(`${type}_${L}_r${dir}`, buildingDrawFn(type, L, o, 'turret'), box.w, box.h); });
        }
      }
    }
  }
  for (const type of Object.keys(TROOP_ART)) {
    for (const color of /** @type {const} */ (['blau', 'rot'])) {
      tasks.push(() => {
        for (let dir = 0; dir < 8; dir++) {
          for (let f = 0; f < 4; f++) SHARED_SHEETS.prepare(type, 1, color, dir, 'walk', f);
          for (let f = 0; f < 3; f++) SHARED_SHEETS.prepare(type, 1, color, dir, 'attack', f);
        }
      });
    }
  }
  return tasks;
}

/**
 * Startet das Vorladen in Zeitscheiben (nur im Browser).
 * @param {(fn: () => void) => void} [schedule] nächste Scheibe einplanen
 */
export function startPreload(schedule = (fn) => setTimeout(fn, 0)) {
  const tasks = preloadTasks();
  const start = performance.now();
  PRELOAD.total = tasks.length;
  PRELOAD.done = 0;
  PRELOAD.finished = false;
  const run = () => {
    const sliceEnd = performance.now() + SLICE_MS;
    while (PRELOAD.done < tasks.length && performance.now() < sliceEnd) {
      tasks[PRELOAD.done]();
      PRELOAD.done += 1;
    }
    if (PRELOAD.done < tasks.length) schedule(run);
    else {
      PRELOAD.finished = true;
      PRELOAD.ms = Math.round(performance.now() - start);
    }
  };
  schedule(run);
}
