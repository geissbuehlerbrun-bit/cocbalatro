/**
 * UI-Ereignisse für Ton und Haptik (Prompt 23). Knöpfe und Meldungen rufen
 * nur diese Haken auf; main.js verbindet sie mit src/audio. So kennt die
 * Bedienung den Ton nicht direkt (und Tests laufen ohne Audio).
 */
export const UI_EVENTS = {
  /** Ein Knopf wurde gedrückt. */
  press: () => {},
  /** Eine Fehlermeldung erscheint (Toast). */
  error: () => {},
  /** Kurze Vibration (z. B. Tipp in die rote Zone). @param {number | number[]} _pattern */
  vibrate: (_pattern) => {},
  /** Eine Beute-Münze ist angekommen (step = wievielte in Folge). @param {number} _step */
  coin: (_step) => {},
  /** Ein Stern wurde im Kampf verdient (Effekt-Rückmeldung). */
  starBurst: () => {},
};
