/**
 * Zentrale Pointer-Verarbeitung (Maus, Touch, Stift).
 * Gibt Ereignisse in Spielkoordinaten weiter und kennt alle aktiven Finger,
 * damit Szenen später Zwei-Finger-Gesten (Zoom) auswerten können.
 */

/**
 * @typedef {object} PointerInfo
 * @property {number} id
 * @property {number} x  Spielkoordinate
 * @property {number} y  Spielkoordinate
 */

/**
 * @typedef {object} GamePointerEvent
 * @property {'down'|'move'|'up'|'cancel'} type
 * @property {number} id          Pointer-ID dieses Ereignisses
 * @property {number} x
 * @property {number} y
 * @property {boolean} isPrimary  erster Finger bzw. Maus
 * @property {PointerInfo[]} pointers alle gerade gedrückten Pointer
 */

/**
 * Hängt Pointer-Listener an das Canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {(clientX: number, clientY: number) => {x: number, y: number}} toGame
 * @param {(event: GamePointerEvent) => void} dispatch
 */
export function attachPointerInput(canvas, toGame, dispatch) {
  /** @type {Map<number, PointerInfo>} */
  const active = new Map();

  /**
   * @param {PointerEvent} e
   * @param {GamePointerEvent['type']} type
   */
  function emit(e, type) {
    if ((type === 'up' || type === 'move') && !active.has(e.pointerId) && e.pointerType !== 'mouse') return;
    const { x, y } = toGame(e.clientX, e.clientY);
    if (type === 'down' || (type === 'move' && active.has(e.pointerId))) {
      active.set(e.pointerId, { id: e.pointerId, x, y });
    }
    const pointers = [...active.values()];
    if (type === 'up' || type === 'cancel') active.delete(e.pointerId);
    dispatch({ type, id: e.pointerId, x, y, isPrimary: e.isPrimary, pointers });
  }

  /** Alle gemerkten Finger als «cancel» melden (verlorene «up»-Ereignisse). */
  function cancelAll() {
    for (const p of [...active.values()]) {
      active.delete(p.id);
      dispatch({ type: 'cancel', id: p.id, x: p.x, y: p.y, isPrimary: false, pointers: [...active.values()] });
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // Erster Finger auf dem Glas: andere gemerkte Finger sind Geister
    // (ihr «up» ging verloren, z. B. bei einer Benachrichtigung)
    if (e.isPrimary && active.size > 0) cancelAll();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* Pointer schon weg */ }
    emit(e, 'down');
  });
  canvas.addEventListener('pointermove', (e) => {
    e.preventDefault();
    emit(e, 'move');
  });
  canvas.addEventListener('pointerup', (e) => {
    e.preventDefault();
    emit(e, 'up');
  });
  canvas.addEventListener('pointercancel', (e) => { if (active.has(e.pointerId)) emit(e, 'cancel'); });
  // Capture verloren ohne «up» (System-Geste, Fensterwechsel): als Abbruch melden
  canvas.addEventListener('lostpointercapture', (e) => { if (active.has(e.pointerId)) emit(e, 'cancel'); });
  // App im Hintergrund oder Fenster verliert den Fokus: alle Finger loslassen
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') cancelAll(); });
  window.addEventListener('blur', cancelAll);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}
