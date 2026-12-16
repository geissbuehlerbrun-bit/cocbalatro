# Firebase einrichten (Mehrspieler)

Kobold-Raid nutzt für den Mehrspieler die **Firebase Realtime Database**.
Ohne Einrichtung läuft der Mehrspieler im **Offline-Testmodus**: alle Spieler
leben im selben Browser-Tab (gut zum Ausprobieren mit `?fake=2`).

Dauer: etwa 10 Minuten. Kosten: keine (Gratis-Tarif «Spark» reicht).

## 1. Projekt anlegen
1. https://console.firebase.google.com öffnen und mit einem Google-Konto anmelden.
2. **«Projekt erstellen»** (bzw. «Add project») antippen.
3. Name eingeben, z. B. `kobold-raid` → Weiter.
4. Google Analytics **ausschalten** (brauchen wir nicht) → «Projekt erstellen».
5. Warten, bis «Ihr neues Projekt ist bereit» erscheint → Weiter.

## 2. Realtime Database aktivieren
1. Links im Menü: **Erstellen → Realtime Database** (nicht «Firestore»!).
2. **«Datenbank erstellen»**.
3. Standort: **Belgien (europe-west1)** → Weiter.
4. **«Im gesperrten Modus starten»** wählen → Aktivieren.
   (Gesperrt ist richtig: unsere eigenen Regeln kommen in Schritt 5.)
5. Oben steht jetzt die Adresse der Datenbank, z. B.
   `https://kobold-raid-default-rtdb.europe-west1.firebasedatabase.app` – merken.

## 3. Anonyme Anmeldung aktivieren
1. Links: **Erstellen → Authentication** → «Los gehts».
2. Reiter **«Sign-in method»** → **«Anonym»** antippen.
3. Schalter **Aktivieren** → Speichern.
   (Spieler brauchen so kein Konto; jedes Gerät bekommt eine eigene, zufällige ID.)

## 4. Web-App registrieren und Konfiguration kopieren
1. Oben links aufs **Zahnrad → Projekteinstellungen**.
2. Unten bei «Meine Apps» das Symbol **`</>`** (Web) antippen.
3. App-Name, z. B. `kobold-raid-web`. «Firebase Hosting» **nicht** ankreuzen → «App registrieren».
4. Es erscheint ein Code-Block mit `const firebaseConfig = { … };`.
   Den Teil **zwischen den geschweiften Klammern inklusive Klammern** kopieren.
5. Datei `src/net/firebase-config.js` öffnen und `null` ersetzen:

```js
export const FIREBASE_CONFIG = {
  apiKey: 'AIza…',
  authDomain: 'kobold-raid.firebaseapp.com',
  databaseURL: 'https://kobold-raid-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'kobold-raid',
  storageBucket: 'kobold-raid.appspot.com',
  messagingSenderId: '123…',
  appId: '1:123…:web:abc…',
};
```

**Wichtig:** Fehlt `databaseURL`, die Adresse aus Schritt 2.5 von Hand ergänzen.

Diese Werte dürfen im Repository stehen: Firebase-Web-Schlüssel sind nicht
geheim. Die Sicherheit kommt allein aus den Regeln (Schritt 5).

## 5. Sicherheitsregeln hochladen
1. **Realtime Database → Reiter «Regeln»**.
2. Den ganzen Inhalt dort löschen.
3. Den ganzen Inhalt von `database.rules.json` (im Hauptordner des Projekts) einfügen.
4. **«Veröffentlichen»** antippen.

Was die Regeln erlauben:
- Lesen und Schreiben nur für **Mitglieder** eines Raums (wer in `players` steht).
- `meta`, `match` und `hostState` schreibt **nur der Host**. Ist der Host getrennt oder sein Herzschlag älter als 5 s, darf ein Mitglied übernehmen (Rest von `meta` bleibt gleich).
- `hostState` (voller Zustand für einen neuen Host) liest nur der Host.
- Den Raum löschen darf der Host nach Match-Ende; abgelaufene Räume jeder.
- Andere Spielversion (`meta.version`) → kein Beitritt.
- Jeder Spieler schreibt nur **seinen eigenen** Eintrag `players/{uid}` und `ready/{uid}`.
- Aktionen, Kampf-Eingaben und Pings nur mit der **eigenen uid**, nie überschreiben.
- Schnappschüsse und Kampf-Resultate nur fürs **eigene Team** (oder vom Host).
- Beitreten nur in der Lobby; Codes nur aus den 24 eindeutigen Buchstaben.
- Räume gelten **6 Stunden**; danach ist der Code frei und der alte Inhalt gesperrt.
- Dorf und Armee der Gegenseite (`match/sides/…`) sind bis zum PvP **nicht lesbar**, Snapshots erst ab der Sperre.
- Aktionen liest nur der Host; Kampf-Eingaben und -Ergebnisse nur für die eigene Seite.

Bei jeder Änderung an `database.rules.json` diesen Schritt wiederholen.
**Wichtig (Prompt 22):** Die Regeln wurden wieder erweitert (Host-Herzschlag, Host-Wechsel, `hostState`, `dropped`, Aufräumen, Version als Text). Bitte neu einfügen und veröffentlichen.
`database.rules.json` wird mit `node tools/make-rules.mjs` erzeugt. Bitte dort ändern, nicht in der JSON-Datei.

## 6. Domain freigeben
Läuft das Spiel auf einer eigenen Adresse (z. B. GitHub Pages `name.github.io`):
**Authentication → Einstellungen → Autorisierte Domains → Domain hinzufügen**.
`localhost` ist schon eingetragen.

## 7. Prüfen
1. Spiel öffnen → **Mehrspieler**. Oben steht jetzt «Online» statt «Offline-Testmodus».
2. Raum erstellen, Code auf einem zweiten Gerät eingeben.
3. In der Firebase-Konsole unter **Realtime Database → Daten** erscheint `rooms/ABCD/…`.

## Testen ohne zweites Gerät: `?fake=N`
Mit `?fake=1` spielt ein Bot im Raum «1 gegen 1» das ganze Match mit (bauen, Bereit, angreifen).
Mit `?fake=3` und «2 gegen 2» spielen drei Bots: der Partner und die beiden Gegner, jeder in einem eigenen Web-Worker.
Mit Firebase meldet sich jeder Worker als eigener anonymer Benutzer an.
An die Adresse `?fake=2` anhängen (z. B. `index.html?fake=3`): Nach dem Erstellen
oder Beitreten treten bis zu 3 Bots dem Raum bei. Ein Tipp auf eine Bot-Zeile
trennt bzw. verbindet ihn (grauer/grüner Punkt). Mit Firebase hat jeder Bot
eine eigene anonyme Anmeldung, ohne Firebase läuft alles im Speicher.

## Regeln lokal prüfen (für Entwickler)
Braucht Node 18+ und Java 11+.

```sh
npm i --no-save firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10.12.2
npx firebase emulators:exec --only database --project demo-kobold "node tools/rules-emulator.mjs"
```

Das Skript spielt Erstellen, Beitreten, fremde Schreibversuche, Host-Wechsel und
Ablauf nach 6 h gegen die echten Regeln durch, dazu ein Stück Netz-Match mit
echtem Host, Client und Bot (50 Prüfungen).

## Häufige Fehler
| Meldung | Ursache |
| --- | --- |
| «Verbindung fehlgeschlagen» | `databaseURL` fehlt oder Anonyme Anmeldung nicht aktiviert |
| `permission_denied` in der Konsole | Regeln nicht veröffentlicht (Schritt 5) |
| `auth/unauthorized-domain` | Domain fehlt (Schritt 6) |
| Firebase lädt nicht | Gerät offline oder Werbeblocker sperrt `gstatic.com` |
