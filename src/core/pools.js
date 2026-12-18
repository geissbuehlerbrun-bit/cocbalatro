/**
 * Objekt-Pools für die Kampf-Logik (Prompt 25): Geschosse werden nach dem
 * Einschlag zurückgelegt und beim nächsten Schuss wiederverwendet, statt
 * jedes Mal ein neues Objekt anzulegen. Der Pool gehört zum Kampf (kein
 * geteilter Zustand zwischen Kämpfen, deterministisch).
 */

/**
 * @typedef {object} Projectile
 * @property {number} from @property {string} type @property {number | null} targetId
 * @property {number} x @property {number} y @property {number} impactTick
 * @property {number} dmg100 @property {number} splashFP
 */

/**
 * Freies Geschoss-Objekt (aus dem Pool oder neu).
 * @param {object} battle
 * @returns {Projectile}
 */
export function takeProjectile(battle) {
  const b = /** @type {{projectilePool?: Projectile[]}} */ (battle);
  const pool = b.projectilePool ?? (b.projectilePool = []);
  return pool.pop() ?? { from: 0, type: '', targetId: null, x: 0, y: 0, impactTick: 0, dmg100: 0, splashFP: 0 };
}

/**
 * Geschoss nach dem Einschlag zurücklegen.
 * @param {object} battle
 * @param {Projectile} p
 */
export function returnProjectile(battle, p) {
  const b = /** @type {{projectilePool?: Projectile[]}} */ (battle);
  (b.projectilePool ?? (b.projectilePool = [])).push(p);
}
