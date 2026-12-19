/**
 * Gliederpuppe für die Truppen-Pixel-Art (Prompt 14). Eine Truppe wird aus
 * Teilen in eigenen Koordinaten gebaut: fw = nach vorne (Blickrichtung),
 * rt = nach rechts, up = nach oben (Kunst-Pixel). Die Puppe projiziert sie
 * für jede Blickrichtung in die Iso-Ansicht (Boden 2:1) und zeichnet die
 * Teile von hinten nach vorne. So passt jede der 8 Richtungen automatisch.
 *
 * tilt kippt die ganze Figur um die Querachse (Sterben: nach hinten fallen),
 * lift hebt sie an. Gezeichnet wird mit dem Kit der Gebäude (ganze Pixel).
 */
import { MAT } from '../palette.js';

/** @typedef {import('../buildings/kit.js').Kit} Kit */
/** @typedef {readonly string[]} Tones */
/** @typedef {[number, number, number]} P3 Punkt (fw, rt, up) */

/** Rüstung je Forschungsstufe: Leder → Eisen → Stahl → Dunkelstahl → Gold. */
export const ARMOR = Object.freeze([
  ['#c99a64', '#a87a48', '#845a32', '#5c3c20'],
  ['#c99a64', '#a87a48', '#845a32', '#5c3c20'],
  ['#bdbdb6', '#9a9a93', '#77776f', '#52524c'],
  ['#eef3fa', '#c3ccd9', '#939fb2', '#646f82'],
  ['#6e7480', '#555b66', '#3e434d', '#2a2e35'],
  MAT.gold,
]);
/** Hautfarbe der Krieger und die grünliche der Kobold-Gehilfen. */
export const SKIN = Object.freeze(['#f6d0a8', '#e5ad80', '#c2875c', '#8e5f3e']);
export const KOBOLD_SKIN = Object.freeze(['#c4dd7a', '#9cbf52', '#77963a', '#526b25']);
/** Stoffe: Hose/Kittel, Robe, Kapuze. */
export const CLOTH = Object.freeze({
  pants: ['#8c7a62', '#6f5f4a', '#554737', '#3a3025'],
  robe: ['#9a78d8', '#7656b8', '#563c92', '#3a276a'],
  hood: ['#7fa05a', '#5f8443', '#476631', '#2f4720'],
  dress: ['#f4e6ff', '#d9c2f2', '#b59ad6', '#8a70ad'],
  hair: ['#fff3b0', '#f2d670', '#d1ab45', '#9c7a28'],
});
const EYE = '#24160c';

export class Rig {
  /**
   * @param {Kit} kit Zeichen-Kit mit Nullpunkt am Fusspunkt der Figur
   * @param {number} dir Blickrichtung 0..7 (0 = rechts, im Uhrzeigersinn)
   * @param {{scale?: number, tilt?: number, lift?: number}} [o]
   */
  constructor(kit, dir, o = {}) {
    this.k = kit;
    const a = (dir * Math.PI) / 4;
    this.fx = Math.cos(a);
    this.fy = Math.sin(a);
    this.rx = -this.fy;
    this.ry = this.fx;
    this.scale = o.scale ?? 1;
    this.tilt = o.tilt ?? 0;
    this.lift = o.lift ?? 0;
    /** @type {Array<{d: number, i: number, fn: () => void}>} */
    this.parts = [];
  }

  /**
   * Eigener Punkt → Bild (x, y) und Tiefe d (grösser = näher beim Betrachter).
   * @param {number} fw @param {number} rt @param {number} up
   */
  p(fw, rt, up) {
    const s = this.scale;
    let f = fw * s;
    let u = up * s;
    const r = rt * s;
    if (this.tilt) {
      const c = Math.cos(this.tilt);
      const sn = Math.sin(this.tilt);
      [f, u] = [f * c - u * sn, f * sn + u * c];
    }
    const gu = f * this.fx + r * this.rx;
    const gv = f * this.fy + r * this.ry;
    return { x: gu, y: gv / 2 - u - this.lift, d: gv + u * 0.01 };
  }

  /** @param {number} d Tiefe @param {() => void} fn */
  add(d, fn) {
    this.parts.push({ d, i: this.parts.length, fn });
  }

  /** Alle Teile von hinten nach vorne zeichnen. */
  flush() {
    this.parts.sort((a, b) => a.d - b.d || a.i - b.i);
    for (const part of this.parts) part.fn();
    this.parts = [];
  }

  /**
   * Kugel mit Licht oben links (Kopf, Faust, Sack, Ballon).
   * @param {number} fw @param {number} rt @param {number} up @param {number} r @param {Tones} t
   * @param {number} [bias] Tiefen-Zuschlag (z. B. vor dem Rumpf)
   */
  ball(fw, rt, up, r, t, bias = 0) {
    const q = this.p(fw, rt, up);
    const rr = Math.max(0.6, r * this.scale);
    this.add(q.d + bias, () => {
      const k = this.k;
      if (rr < 1.4) {
        k.rect(q.x - 1, q.y - 1, 2, 2, t[1]);
        return;
      }
      k.ellipse(q.x, q.y, rr, rr, t[2]);
      k.ellipse(q.x - 0.5, q.y - 0.5, rr - 0.8, rr - 0.8, t[1]);
      k.rect(q.x - rr * 0.5, q.y - rr * 0.55, rr > 2.5 ? 2 : 1, 1, t[0]);
    });
  }

  /**
   * Ellipse im Bild (rx, ry schon in Bild-Pixeln, z. B. Krempe, Rad).
   * @param {number} fw @param {number} rt @param {number} up @param {number} rx @param {number} ry
   * @param {string} c @param {number} [bias]
   */
  oval(fw, rt, up, rx, ry, c, bias = 0) {
    const q = this.p(fw, rt, up);
    this.add(q.d + bias, () => this.k.ellipse(q.x, q.y, Math.max(0.6, rx * this.scale), Math.max(0.6, ry * this.scale), c));
  }

  /**
   * Einzelnes Pixel (Spitze, Funke, Glanz).
   * @param {P3} a @param {string} c @param {number} [bias]
   */
  px1(a, c, bias = 0) {
    const q = this.p(...a);
    this.add(q.d + bias, () => this.k.px(q.x, q.y, c));
  }

  /**
   * Glied, Stange oder Klinge zwischen zwei Punkten.
   * @param {P3} a @param {P3} b @param {number} w Breite @param {string} c @param {number} [bias]
   */
  limb(a, b, w, c, bias = 0) {
    const pa = this.p(...a);
    const pb = this.p(...b);
    const ww = Math.max(1, Math.round(w * Math.min(1, this.scale + 0.25)));
    this.add((pa.d + pb.d) / 2 + bias, () => this.k.thick(pa.x, pa.y, pb.x, pb.y, ww, c));
  }

  /**
   * Fläche aus Eckpunkten (Schild, Flügel, Fahne). n = Normale (vorne, rechts)
   * der Vorderseite; zeigt sie zum Betrachter, gilt die Farbe front.
   * @param {P3[]} pts @param {string} front @param {string} [back]
   * @param {[number, number]} [n] @param {number} [bias]
   */
  plate(pts, front, back = front, n = [1, 0], bias = 0) {
    const q = pts.map((p) => this.p(...p));
    const d = q.reduce((s, p) => s + p.d, 0) / q.length;
    const nv = n[0] * this.fy + n[1] * this.ry;
    this.add(d + bias, () => this.k.poly(q.map((p) => [p.x, p.y]), nv >= 0 ? front : back));
  }

  /**
   * Quader entlang der Blickrichtung: Mitte (fw, rt) am Boden up, halbe
   * Ausdehnung sf (vorne) und sr (rechts), Höhe h. Sichtbar sind Deckel und
   * die zum Betrachter zeigenden Seiten; links hell, rechts dunkel.
   * @param {number} fw @param {number} rt @param {number} up
   * @param {number} sf @param {number} sr @param {number} h @param {Tones} t @param {number} [bias]
   */
  cube(fw, rt, up, sf, sr, h, t, bias = 0) {
    const c = this.p(fw, rt, up + h / 2);
    /** @type {(i: number, j: number, z: number) => {x: number, y: number, d: number}} */
    const v = (i, j, z) => this.p(fw + i * sf, rt + j * sr, up + z);
    this.add(c.d + bias, () => {
      const k = this.k;
      /** @type {Array<[number, number, number, number, number]>} Seiten: Ecken (i0,j0,i1,j1) + Normale */
      const sides = [[1, -1, 1, 1, 0], [-1, 1, -1, -1, 1], [1, 1, -1, 1, 2], [-1, -1, 1, -1, 3]];
      const normals = [[this.fx, this.fy], [-this.fx, -this.fy], [this.rx, this.ry], [-this.rx, -this.ry]];
      for (const [i0, j0, i1, j1, n] of sides) {
        const [nu, nv] = normals[n];
        if (nv < 0.05 && !this.tilt) continue;
        const pts = [v(i0, j0, 0), v(i1, j1, 0), v(i1, j1, h), v(i0, j0, h)];
        k.poly(pts.map((p) => [p.x, p.y]), nu < -0.05 ? t[1] : nu > 0.05 ? t[2] : t[1]);
      }
      const top = [v(1, 1, h), v(-1, 1, h), v(-1, -1, h), v(1, -1, h)];
      k.poly(top.map((p) => [p.x, p.y]), t[0]);
    });
  }

  /**
   * Augen: zwei Pixel vorne am Kopf, nur wenn das Gesicht zum Betrachter zeigt.
   * @param {number} up Kopfmitte @param {number} r Kopfradius @param {string} [c] @param {number} [fwc] Kopf-Mitte vorne
   */
  eyes(up, r, c = EYE, fwc = 0) {
    const head = this.p(fwc, 0, up);
    for (const side of [-1, 1]) {
      const e = this.p(fwc + r * 0.75, side * r * 0.45, up);
      if (e.d <= head.d + 0.15 * this.scale) continue;
      this.add(head.d + 0.5, () => this.k.px(e.x, e.y, c));
    }
  }

  /**
   * Scheibe (Rad, Rundschild) mit waagrechter Normale n = a·vorne + b·rechts.
   * @param {P3} c Mitte @param {number} a @param {number} b @param {number} r
   * @param {string} front @param {string} back @param {number} [bias]
   */
  disc(c, a, b, r, front, back, bias = 0) {
    const n = Math.hypot(a, b) || 1;
    const nv = ((a * this.fy + b * this.ry) / n);
    const q = this.p(...c);
    const rx = Math.max(1, Math.abs(nv) * r * this.scale);
    this.add(q.d + bias, () => this.k.ellipse(q.x, q.y, rx, r * this.scale, nv >= 0 ? front : back));
  }

  /**
   * Bogen (Waffe) in der Ebene aus vorne und oben, an der Hand h.
   * @param {P3} h Griff @param {number} len Länge @param {number} bulge Wölbung nach vorne
   * @param {number} pull Sehne nach hinten gezogen @param {string} wood @param {string} string
   */
  bow(h, len, bulge, pull, wood, string) {
    /** @type {P3[]} */
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const s = i / 3 - 1;
      pts.push([h[0] + bulge * (1 - s * s), h[1], h[2] + (s * len) / 2]);
    }
    for (let i = 0; i < 6; i++) this.limb(pts[i], pts[i + 1], 1, wood, 0.2);
    /** @type {P3} */
    const mid = [h[0] - pull, h[1], h[2]];
    this.limb(pts[0], mid, 1, string, 0.1);
    this.limb(mid, pts[6], 1, string, 0.1);
  }
}
