# Release-Checkliste Kobold-Raid

Vor jeder Veröffentlichung (Web und Stores) abhaken. Version: `______` · Datum: `______`

## Pflicht

- [ ] **Alle Balancing-Zielwerte ✓** – `node tools/bot-test.mjs --matches 2000 --lives 3` und `--lives 1`;
      Tabelle in `docs/balance-report.md` ohne ✗ (Zielwerte: SPEC 13).
      *Stand 0.26.0: 26/36 bzw. 16/35 erfüllt – noch nicht erfüllt, siehe SPEC 17.*
- [ ] **20 echte Matches ohne Absturz und ohne Desync** – auf echten Geräten über Firebase,
      gemischt 1 gegen 1 und 2 gegen 2; nach jedem Match im Entwicklermodus das Netz-Log
      auf «Desync» prüfen. Strichliste: `____ / 20`
- [ ] **30+ FPS auf altem Handy** – Entwicklermodus (5× aufs Logo), Sandbox → «Stresstest»;
      Anzeige oben rechts bleibt ≥ 30 FPS. Gerät/Jahrgang: `______________`
- [ ] **Offline-Start Einzelspieler** – Spiel einmal online öffnen, dann Flugmodus an,
      Spiel neu öffnen → Titel erscheint → Einzelspieler-Match startet und läuft.
- [ ] **Wiederverbinden funktioniert** – im Online-Match WLAN 20 s aus und wieder an → Spiel geht weiter;
      App ganz schliessen und neu öffnen → «Match läuft noch – zurück ins Spiel?» → klappt.
- [ ] **Datenschutzerklärung + Impressum erreichbar** – im Spiel Titel → Credits → «Datenschutz» und
      «Impressum» öffnen; keine `[Platzhalter]` mehr; Adresse in den Stores eingetragen.
- [ ] **Versionsnummer erhöht** – `gameVersion` in `src/config.js`, `package.json`, `app/package.json`,
      Android `versionName` + `versionCode`, iOS Version + Build. `npm run release-check` ist grün;
      Titel zeigt unten rechts die neue Version.

## Automatisch (GitHub Action, muss grün sein)

- [ ] `npm test` (alle Testdateien)
- [ ] `npm run check` (Spielwerte)
- [ ] `npm run layouts` (Kobold-Layouts)
- [ ] `npm run release-check` (Firebase-Regeln ohne offenen Zugriff, Versionen, Seiten vorhanden)

## Einmalig vor der ersten Veröffentlichung

- [ ] Datenschutzerklärung von einer Fachperson geprüft
- [ ] Repository umbenannt (kein `cocbalatro` in der Adresse), `CLAUDE.md` ohne fremde Spielenamen
- [ ] Ähnlichkeiten aus `docs/VEROEFFENTLICHUNG.md` («Prüfung auf fremde Marken») entschieden
- [ ] Firebase: Regeln veröffentlicht, Domain autorisiert, Spark-Tarif oder Budget-Warnung
- [ ] `src/net/firebase-config.js` ausgefüllt (sonst nur Offline-Testmodus)
- [ ] Stores: Datenschutz-Angaben und Altersfreigabe ausgefüllt (`docs/STORE-TEXTE.md`)
