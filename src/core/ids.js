/**
 * Fortlaufende IDs pro Kampf. Jeder Kampf bekommt einen eigenen Zähler,
 * damit Truppen- und Gebäude-IDs auf allen Geräten gleich vergeben werden
 * (Gleichstand-Regeln in SPEC 9 vergleichen IDs).
 */
export class IdGenerator {
  /**
   * @param {number} [start] erste vergebene ID
   */
  constructor(start = 1) {
    this.next = start;
  }

  /**
   * Nächste freie ID.
   * @returns {number}
   */
  nextId() {
    const id = this.next;
    this.next += 1;
    return id;
  }

  /**
   * Zustand für Snapshot/Prüfsumme.
   * @returns {{next: number}}
   */
  toJSON() {
    return { next: this.next };
  }
}
