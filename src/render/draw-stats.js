/**
 * Zähler fürs Zeichnen (Prompt 25, Entwicklermodus): wie viele Sprites in
 * diesem Bild kopiert wurden, wie viele Partikel leben und wie viele
 * A*-Suchen der gezeigte Kampf bisher gebraucht hat. Die Anzeige liest
 * und setzt die Bild-Zähler zurück (src/ui/perf-meter.js).
 */
export const DRAW_STATS = {
  /** Sprite-Kopien (drawImage) in diesem Bild */
  sprites: 0,
  /** lebende Partikel im zuletzt gezeichneten Kampf */
  particles: 0,
  /** Raster des zuletzt gezeichneten Kampfs (für A*-Suchen pro Sekunde) */
  /** @type {{pathSearches: number} | null} */
  grid: null,
  /** Neuaufbauten der statischen Ebene (Boden + Gebäude) */
  staticRebuilds: 0,
};
