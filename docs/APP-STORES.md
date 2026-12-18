# Kobold-Raid in den App Store und Google Play

Stand: 2026-12-18 · Spielversion 0.26.0 · Capacitor 9

Die Apps sind eine dünne Hülle (Capacitor) um genau dieselbe Web-Version.
Der Ordner `app/` enthält alles Nötige:

| Datei | Wozu |
| --- | --- |
| `app/package.json` | eigene Abhängigkeiten (Capacitor) und Befehle, getrennt vom Spiel |
| `app/capacitor.config.json` | App-Name, App-ID `ch.koboldraid.game`, Startbild, Statusleiste |
| `app/android/`, `app/ios/` | fertige Projekte für Android Studio und Xcode (Querformat schon eingestellt) |
| `app/patch-native.mjs` | stellt Querformat + versteckte Statusleiste in beiden Projekten ein |
| `app/assets/` | Vorlagen für Icon und Startbild (aus `tools/make-app-assets.mjs`) |
| `app/store/` | Play-Store-Icon 512×512 und Funktionsgrafik 1024×500 |
| `src/ui/native-app.js` | im Spiel: Querformat sperren, Statusleiste weg, Startbild schliessen |

**App-ID:** `ch.koboldraid.game` – einmal im Store eingetragen, lässt sie sich
**nie mehr ändern**. Wollt ihr eine andere (z. B. `ch.nachname.koboldraid`),
jetzt in `app/capacitor.config.json` ändern und Claude bitten, die Projekte neu
zu erzeugen.

---

## 0. Was ihr braucht

| | Android (Google Play) | iPhone (App Store) |
| --- | --- | --- |
| Computer | Windows, Mac oder Linux | **nur Mac** (macOS mit aktuellem Xcode) |
| Programm | Android Studio (gratis) | Xcode (gratis, Mac App Store) |
| Konto | Google-Play-Entwicklerkonto | Apple Developer Program |
| Gebühr (Stand Ende 2026, **auf der Anmeldeseite prüfen**) | einmalig ca. **25 USD** | **99 USD pro Jahr** (in der Schweiz ca. 99 CHF) |
| Testgeräte | jedes Android-Handy | iPhone mit TestFlight-App |
| Node.js | **Version 24 oder neuer** (https://nodejs.org → «LTS») | dito |

## 1. Einmalig: Projekt auf dem eigenen Computer

1. Node.js 24 LTS installieren: https://nodejs.org → grosser grüner Knopf → Installer durchklicken.
2. Repository herunterladen (GitHub Desktop: **File → Clone repository** → `kobold-raid`).
3. Terminal im Ordner `app` öffnen (Mac: Rechtsklick auf Ordner → «Neues Terminal beim Ordner»;
   Windows: Ordner öffnen, oben in die Adresszeile `cmd` tippen, Enter).
4. Eingeben: `npm install` → Enter. (Lädt Capacitor, ca. 1 Minute.)
5. Icons und Startbilder in allen Grössen erzeugen: `npm run images`
   (macht 74 Android- und 7 iOS-Bilder aus `app/assets/`).

Jedes Mal, wenn sich das Spiel geändert hat: `npm run sync` (kopiert die neue
Web-Version in beide Apps). **Version** in `src/config.js` (`gameVersion`),
`package.json` und `app/package.json` gleich halten – `npm run release-check` prüft das.

---

## 2. Android – Google Play

### 2a Konto anlegen (einmalig, ca. 30 Min. + Wartezeit)
1. https://play.google.com/console → mit einem Google-Konto anmelden
   (am besten ein eigenes Konto für das Spiel).
2. Kontotyp **«Für mich selbst» (Privatperson)** wählen.
3. Name, Adresse, Telefon eingeben. Google verlangt eine **Identitätsprüfung**
   (Foto von ID/Pass) und prüft das Handy per SMS.
4. Gebühr mit Kreditkarte bezahlen (Betrag steht auf dieser Seite).
5. Warten, bis die Prüfung durch ist (Stunden bis wenige Tage, E-Mail kommt).

> Neue **private** Konten müssen vor der Veröffentlichung für alle einen
> **geschlossenen Test mit mindestens 12 Testern über 14 Tage** machen.
> Für den Freundeskreis reicht aber der **interne Test** (Schritt 2d) – dort gilt das nicht.

### 2b App bauen
1. Android Studio installieren: https://developer.android.com/studio → Standard-Installation.
2. Im Terminal (Ordner `app`): `npm run android` → Android Studio öffnet das Projekt.
   Beim ersten Mal lädt es eine Weile (unten rechts Fortschritt; «Gradle Sync» abwarten).
3. Test auf dem eigenen Handy: Handy → Einstellungen → «Über das Telefon» → 7× auf
   «Build-Nummer» tippen → zurück → «Entwickleroptionen» → **USB-Debugging an**.
   Per Kabel anschliessen, auf dem Handy «Zulassen». In Android Studio oben das Handy
   wählen → grünes ▶. Das Spiel startet im Querformat ohne Statusleiste.
4. Für den Store: Menü **Build → Generate Signed App Bundle or APK** → **Android App Bundle** → Next.
5. **Key store path → Create new…**: Speicherort ausserhalb des Projekts
   (z. B. `Dokumente/kobold-raid-upload.jks`), Passwort zweimal, Alias `upload`,
   Gültigkeit 25 Jahre, Name eintragen → OK.
   **Datei und Passwort sicher aufbewahren (z. B. Passwort-Manager)! Nie ins Repository!**
6. Next → **release** → **Create**. Ergebnis: `app/android/app/release/app-release.aab`.

Bei jeder neuen Version in `app/android/app/build.gradle` `versionCode` um 1 erhöhen
und `versionName` auf die Spielversion setzen (z. B. `"0.26.0"`).

### 2c App in der Play Console anlegen
1. **App erstellen** → Name «Kobold-Raid», Standardsprache **Deutsch (Schweiz) – de-CH**,
   **Spiel**, **Kostenlos**, Erklärungen anhaken → **App erstellen**.
2. Links **Dashboard → «App einrichten»** abarbeiten:
   - **Datenschutzerklärung**: `https://geissbuehlerbrun-bit.github.io/kobold-raid/privacy.html`
   - **App-Zugriff**: «Alle Funktionen ohne besonderen Zugriff verfügbar».
   - **Anzeigen**: «Nein, enthält keine Werbung».
   - **Einstufung des Inhalts**: Fragebogen, siehe `docs/STORE-TEXTE.md` Abschnitt 4.
   - **Zielgruppe**: Altersgruppen **13–15, 16–17, 18+** (nicht unter 13 – sonst gelten
     die strengen Familien-Regeln). «Spricht die App Kinder an?» → Nein.
   - **Datensicherheit**: siehe `docs/STORE-TEXTE.md` Abschnitt 5.
   - **Behördliche Apps / Finanzen / Gesundheit**: jeweils Nein.
   - **Store-Eintrag**: Texte aus `docs/STORE-TEXTE.md`, Icon `app/store/play-icon-512.png`,
     Funktionsgrafik `app/store/feature-graphic.png`, mind. 2 Screenshots (Querformat).

### 2d Interner Test für Freunde (bis 100 Personen, ohne Prüfungswartezeit)
1. Links **Testen → Interner Test** → Reiter **Tester** → **E-Mail-Liste erstellen** →
   Gmail-Adressen der Freunde eintragen → Speichern.
2. Reiter **Releases** → **Neuen Release erstellen** → bei «App-Signatur durch Google Play»
   **Weiter** (empfohlen) → `.aab`-Datei hochladen → Versionshinweis «Erster Test» →
   **Weiter** → **Speichern und veröffentlichen**.
3. Reiter **Tester** → unten **Link kopieren** und den Freunden schicken.
   Sie öffnen den Link auf dem Handy, tippen «Akzeptieren» und installieren über Google Play.

---

## 3. iPhone – App Store (nur mit Mac)

### 3a Konto (einmalig)
1. Auf dem iPhone/Mac eine **Apple-ID** mit **Zwei-Faktor-Authentifizierung** haben.
2. https://developer.apple.com/programs/enroll → **Start Your Enrollment** → als **Individual / Einzelperson**.
   Am einfachsten über die **Apple-Developer-App** auf dem iPhone (Konto → Registrieren), dort
   geht die Ausweisprüfung per Kamera.
3. Gebühr bezahlen (Betrag steht dort, jährlich). Bestätigung kommt per E-Mail (bis 48 h).
4. In **App Store Connect** (https://appstoreconnect.apple.com) unter **Business**
   den **EU-Händlerstatus (DSA)** angeben: für ein kostenloses Hobbyprojekt «Kein Händler».
   (Sonst erscheint die App nicht in EU-Ländern.)

### 3b App bauen
1. Xcode aus dem Mac App Store installieren und einmal öffnen (Zusatzkomponenten installieren lassen).
2. Terminal im Ordner `app`: `npm run ios` → Xcode öffnet `App.xcodeproj`.
3. Links oben auf **App** (blaues Symbol) → Ziel **App** → Reiter **Signing & Capabilities**:
   - **Automatically manage signing** an.
   - **Team**: euer Entwickler-Team wählen (vorher: **Xcode → Settings → Accounts → +** mit der Apple-ID).
   - **Bundle Identifier**: `ch.koboldraid.game`.
4. Reiter **General**:
   - **Supported Destinations**: iPad entfernen (–), nur **iPhone** behalten → dann braucht
     ihr keine iPad-Screenshots. (Oder iPad lassen und iPad-Screenshots machen.)
   - **Version** `0.26.0`, **Build** `1` (bei jedem Upload +1).
   - **Device Orientation**: nur **Landscape Left** und **Landscape Right** (ist schon so).
5. Test: iPhone per Kabel anschliessen, oben als Ziel wählen → ▶. Auf dem iPhone beim ersten Mal:
   Einstellungen → Datenschutz & Sicherheit → **Entwicklermodus** an; Einstellungen → Allgemein →
   VPN & Geräteverwaltung → Entwickler vertrauen.
6. Für den Upload: oben als Ziel **Any iOS Device (arm64)** → Menü **Product → Archive**.
   Danach öffnet sich der **Organizer** → **Distribute App** → **App Store Connect** → **Upload** → durchklicken.

### 3c App in App Store Connect anlegen
1. https://appstoreconnect.apple.com → **Apps → + → Neue App**: Plattform iOS, Name «Kobold-Raid»,
   Primärsprache Deutsch, Bundle-ID `ch.koboldraid.game` auswählen, SKU `kobold-raid-001`.
2. **App-Datenschutz**: Datenschutz-URL eintragen und Fragen beantworten (siehe `docs/STORE-TEXTE.md` Abschnitt 5).
3. **Altersfreigabe**: Fragebogen (Abschnitt 4).
4. **Preise**: Gratis. **Verfügbarkeit**: Länder wählen.

### 3d TestFlight für Freunde
1. Nach dem Upload (Schritt 3b.6) dauert die Verarbeitung 10–30 Minuten (E-Mail kommt).
2. **TestFlight**-Reiter → beim Build «Fehlende Konformität» → **Verwaltung** → «Keine Verschlüsselung
   ausser der von Apple» (Standard-HTTPS zählt nicht) → Speichern.
3. **Externe Tests → +** Gruppe «Freunde» → Build hinzufügen → Testinformationen
   (Kurzbeschreibung, Kontakt-E-Mail) → **Zur Prüfung senden** (Beta-Prüfung, meist < 1 Tag).
4. Danach **Öffentlichen Link aktivieren** oder E-Mails der Freunde eintragen.
   Freunde installieren die App **TestFlight** aus dem App Store und öffnen den Link.
   (Interne Tester = Mitglieder eures Teams brauchen keine Prüfung.)

---

## 4. Veröffentlichen für alle (später)

- **Google:** Erst geschlossener Test (12 Tester, 14 Tage), dann **Produktion → Release erstellen**.
- **Apple:** In App Store Connect bei der Version den Build wählen, Screenshots/Texte ausfüllen →
  **Zur Prüfung hinzufügen** → **Zur Prüfung einreichen** (1–3 Tage).
- Typische Ablehnungsgründe: Platzhalter im Impressum/Datenschutz, App stürzt beim Start ab,
  Screenshots zeigen etwas anderes als die App, Namen anderer Spiele in Text oder Schlagwörtern.

## 5. Häufige Fehler

| Problem | Lösung |
| --- | --- |
| `The Capacitor CLI requires NodeJS >=24` | Node.js 24 LTS installieren (Schritt 1) |
| App zeigt weissen Bildschirm | im Ordner `app` `npm run sync` und neu bauen |
| Mehrspieler sagt «Verbindung fehlgeschlagen» | `src/net/firebase-config.js` ausgefüllt? Bei eingeschränktem API-Schlüssel: siehe `docs/VEROEFFENTLICHUNG.md` 5c |
| Hochformat statt Querformat | `node patch-native.mjs` im Ordner `app`, dann neu bauen |
| Xcode: «No signing certificate» | Xcode → Settings → Accounts → Team wählen → «Manage Certificates» → + |
