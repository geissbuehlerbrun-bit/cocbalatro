/**
 * Partikelsystem mit festem Pool (Prompt 14): höchstens 400 Partikel, die
 * Objekte werden wiederverwendet (kein Müll pro Bild). Ist der Pool voll,
 * ersetzt ein neues Partikel das älteste. Nur Grafik: Math.random ist hier
 * erlaubt, die Simulation (src/core) sieht davon nichts.
 *
 * Koordinaten: Welt-x/y des Bodenpunkts plus Höhe z (Kunst-Pixel).
 */

/** Grösse des Pools. */
export const MAX_PARTICLES = 400;

/** Partikel-Arten. */
export const P = Object.freeze({
  square: 0, // farbiges Quadrat (Funke, Splitter, Glut)
  smoke: 1, // wachsende, verblassende Wolke
  cross: 2, // grünes Heil-Kreuz
  text: 3, // Schadenszahl
  chunk: 4, // Trümmerstück, prallt am Boden ab
  streak: 5, // Funke als kurzer Strich in Flugrichtung
  flash: 6, // Lichtblitz (flache Scheibe am Boden, Explosion)
});

/**
 * @typedef {object} Particle
 * @property {boolean} alive @property {number} kind
 * @property {number} x @property {number} y @property {number} z
 * @property {number} vx @property {number} vy @property {number} vz Pixel/s
 * @property {number} g Schwerkraft (Pixel/s²) @property {number} drag 0..1 pro Sekunde
 * @property {number} age @property {number} life ms
 * @property {number} size @property {number} grow Pixel/s
 * @property {string} color @property {string} color2 Farbe am Ende
 * @property {string} text @property {number} born Einfüge-Nummer
 */

/** @returns {Particle} */
function blank() {
  return { alive: false, kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, age: 0, life: 1,
    size: 1, grow: 0, color: '#fff', color2: '', text: '', born: 0 };
}

/** Zufall im Bereich [a, b) – nur für die Grafik. @param {number} a @param {number} b */
export function rand(a, b) {
  return a + Math.random() * (b - a);
}

export class ParticlePool {
  /** @param {number} [max] */
  constructor(max = MAX_PARTICLES) {
    /** @type {Particle[]} */
    this.items = Array.from({ length: max }, blank);
    this.next = 0;
    /** Anteil neuer Partikel, die wirklich entstehen (Grafikqualität, Prompt 24) */
    this.keep = 1;
    this.count = 0;
    this.serial = 0;
  }

  /**
   * Neues Partikel (überschreibt im Ring das älteste).
   * @param {Partial<Particle>} o
   * @returns {Particle}
   */
  spawn(o) {
    if (this.keep < 1 && Math.random() > this.keep) return Object.assign(blank(), o); // verworfen, nie gezeichnet
    const p = this.items[this.next];
    if (!p.alive) this.count += 1;
    Object.assign(p, blank(), o, { alive: true, age: 0, born: this.serial++ });
    this.next = (this.next + 1) % this.items.length;
    return p;
  }

  /** Alle Partikel entfernen. */
  clear() {
    for (const p of this.items) p.alive = false;
    this.count = 0;
  }

  /**
   * Bewegen und altern lassen.
   * @param {number} dtMs
   */
  update(dtMs) {
    const dt = dtMs / 1000;
    for (const p of this.items) {
      if (!p.alive) continue;
      p.age += dtMs;
      if (p.age >= p.life) {
        p.alive = false;
        this.count -= 1;
        continue;
      }
      const damp = p.drag ? Math.max(0, 1 - p.drag * dt) : 1;
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vz -= p.g * dt;
      p.z += p.vz * dt;
      if (p.z < 0 && p.kind === P.chunk) {
        p.z = 0;
        p.vz = Math.abs(p.vz) * 0.35;
        p.vx *= 0.55;
        p.vy *= 0.55;
      }
      p.size += p.grow * dt;
    }
  }

  /**
   * Zeichnen (Welt-Koordinaten, Kamera schon gesetzt), auf ganze Pixel gerundet.
   * @param {CanvasRenderingContext2D} ctx
   */
  draw(ctx) {
    for (const p of this.items) {
      if (!p.alive) continue;
      const k = p.age / p.life;
      const x = Math.round(p.x);
      const y = Math.round(p.y - p.z);
      const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.color2 && k > 0.45 ? p.color2 : p.color;
      const s = Math.max(1, Math.round(p.size));
      if (p.kind === P.smoke) {
        ctx.globalAlpha = fade * 0.55;
        ctx.fillRect(x - s, y - Math.round(s * 0.7), 2 * s, Math.round(s * 1.4));
        ctx.fillRect(x - Math.round(s * 0.7), y - s, Math.round(s * 1.4), 2 * s);
      } else if (p.kind === P.flash) {
        ctx.globalAlpha = fade * 0.85;
        const h = Math.max(1, Math.round(s / 2));
        ctx.fillRect(x - s, y - (h >> 1), 2 * s, h);
        ctx.fillRect(x - Math.round(s * 0.7), y - h, Math.round(s * 1.4), 2 * h);
        ctx.fillRect(x - (s >> 1), y - Math.round(h * 1.4), s, Math.round(h * 2.8));
      } else if (p.kind === P.cross) {
        ctx.fillRect(x - 1, y - 3, 2, 6);
        ctx.fillRect(x - 3, y - 1, 6, 2);
        ctx.fillStyle = '#eaffd8';
        ctx.fillRect(x - 1, y - 1, 1, 1);
      } else if (p.kind === P.text) {
        ctx.font = 'bold 7px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(20, 10, 4, 0.85)';
        ctx.fillText(p.text, x + 1, y + 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, x, y);
      } else if (p.kind === P.streak) {
        const len = Math.hypot(p.vx, p.vy - p.vz) || 1;
        const dx = (p.vx / len) * 3;
        const dy = ((p.vy - p.vz) / len) * 3;
        ctx.fillRect(x, y, 1, 1);
        ctx.fillRect(Math.round(x - dx), Math.round(y - dy), 1, 1);
        ctx.fillRect(Math.round(x - dx / 2), Math.round(y - dy / 2), 1, 1);
      } else {
        ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
      }
    }
    ctx.globalAlpha = 1;
  }
}
