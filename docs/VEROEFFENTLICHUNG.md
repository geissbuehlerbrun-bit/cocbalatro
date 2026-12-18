# Kobold-Raid veröffentlichen – Web-Version (GitHub Pages)

Stand: 2026-12-18 · Spielversion 0.26.0

Was der Code schon kann (erledigt von Claude):

| Teil | Wo |
| --- | --- |
| GitHub Action: Tests → nur bei Erfolg auf GitHub Pages | `.github/workflows/pages.yml` |
| Webseite zusammenstellen (nur Spieldateien, keine Doku/Werkzeuge) | `tools/build-site.mjs` (`npm run site`) |
| Release-Prüfung: Firebase-Regeln ohne offenen Zugriff, Versionen gleich, Datenschutz/Impressum/Lizenzen da | `tools/check-release.mjs` (`npm run release-check`) |
| Versionsnummer unten rechts im Titel, gleich wie `meta.version` im Mehrspieler | `CONFIG.net.gameVersion` |
| Datenschutzerklärung DE + EN | `privacy.html` |
| Impressum mit Platzhaltern | `impressum.html` |
| Lizenzen + Credits-Bildschirm (Titel → oben links «Credits») | `LICENSES/`, `src/ui/menus/credits-scene.js` |

Unten steht, was **ihr** klicken müsst. Alles, was mit `[ … ]` markiert ist,
müsst ihr selbst ausfüllen.

---

## Schritt 1 – Platzhalter ausfüllen (du, 10 Min.)

In diesen Dateien die gelb markierten `[ … ]` ersetzen:

1. `impressum.html`: Name, Adresse, E-Mail, Namen der Entwickler.
2. `privacy.html`: dieselben Angaben (kommen zweimal vor: Deutsch und Englisch) und «12 Monate».
3. `src/ui/texts.js` → Abschnitt `credits` → Zeile `'Idee und Entwicklung: [NAMEN EINTRAGEN]'`.
4. Danach im Terminal: `node tools/update-sw.mjs` und `npm test`.

Tipp: Für die E-Mail eine eigene Adresse anlegen (z. B. `koboldraid@…`), nicht die private.

> **Wichtig:** Die Datenschutzerklärung ist eine sorgfältige Vorlage, **keine
> Rechtsberatung**. Lass sie vor der Veröffentlichung von einer Fachperson
> (Anwalt/Anwältin für Datenschutz, z. B. über eine Rechtsschutzversicherung
> oder die Beratung deiner Kantonalbank/des Beobachters) prüfen – vor allem,
> wenn Spieler aus der EU oder Kinder mitspielen.

## Schritt 2 – Repository umbenennen (Marius, 1 Min., empfohlen)

Der Name `cocbalatro` steckt in der öffentlichen Adresse
(`geissbuehlerbrun-bit.github.io/cocbalatro`) und spielt auf zwei fremde Marken an.

1. Auf github.com das Repository öffnen.
2. Oben **Settings** (Zahnrad) → Feld **Repository name** → `kobold-raid` → **Rename**.
3. Neue Adresse des Spiels: `https://geissbuehlerbrun-bit.github.io/kobold-raid/`.
   Alte Links leitet GitHub automatisch weiter. Lokale Kopien funktionieren weiter.

## Schritt 3 – GitHub Pages einschalten (Marius, 2 Min.)

Nur der Besitzer (Marius) kann das, weil du «nur» Mitarbeiter bist.

1. Im Repository oben **Settings** → links **Pages**.
2. Bei **Build and deployment → Source** die Auswahl **GitHub Actions** wählen
   (nicht «Deploy from a branch»). Speichern ist nicht nötig.
3. Fertig. Die Webseite kommt automatisch beim nächsten Push auf `main`.

## Schritt 4 – Änderungen auf `main` bringen (du oder Marius, 3 Min.)

Die Arbeit liegt auf dem Branch `claude/magical-brown-1twinr`.

1. Auf github.com im Repository oben auf **Pull requests** → **New pull request**.
2. **base:** `main` · **compare:** `claude/magical-brown-1twinr` → **Create pull request**.
3. Titel z. B. «Veröffentlichung 0.26.0» → **Create pull request** → **Merge pull request** → **Confirm merge**.
4. Oben auf **Actions** klicken: Der Lauf «Tests und GitHub Pages» startet.
   - Grüner Haken ✓ beim Job **test** und **deploy** → online.
   - Rotes ✗ → Lauf anklicken → roten Schritt aufklappen; es wird **nichts**
     veröffentlicht. Fehlermeldung an Claude geben.
5. Spiel öffnen: `https://geissbuehlerbrun-bit.github.io/kobold-raid/` (bzw. `/cocbalatro/`).
   Unten rechts im Titel muss `v0.26.0` stehen.

Später: jedes Mal, wenn etwas auf `main` gepusht wird, läuft das automatisch
(oder von Hand: **Actions → Tests und GitHub Pages → Run workflow**).

## Schritt 5 – Firebase für die echte Adresse vorbereiten (Besitzer des Firebase-Projekts, 15 Min.)

Falls Firebase noch gar nicht eingerichtet ist: zuerst `docs/FIREBASE.md` Schritte 1–5.
`src/net/firebase-config.js` ist im Moment noch `null` → das Spiel läuft online
nur im Offline-Testmodus, bis dort die Konfiguration steht.

### 5a Regeln (Produktion) prüfen
Die Regeln sind gesperrt: Wurzel `.read`/`.write` = `false`, alle 34 Lese-/Schreibregeln
verlangen eine Anmeldung (`auth != null`) und dazu Mitgliedschaft im Raum.
Das prüft `npm run release-check` bei jedem Push automatisch.

In der Konsole sicherstellen, dass **genau diese** Regeln aktiv sind:
1. https://console.firebase.google.com → Projekt → **Realtime Database** → Reiter **Regeln**.
2. Steht dort etwas wie `".read": true` oder ein Banner «Ihre Sicherheitsregeln sind öffentlich»?
   → Inhalt löschen, ganzen Inhalt von `database.rules.json` einfügen → **Veröffentlichen**.
3. Im Reiter **Regeln** oben auf **Regel-Playground** (Rules Playground): Typ «Lesen»,
   Pfad `/`, **Authentifiziert: aus** → «Ausführen» muss **Abgelehnt** zeigen.

### 5b Autorisierte Domain eintragen
1. **Authentication** → Reiter **Einstellungen** → **Autorisierte Domains**.
2. **Domain hinzufügen** → `geissbuehlerbrun-bit.github.io` → Hinzufügen.
   (Nur die Domain, ohne `https://` und ohne `/kobold-raid`.)
3. `localhost` muss drinbleiben (wird von der Android-App gebraucht).

### 5c API-Schlüssel auf eure Adresse beschränken (empfohlen)
Der Web-Schlüssel ist nicht geheim, aber so kann ihn niemand auf fremden Seiten benutzen.
1. https://console.cloud.google.com → oben dasselbe Projekt wählen.
2. **APIs & Dienste → Anmeldedaten** → bei «API-Schlüssel» den Schlüssel «Browser key (auto created by Firebase)» anklicken.
3. **Anwendungseinschränkungen → Websites**, dann hinzufügen:
   `https://geissbuehlerbrun-bit.github.io/*` und `http://localhost/*`.
   → **Speichern**.
   Für die Store-Apps später einen **zweiten** Schlüssel ohne Website-Einschränkung,
   aber mit **API-Einschränkungen** (nur «Identity Toolkit API» und «Firebase Realtime Database API») anlegen
   – oder diesen Schritt weglassen, bis die Apps kommen.

### 5d Kosten im Griff behalten
- Bleibt beim **Spark-Tarif (gratis)**. Dort kann **nichts** kosten: bei Überschreitung
  hört die Datenbank für den Rest des Monats einfach auf (Limits: 100 gleichzeitige
  Verbindungen, 1 GB gespeichert, 10 GB Download pro Monat – unten links prüfen unter
  **Nutzung und Abrechnung → Details und Einstellungen**, weil Google die Limits ändern kann).
  Für Freunde-Runden reicht das bei Weitem.
- Nutzung anschauen: **Realtime Database → Reiter Nutzung** (Verbindungen, Downloads, Speicher).
- Nur falls ihr auf **Blaze** (Bezahlung nach Verbrauch) wechselt:
  **Zahnrad → Nutzung und Abrechnung → Details und Einstellungen → Budgetbenachrichtigung erstellen**
  (Google Cloud Billing → **Budgets und Benachrichtigungen** → Budget z. B. 5 CHF, Warnungen bei
  50 %, 90 %, 100 % per E-Mail). Achtung: ein Budget **stoppt nichts**, es warnt nur.

### 5e Aufräumen (einmal im Monat, 1 Min.)
Firebase löscht Daten nicht von selbst. Beendete Räume löscht der Host nach 10 Minuten;
verlassene Räume sind nach 6 Stunden gesperrt, liegen aber noch da.
Darum steht in der Datenschutzerklärung «spätestens nach 30 Tagen»:
1. **Realtime Database → Daten** → Maus über `rooms` → **×** (Löschen) → bestätigen.
   Am besten nachts, wenn niemand spielt (laufende Matches würden abbrechen).
2. **Authentication → Benutzer**: anonyme Benutzer, deren «Zuletzt angemeldet» älter als
   12 Monate ist, auswählen und löschen.

---

## Prüfung auf fremde Marken (Clash of Clans, Polytopia, Balatro)

Gesucht im ganzen Code und allen Texten. **Nicht gefunden:** «Elixier/Elixir»,
«Clan», «Barbar», «Goblin», «Juwel/Gem», «Trophäe», «P.E.K.K.A», «Supercell»,
«Polytopia», «Joker», «Blind», Bilder oder Sounds aus fremden Spielen (alles wird im
Code gezeichnet bzw. synthetisiert). Die Ressourcen heissen **Gold** und **Energie**.

Diese Stellen sind **ähnlich** und solltet ihr bewusst entscheiden
(🔴 ändern empfohlen · 🟠 prüfen · 🟢 unproblematisch, gängige Begriffe):

| | Stelle | Warum ähnlich | Vorschlag |
| --- | --- | --- | --- |
| 🔴 | Repository-Name `cocbalatro` (und damit die Pages-Adresse) | «coc» + «balatro» = zwei fremde Spielenamen | umbenennen in `kobold-raid` (Schritt 2) |
| 🔴 | `CLAUDE.md` Zeile 5: «(wie Clash of Clans + Balatro-Ablauf)» (`README.md` ist schon umgeschrieben) | öffentlich lesbar im Repo; wirkt wie Anlehnung/Werbung mit fremder Marke | eure Regeldatei, darum nicht von Claude geändert: z. B. «(Basenbau und Raids in Runden)». Nie in Store-Texten oder Schlagwörtern verwenden |
| 🟠 | **Heiler**: fliegende Fee mit hellem Haar und Flügeln, heilt nur Bodentruppen | Aussehen **und** Rolle fast gleich wie die «Heilerin» in Clash of Clans | Aussehen ändern (z. B. Kobold-Schamane auf Riesenmotte oder Laterne-Geist) |
| 🟠 | **Steingolem**, der beim Tod in 2 Mini-Golems zerfällt | gleiche Mechanik wie «Golem/Golemiten» | Zerfall in Steinbrocken-Schwarm (3 kleine «Geröllis») oder anderer Name/Look |
| 🟠 | **Bombenballon**, greift nur Verteidigungen an | gleiche Rolle wie «Ballon» (CoC) | Look schon eigen (kein Totenkopf-Ballon nötig); Name z. B. «Brandzeppelin» oder «Fass-Ballon» |
| 🟠 | **Sprengmeister** mit Fass, sprengt Mauern | Rolle wie «Mauerbrecher» | Look ist eigen (kein Skelett) → ok, Name ist eigen |
| 🟠 | **Blitzturm**, versteckt bis Truppen nah sind | wie «Verborgenes Tesla» | Name ist eigen; Mechanik allein ist nicht schützbar → ok |
| 🟠 | Gebäudenamen **Rathaus, Kaserne, Armeelager, Labor, Goldmine, Goldlager, Mörser, Luftabwehr, Kanone, Bogenturm** | dieselben deutschen Namen wie im deutschen Clash of Clans | Einzeln sind es Alltagswörter (nicht schützbar). Zusammen wirkt es aber wie eine Kopie. Ideen: Rathaus → «Häuptlingshalle», Armeelager → «Feldlager», Labor → «Tüftlerwerkstatt», Luftabwehr → «Flakturm», Bogenturm → «Schützenturm» |
| 🟠 | **3 Sterne** (50 % · Rathaus · 100 %) und Prozentanzeige | genau dasselbe Wertungssystem | Regeln sind nicht geschützt; optisch eigene Sterne (sind es) → ok, bewusst lassen |
| 🟠 | Fallen **Bombe**, **Federfalle**, **Luftmine** | wie «Bombe», «Springfalle», «Suchende Luftmine» | Federfalle/Luftmine umbenennen (z. B. «Schleuderbrett», «Funkenmine») |
| 🟠 | Begriff **«Ante»** und Ablauf (Ante mit 3 Stufen, Boss-Runde «Blutmond») | «Ante» ist der Rundenbegriff aus Balatro | «Ante» ist ein allgemeiner Poker-Begriff → rechtlich ok. Wer ganz sicher sein will: «Runde» oder «Mondzyklus» |
| 🟢 | Krieger, Bogenschütze, Magier, Katapult, Greif, Ballista, Flammenwerfer, Mauer | allgemeine Fantasy-Begriffe, eigene Pixel-Art | lassen |
| 🟢 | Polytopia | keine Begriffe, keine Grafik übernommen | – |

Die Truppen-Bilder sind eigene Pixel-Figuren (Kapuze, Spitzhut, Fässchen, Schal in Spielerfarbe).
Bitte trotzdem einmal in **Sandbox → Galerie** neben die Original-Figuren halten:
Der **Krieger** (breit, Rundschild) und die **Heiler-Fee** sind am nächsten dran.

Rechtlicher Hinweis: Spielmechaniken sind in der Schweiz/EU grundsätzlich frei,
geschützt sind Namen (Marken), Bilder, Figuren, Musik und Texte. Dies ist keine Rechtsberatung.
