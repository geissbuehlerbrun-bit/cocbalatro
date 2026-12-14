/**
 * Firebase-Web-Konfiguration (Prompt 19). Anleitung: docs/FIREBASE.md.
 *
 * So eintragen: in der Firebase-Konsole unter Projekteinstellungen → «Meine
 * Apps» → Web-App den Block «const firebaseConfig = { … }» kopieren und hier
 * statt «null» einsetzen, zum Beispiel:
 *
 *   export const FIREBASE_CONFIG = {
 *     apiKey: 'AIza…',
 *     authDomain: 'kobold-raid-xxxx.firebaseapp.com',
 *     databaseURL: 'https://kobold-raid-xxxx-default-rtdb.europe-west1.firebasedatabase.app',
 *     projectId: 'kobold-raid-xxxx',
 *     storageBucket: 'kobold-raid-xxxx.appspot.com',
 *     messagingSenderId: '1234567890',
 *     appId: '1:1234567890:web:abcdef',
 *   };
 *
 * Diese Werte sind nicht geheim und dürfen ins Repository: die Sicherheit
 * kommt aus den Regeln in database.rules.json.
 * Solange hier «null» steht, läuft der Mehrspieler im Offline-Testmodus
 * (Datenbank im Browser nachgebaut, nur zusammen mit ?fake=N sinnvoll).
 */

/** @type {Record<string, string> | null} */
export const FIREBASE_CONFIG = null;
