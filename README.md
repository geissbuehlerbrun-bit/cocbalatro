# Kobold-Raid

Multiplayer-Strategiespiel fürs Handy im Querformat: Basenbau und Raids in Runden (Ante, Blutmond).
Reines JavaScript, HTML5 Canvas, kein Build-Schritt.

- Regeln und Zahlen: [docs/SPEC.md](docs/SPEC.md)
- Regeln für die Entwicklung: [CLAUDE.md](CLAUDE.md)

## Lokal starten

Das Spiel nutzt ES-Module, deshalb muss es über einen kleinen Webserver laufen
(Doppelklick auf `index.html` funktioniert **nicht**).

**Variante A – Node.js** (im Projektordner):

```bash
npx serve .
```

Dann im Browser `http://localhost:3000` öffnen.

**Variante B – VS Code:** Erweiterung «Live Server» installieren, `index.html`
öffnen und unten rechts auf «Go Live» klicken (öffnet `http://127.0.0.1:5500`).

## Auf dem Handy testen (gleiches WLAN)

1. Computer und Handy im selben WLAN.
2. IP-Adresse des Computers herausfinden:
   - Windows: `ipconfig` → «IPv4-Adresse», z. B. `192.168.1.23`
   - macOS: `ipconfig getifaddr en0`
   - Linux: `hostname -I`
3. Auf dem Handy im Browser `http://192.168.1.23:3000` öffnen
   (bei Live Server Port `5500`).
4. Handy quer halten. Im Hochformat erscheint «Bitte Handy drehen».

Falls die Seite nicht lädt: Die Firewall des Computers muss den Port erlauben.
`npx serve .` zeigt die Netzwerk-Adresse beim Start meist selbst an.

## Prüfen

```bash
npm run check
```

Prüft `src/config.js` (Pflichtfelder, Limits, keine negativen Zahlen) und gibt
«OK» oder eine Fehlerliste aus.

```bash
npm test          # alle tools/test-*.mjs
npm run layouts   # Kobold-Layouts prüfen + Bot-Angriff (Tabelle Layout → %)
npm run bots      # Bot-Test: 1000 Matches Round-Robin → docs/balance-report.md
node tools/bench-stress.mjs 5   # Stresstest-Logik (ms pro Tick, A*-Suchen)
node tools/update-sw.mjs        # nach jeder Änderung an Spieldateien: Service Worker neu schreiben
node tools/make-icons.mjs       # App-Icons (icons/) neu erzeugen
```

Leistung auf Handys, Messwerte und Stresstest: [docs/LEISTUNG.md](docs/LEISTUNG.md).

## Ordner

| Ordner | Inhalt |
|---|---|
| `src/core` | deterministische Spiellogik (kein DOM, kein Zufall, keine Gleitkommazahlen) |
| `src/render` | Zeichnen (Iso-Ansicht, Kamera, Boden, Effekte) |
| `src/render/buildings` | Pixel-Art aller Gebäude, eine Datei pro Gruppe (Galerie: Sandbox → «Galerie») |
| `src/render/troops` | Pixel-Art aller 12 Truppen: Puppen-Rig, 8 Richtungen (5 gezeichnet, 3 gespiegelt), idle/laufen/angreifen/sterben, 5 Forschungsstufen |
| `src/render/fx` | Geschosse, Partikel (max. 400), Explosionen, Portal, Federfalle; liest nur `battle.events` |
| `src/ui` | Bedienung und Szenen; `battle-scene.js` = echte Kampf-Szene (Countdown, Truppenleiste, Absetzen über `inputSink`, Ergebnis-Karte, Replay); `build-scene.js` = Bauphase (Shop, Upgrade, Verschieben, Armee, Forschung, Layouts, «Bereit»; Änderungen nur über `actionSink.apply`), Unter-Panels in `src/ui/panels/` |
| `src/ui/menus` | Menüs im Holz/Pergament-Stil: Titel (animiertes Kobold-Dorf, Tag/Nacht), «Wie spielt man?» mit Nachschlagen (Werte aus `CONFIG`), Einstellungen, Replays (Liste, Player mit Spulen, Teilen-Link `?replay=`), Match-Ende; alle Texte in `src/ui/texts.js` |
| `src/net` | Mehrspieler-Unterbau: Firebase (Realtime Database), Offline-Nachbau, Räume, Fake-Spieler (`?fake=3`, je ein Worker), Netz-Match 1vs1 und 2vs2 mit Host-Autorität (`net-match.js`, `net-client.js`), Lockstep (`lockstep.js`), Team-Sperren/Chat/Pings (`team.js`); Einrichtung in `docs/FIREBASE.md`, Ablauf in `docs/NETZWERK.md` |
| `src/audio` | Ton, alles per Web Audio synthetisiert: `engine.js` (Entsperren, Kanäle, 16 Stimmen, Stereo), `sfx.js`/`sfx-battle.js` (28 Effekte), `music.js`/`tracks.js` (Dorf, Raid, Blutmond, Titel), `battle-sound.js` (battle.events → Sound), `haptics.js`; Sandbox → «Sound-Test» |
| `src/render/static-layer.js`, `src/core/spatial.js` | Leistung: statische Zeichen-Ebene, räumliches Raster für die Zielsuche (docs/LEISTUNG.md) |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA: Offline-Start, Update-Hinweis, App-Icons (erzeugt von `tools/update-sw.mjs` und `tools/make-icons.mjs`) |
| `data` | Layouts |
| `assets/fonts` | Pixel-Schrift «Press Start 2P» (lokal eingebunden) |
| `LICENSES` | Lizenzen fremder Dateien (SIL OFL 1.1 für die Schrift) |
| `tools` | Node-Skripte |
| `docs` | Dokumentation |
