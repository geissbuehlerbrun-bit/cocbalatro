/**
 * Stellt in den von Capacitor erzeugten Projekten (android/, ios/) das
 * Querformat und das Ausblenden der Statusleiste ein. Kann beliebig oft
 * laufen (ändert nur, was noch fehlt). Aufruf (im Ordner app/):
 *   node patch-native.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const LANDSCAPE = `<array>
\t\t<string>UIInterfaceOrientationLandscapeLeft</string>
\t\t<string>UIInterfaceOrientationLandscapeRight</string>
\t</array>`;

/** @param {string} file @param {(s: string) => string} change */
function patch(file, change) {
  if (!existsSync(file)) { console.log(`– ${file} gibt es (noch) nicht, übersprungen`); return; }
  const before = readFileSync(file, 'utf8');
  const after = change(before);
  if (after !== before) { writeFileSync(file, after); console.log(`✓ ${file} angepasst`); } else console.log(`✓ ${file} schon richtig`);
}

// Android: Aktivität nur im Querformat (beide Richtungen), Vollbild-Thema
patch('android/app/src/main/AndroidManifest.xml', (s) => {
  if (s.includes('android:screenOrientation=')) return s.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="sensorLandscape"');
  return s.replace(/<activity(\s)/, '<activity android:screenOrientation="sensorLandscape"$1');
});

// iOS: nur Querformat (iPhone und iPad), Statusleiste beim Start aus, iPad Vollbild
patch('ios/App/App/Info.plist', (s) => {
  for (const key of ['UISupportedInterfaceOrientations', 'UISupportedInterfaceOrientations~ipad']) {
    const re = new RegExp(`(<key>${key.replace('~', '~')}</key>\\s*)<array>[\\s\\S]*?</array>`);
    if (re.test(s)) s = s.replace(re, `$1${LANDSCAPE}`);
    else s = s.replace(/<dict>/, `<dict>\n\t<key>${key}</key>\n\t${LANDSCAPE}`);
  }
  /** @param {string} key */
  const setTrue = (key) => {
    const re = new RegExp(`<key>${key}</key>\\s*<(true|false)/>`);
    s = re.test(s) ? s.replace(re, `<key>${key}</key>\n\t<true/>`) : s.replace(/<dict>/, `<dict>\n\t<key>${key}</key>\n\t<true/>`);
  };
  setTrue('UIStatusBarHidden');
  setTrue('UIRequiresFullScreen');
  return s;
});
