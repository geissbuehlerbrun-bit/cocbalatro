/**
 * Gemeinsame Teile des Bodens: Farbpalette, Hash für Varianten und
 * Feld-Abfragen (genutzt von ground.js und ground-hd.js).
 */
import { BORDER, FIELD_SIZE } from '../core/grid.js';

/** Warme Palette (HD-2D): sattes Gras, Erde, Stein, Wald. */
export const PAL = Object.freeze({
  grass: ['#6f9a3c', '#76a141', '#6a9439', '#7aa446'],
  grassLight: '#93bb57',
  grassDark: '#577d2d',
  rim: ['#566f2f', '#5b7533', '#52692c', '#5d7735'],
  forest: ['#3f5a2a', '#435f2c', '#3b5527', '#466330'],
  dirt: '#8b6a3e',
  dirtDark: '#6e5230',
  stone: '#a59d8c',
  stoneDark: '#77705f',
  trunk: '#5a3b22',
  leaf: ['#2f5a2c', '#37672f', '#2a5028'],
  leafLight: '#4f8a3d',
  rock: '#8a8376',
  rockLight: '#b3ab98',
  hatch: 'rgba(240, 70, 50, 0.9)',
});

/**
 * Ganzzahliger Hash für Varianten (deterministisch aus Seed und Feld).
 * @param {number} x @param {number} y @param {number} seed
 */
export function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** @param {number} fx @param {number} fy */
export function inVillage(fx, fy) {
  return fx >= BORDER && fy >= BORDER && fx < FIELD_SIZE - BORDER && fy < FIELD_SIZE - BORDER;
}

/** @param {number} fx @param {number} fy */
export function inField(fx, fy) {
  return fx >= 0 && fy >= 0 && fx < FIELD_SIZE && fy < FIELD_SIZE;
}

