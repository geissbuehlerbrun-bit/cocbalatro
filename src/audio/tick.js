/**
 * Kurzes «Tick»-Geräusch (letzte Sekunden der Bauphase), mit Web Audio
 * erzeugt, ohne Sound-Datei. Browser erlauben Ton erst nach einer
 * Berührung: unlockAudio() beim ersten Tippen aufrufen.
 */

/** @type {AudioContext | null} */
let audio = null;

/** Nach der ersten Berührung aufrufen (danach darf Ton spielen). */
export function unlockAudio() {
  if (typeof window === 'undefined') return;
  const Ctx = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
  if (!Ctx) return;
  audio ??= new Ctx();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
}

/**
 * Ein kurzer Klick.
 * @param {boolean} [high] höherer Ton (letzte 5 Sekunden)
 */
export function playTick(high = false) {
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'square';
  osc.frequency.value = high ? 1320 : 880;
  gain.gain.setValueAtTime(0.06, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.06);
}
