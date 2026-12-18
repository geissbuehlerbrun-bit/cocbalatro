/**
 * Pixel-Werkzeugkasten für die Gebäude-Grafik (Prompt 13). Alles wird in
 * ganzen «Kunst-Pixeln» gezeichnet, ohne Kantenglättung: Polygone per
 * Scanline, Ellipsen zeilenweise, Linien nach Bresenham. Koordinaten sind
 * relativ zum Bodenmittelpunkt (gx, gy) des Gebäudes; z hebt nach oben.
 *
 * Isometrie 2:1: eine Grundfläche mit halber Breite hw hat die halbe Höhe hw/2.
 * Licht oben links: Oberseite Ton 0, linke Fläche Ton 1, rechte Fläche Ton 2.
 *
 * HD-Grafik (ART_RES > 1): dieselben Befehle zeichnen als glatte Vektor-Formen
 * in ein feineres Canvas (Kantenglättung, kein Runden auf ganze Pixel), Flächen
 * bekommen einen sanften Lichtverlauf.
 */
import { OUTLINE, SHINE, TEAM } from '../palette.js';
import { ART_RES } from '../art-res.js';

/** @typedef {readonly string[]} Tones */

export class Kit {
  /**
   * @param {CanvasRenderingContext2D} ctx Sprite-Canvas (1 Pixel = 1 Kunst-Pixel)
   * @param {number} gx Bodenmittelpunkt x
   * @param {number} gy Bodenmittelpunkt y
   */
  constructor(ctx, gx, gy) {
    this.ctx = ctx;
    this.gx = gx;
    this.gy = gy;
    /** glatte Vektor-Formen statt ganzer Pixel */
    this.hd = ART_RES.value > 1;
  }

  /**
   * Farbe für eine Fläche: in HD ein leichter Verlauf von hell (oben links)
   * nach dunkler (unten rechts), sonst die Farbe selbst.
   * @param {string} c @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
   * @returns {string | CanvasGradient}
   */
  shade(c, x0, y0, x1, y1) {
    if (!this.hd || c[0] !== '#' || (x1 - x0) * (y1 - y0) < 12) return c;
    const g = this.ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, tint(c, 0.12));
    g.addColorStop(1, tint(c, -0.12));
    return g;
  }

  /** @param {number} x @param {number} y @param {string} c */
  px(x, y, c) {
    this.ctx.fillStyle = c;
    if (this.hd) { this.ctx.fillRect(this.gx + x, this.gy + y, 1, 1); return; }
    this.ctx.fillRect(Math.round(this.gx + x), Math.round(this.gy + y), 1, 1);
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {string} c */
  rect(x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    if (this.hd) {
      const X = this.gx + x;
      const Y = this.gy + y;
      this.ctx.fillStyle = this.shade(c, X, Y, X + w, Y + h);
      this.ctx.fillRect(X, Y, w, h);
      return;
    }
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(this.gx + x), Math.round(this.gy + y), Math.round(w), Math.round(h));
  }

  /**
   * Gefülltes Polygon (Scanline, Pixelmitten).
   * @param {Array<[number, number]>} pts relativ
   * @param {string} c
   */
  poly(pts, c) {
    const p = pts.map(([x, y]) => [this.gx + x, this.gy + y]);
    if (this.hd) {
      const ctx = this.ctx;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      ctx.beginPath();
      p.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      });
      ctx.closePath();
      ctx.fillStyle = this.shade(c, x0, y0, x1, y1);
      ctx.fill();
      return;
    }
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [, y] of p) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    this.ctx.fillStyle = c;
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
      const sy = y + 0.5;
      /** @type {number[]} */
      const xs = [];
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i];
        const [bx, by] = p[(i + 1) % p.length];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xa = Math.round(xs[i]);
        const xb = Math.round(xs[i + 1]);
        if (xb > xa) this.ctx.fillRect(xa, y, xb - xa, 1);
      }
    }
  }

  /**
   * Gefüllte Ellipse.
   * @param {number} cx @param {number} cy @param {number} rx @param {number} ry @param {string} c
   */
  ellipse(cx, cy, rx, ry, c) {
    if (this.hd) {
      const ctx = this.ctx;
      const x = this.gx + cx;
      const y = this.gy + cy;
      ctx.beginPath();
      ctx.ellipse(x, y, Math.max(0.3, rx), Math.max(0.3, ry), 0, 0, Math.PI * 2);
      ctx.fillStyle = this.shade(c, x - rx, y - ry, x + rx, y + ry);
      ctx.fill();
      return;
    }
    this.ctx.fillStyle = c;
    const x0 = this.gx + cx;
    const y0 = this.gy + cy;
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      const t = ry === 0 ? 0 : (dy + (dy < 0 ? 0.5 : -0.5)) / ry;
      if (Math.abs(t) > 1) continue;
      const w = Math.round(rx * Math.sqrt(1 - t * t));
      this.ctx.fillRect(Math.round(x0 - w), Math.round(y0 + dy - (dy > 0 ? 1 : 0)), Math.max(1, 2 * w), 1);
    }
  }

  /** Bresenham-Linie. @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {string} c */
  line(x0, y0, x1, y1, c) {
    if (this.hd) { this.stroke(x0, y0, x1, y1, 1, c); return; }
    let ax = Math.round(x0);
    let ay = Math.round(y0);
    const bx = Math.round(x1);
    const by = Math.round(y1);
    const dx = Math.abs(bx - ax);
    const dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 400; guard++) {
      this.px(ax, ay, c);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ax += sx; }
      if (e2 <= dx) { err += dx; ay += sy; }
    }
  }

  /**
   * Dicke Linie (für Rohre, Stangen): w Pixel breit.
   * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} w @param {string} c
   */
  thick(x0, y0, x1, y1, w, c) {
    if (this.hd) { this.stroke(x0, y0, x1, y1, w, c); return; }
    const h = Math.floor(w / 2);
    for (let o = -h; o < w - h; o++) {
      if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) this.line(x0, y0 + o, x1, y1 + o, c);
      else this.line(x0 + o, y0, x1 + o, y1, c);
    }
  }

  /**
   * Glatte Linie (nur HD): Mitte der Pixel wie bei Bresenham.
   * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} w @param {string} c
   */
  stroke(x0, y0, x1, y1, w, c) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(this.gx + x0 + 0.5, this.gy + y0 + 0.5);
    ctx.lineTo(this.gx + x1 + 0.5, this.gy + y1 + 0.5);
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /**
   * Iso-Quader: Grundfläche mit halber Breite hw um (x, y), Unterkante auf z,
   * Höhe h. Gibt die Ecken der Oberseite zurück.
   * @param {number} x @param {number} y @param {number} z @param {number} hw @param {number} h @param {Tones} t
   */
  box(x, y, z, hw, h, t) {
    const hh = hw / 2;
    const b = y - z;
    const top = b - h;
    this.poly([[x - hw, b], [x, b + hh], [x, top + hh], [x - hw, top]], t[1]);
    this.poly([[x, b + hh], [x + hw, b], [x + hw, top], [x, top + hh]], t[2]);
    this.poly([[x - hw, top], [x, top - hh], [x + hw, top], [x, top + hh]], t[0]);
    // Kante vorne und Lichtkante oben links
    this.line(x, top + hh, x, b + hh - 1, t[3]);
    this.line(x - hw + 1, top, x - 1, top - hh + 1, t[0]);
    return { top, hh };
  }

  /**
   * Fugen auf einem Quader: waagrechte Linien alle rowH, versetzte Stossfugen.
   * @param {number} x @param {number} y @param {number} z @param {number} hw @param {number} h
   * @param {number} rowH @param {string} c
   */
  bricks(x, y, z, hw, h, rowH, c) {
    const hh = hw / 2;
    const b = y - z;
    for (let r = rowH, row = 0; r < h; r += rowH, row++) {
      this.line(x - hw + 1, b - r, x - 1, b + hh - r, c);
      this.line(x + 1, b + hh - r, x + hw - 1, b - r, c);
      for (let s = (row % 2) * 4 + 3; s < hw - 1; s += 8) {
        this.line(x - hw + s, b - r + s / 2 - 1, x - hw + s, b - r + s / 2 - rowH + 2, c);
        this.line(x + s, b + hh - r - s / 2 - 1, x + s, b + hh - r - s / 2 - rowH + 2, c);
      }
    }
  }

  /**
   * Senkrechte Bretter auf den beiden sichtbaren Flächen.
   * @param {number} x @param {number} y @param {number} z @param {number} hw @param {number} h
   * @param {number} gap Abstand @param {string} c
   */
  planks(x, y, z, hw, h, gap, c) {
    const hh = hw / 2;
    const b = y - z;
    for (let s = gap; s < hw; s += gap) {
      this.line(x - hw + s, b - h + s / 2 + 1, x - hw + s, b + s / 2 - 1, c);
      this.line(x + s, b + hh - h - s / 2 + 1, x + s, b + hh - s / 2 - 1, c);
    }
  }

  /**
   * Senkrechter Zylinder (Turm, Silo, Topf), unten bei z.
   * @param {number} x @param {number} y @param {number} z @param {number} r @param {number} h @param {Tones} t
   */
  cyl(x, y, z, r, h, t) {
    const ry = r / 2;
    const b = y - z;
    this.ellipse(x, b, r, ry, t[2]);
    this.rect(x - r, b - h, r, h, t[1]);
    this.rect(x, b - h, r, h, t[2]);
    this.rect(x - r, b - h, Math.max(1, Math.round(r / 3)), h, t[0]);
    this.rect(x + r - Math.max(1, Math.round(r / 3)), b - h, Math.max(1, Math.round(r / 3)), h, t[3]);
    this.ellipse(x, b - h, r, ry, t[0]);
    return b - h;
  }

  /**
   * Kegeldach auf einem Kreis mit Radius r bei Höhe z.
   * @param {number} x @param {number} y @param {number} z @param {number} r @param {number} h @param {Tones} t
   */
  cone(x, y, z, r, h, t) {
    const b = y - z;
    this.poly([[x - r - 1, b], [x, b - h], [x, b + r / 2 + 1]], t[1]);
    this.poly([[x, b + r / 2 + 1], [x, b - h], [x + r + 1, b]], t[2]);
    return b - h;
  }

  /**
   * Pyramidendach über einer Grundfläche (halbe Breite hw) bei Höhe z.
   * @param {number} x @param {number} y @param {number} z @param {number} hw @param {number} h @param {Tones} t
   */
  pyramid(x, y, z, hw, h, t) {
    const b = y - z;
    const hh = hw / 2;
    this.poly([[x - hw - 1, b], [x, b - h], [x, b + hh + 1]], t[1]);
    this.poly([[x, b + hh + 1], [x, b - h], [x + hw + 1, b]], t[2]);
    this.line(x, b - h, x, b + hh, t[3]);
    return b - h;
  }

  /**
   * Satteldach entlang der x-Diagonale (First von links hinten nach rechts vorne).
   * @param {number} x @param {number} y @param {number} z @param {number} hw @param {number} h @param {Tones} t
   */
  gable(x, y, z, hw, h, t) {
    const b = y - z;
    const hh = hw / 2;
    const q = hw / 2;
    // First von (x - q, b - hh/2 - h) nach (x + q, b + hh/2 - h)
    this.poly([[x - hw, b], [x - q, b - hh / 2 - h], [x + q, b + hh / 2 - h], [x, b + hh]], t[1]);
    this.poly([[x, b + hh], [x + q, b + hh / 2 - h], [x + hw, b]], t[2]);
    this.poly([[x - hw, b], [x - q, b - hh / 2 - h], [x, b - hh]], t[3]);
    this.line(x - q, b - hh / 2 - h, x + q, b + hh / 2 - h, t[0]);
  }

  /**
   * Fahne an einer Stange (Spielerfarbe).
   * @param {number} x @param {number} y Fuss der Stange @param {number} h Stangenhöhe
   * @param {'blau'|'rot'|'kobold'} team @param {boolean} [left] nach links wehend
   */
  banner(x, y, h, team, left = false) {
    const t = TEAM[team];
    this.rect(x, y - h, 1, h, '#4a3420');
    this.px(x, y - h - 1, '#e8d28a');
    const d = left ? -1 : 1;
    for (let i = 0; i < 7; i++) {
      const len = 7 - Math.floor(i / 3);
      for (let j = 1; j <= len; j++) this.px(x + d * j, y - h + i + (j > 4 ? 1 : 0), j < 3 ? t[1] : j < 6 ? t[2] : t[3]);
    }
    this.px(x + d * 2, y - h + 2, t[0]);
  }

  /** Glanzpixel (Gold, Metall). @param {number} x @param {number} y */
  shine(x, y) {
    this.px(x, y, SHINE);
  }
}

/**
 * Farbe aufhellen (k > 0) oder abdunkeln (k < 0). @param {string} hex #rrggbb @param {number} k
 * @returns {string}
 */
export function tint(hex, k) {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = (/** @type {number} */ v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/**
 * HD-Umriss: dunkle Silhouette leicht versetzt hinter das Bild legen
 * (weicher, gleichmässig dünner Rand statt Pixel-Treppe).
 * @param {CanvasRenderingContext2D} ctx
 */
function outlineHd(ctx) {
  const c = /** @type {any} */ (ctx.canvas);
  const W = c.width;
  const H = c.height;
  const sil = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = /** @type {CanvasRenderingContext2D} */ (sil.getContext('2d'));
  g.drawImage(c, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = OUTLINE;
  g.fillRect(0, 0, W, H);
  const d = Math.max(1, ART_RES.value * 0.6);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.drawImage(sil, Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.restore();
}

/**
 * Macht aus einem fertig gezeichneten Sprite echte Pixel-Art: Alpha nur
 * 0 oder 255 (keine Halbtöne) und ein 1-Pixel-Umriss rundherum.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w @param {number} h Pixel
 */
export function outlineSprite(ctx, w, h) {
  if (ART_RES.value > 1) { outlineHd(ctx); return; }
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  const o = parseInt(OUTLINE.slice(1), 16);
  const or = (o >> 16) & 255;
  const og = (o >> 8) & 255;
  const ob = o & 255;
  /** @type {number[]} */
  const mark = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] !== 0) continue;
      const n = (x > 0 && d[i - 1] !== 0) || (x < w - 1 && d[i + 7] !== 0)
        || (y > 0 && d[i - 4 * w + 3] !== 0) || (y < h - 1 && d[i + 4 * w + 3] !== 0);
      if (n) mark.push(i);
    }
  }
  for (const i of mark) {
    d[i] = or;
    d[i + 1] = og;
    d[i + 2] = ob;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
