/**
 * Store-App (Capacitor, Ordner app/): in der App Querformat sperren,
 * Statusleiste ausblenden und den Startbildschirm schliessen. Im Browser
 * tut diese Datei nichts. Die Plugins kommen über window.Capacitor.Plugins
 * (kein Build-Schritt nötig).
 */

/** @returns {any} Capacitor-Brücke oder null */
function bridge() {
  const cap = /** @type {any} */ (globalThis).Capacitor;
  return cap?.isNativePlatform?.() ? cap : null;
}

/** @returns {boolean} läuft als Store-App */
export function isNativeApp() {
  return bridge() !== null;
}

/** Querformat, ohne Statusleiste, Startbild weg. Fehler werden ignoriert. */
export async function setupNativeApp() {
  const cap = bridge();
  if (!cap) return;
  const P = cap.Plugins ?? {};
  const tries = [
    () => P.ScreenOrientation?.lock({ orientation: 'landscape' }),
    () => P.StatusBar?.setOverlaysWebView({ overlay: true }),
    () => P.StatusBar?.hide(),
    () => P.SplashScreen?.hide(),
  ];
  for (const t of tries) {
    try { await t(); } catch { /* Plugin fehlt oder Gerät kann es nicht */ }
  }
  // nach dem Zurückholen aus dem Hintergrund zeigt Android die Leiste oft wieder
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') P.StatusBar?.hide()?.catch?.(() => {});
  });
}
