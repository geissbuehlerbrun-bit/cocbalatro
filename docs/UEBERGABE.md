# Übergabe: So geht es weiter

Stand: 2026-12-18 · Version 0.27.0 (Prompt 25 Leistung/PWA, danach Artefakt-Modus, Balancing,
Veröffentlichung, Bugfixes, HD-Grafik) · Hauptzweig `main`; neue Arbeit auf eigenem Zweig

## Für wen

Für alle, die mit Claude Code an Kobold-Raid weiterbauen. Claude liest zuerst
`CLAUDE.md` (Regeln) und `docs/SPEC.md` (einzige Wahrheit für Regeln und Zahlen).

## Loslegen in Claude Code (Web)

1. Zugriff auf das GitHub-Repo `cocbalatro` haben (als Mitarbeiter eingeladen).
2. Auf claude.ai/code eine neue Sitzung mit diesem Repo starten.
3. Erster Satz im Prompt: «Arbeite auf einem eigenen Zweig ab `main`,
   lies CLAUDE.md, docs/SPEC.md und docs/UEBERGABE.md.»
4. Pro Prompt ein klarer Schritt; Claude soll am Ende testen, committen,
   pushen und 3–6 Testpunkte nennen.

## Prüfen

- `npm test` – alle Tests (muss «Alle 26 Testdateien bestanden.» melden)
- `npm run check` – Konfiguration
- `npm run release-check` – Firebase-Regeln ohne offenen Zugriff, Versionen gleich, Datenschutz/Impressum da
- `npm run site` – fertige Webseite nach `_site/` (macht sonst die GitHub Action)
- `npm run layouts` – Kobold-Layouts im Zielbereich
- `npm run bots` – 1000 Bot-Matches, schreibt `docs/balance-report.md` (~40 s)
- Im Browser: `python3 -m http.server` im Repo, dann `index.html` öffnen.
  Titel → «Einzelspieler» (Match gegen die KI). Sandbox erscheint erst im
  Entwicklermodus: 5× aufs Logo tippen. Dort «Pfad-Test», «Kampf-Test»
  (→ «Echter Kampf ▶»), «Galerie» (mit Knopf «Effekte»), «Bauphase testen», «Sound-Test», «Stresstest».
- Mehrspieler allein testen: `index.html?fake=3` → «Mehrspieler» → Raum «2 gegen 2» → Starten (drei Bots, je in einem Worker, spielen mit).
- Künstlicher Lag: Entwicklermodus (5× aufs Logo) → Einstellungen → «Netz-Lag» 0 / 150 / 400 ms.
- Verbindungsabbruch testen (Entwicklermodus): im Match links «Netz-Test» → Funkloch 10 s, App schliessen, Bot trennen, Log kopieren.
- Firebase-Regeln im Emulator: siehe `docs/FIREBASE.md`, «Regeln lokal prüfen».
- Leistung: Sandbox → «Stresstest» (FPS-Anzeige oben rechts); Messwerte in `docs/LEISTUNG.md`.
- Nach jeder Änderung an Spieldateien: `node tools/update-sw.mjs` (sonst schlägt `npm test` fehl,
  und Spieler bekommen das Update nicht angeboten).

## Was fertig ist

| Bereich | Dateien |
|---|---|
| Deterministische Logik (Dorf, Armee, Kampf, Fallen, Match, Wirtschaft, Kobolde, Bot-KI) | `src/core/` |
| Iso-Ansicht, Kamera, Boden | `src/render/` |
| Gebäude als Pixel-Art | `src/render/buildings/` |
| Truppen als Pixel-Art (8 Richtungen, 4 Animationen, 5 Stufen) | `src/render/troops/` |
| Geschosse und Effekte (nur aus `battle.events`) | `src/render/fx/` |
| Kampf-Szene für echte Spiele (Eingaben nur über `inputSink`) | `src/ui/battle-*.js`, `src/ui/input-sink.js` |
| Bauphase (Änderungen nur über `actionSink.apply`) | `src/ui/build-*.js`, `src/ui/panels/`, `src/ui/action-sink.js` |
| Einzelspieler-Match: Dirigent, KI-Seite, Hintergrund-Kämpfe, Speichern | `src/ui/match-*.js`, `src/ui/battle-jobs.js` |
| Tutorial-Overlay (Spotlight, Erzähler Knirps, Pfeil; Schritte als Daten) | `src/ui/tutorial.js`, `src/ui/tutorial-steps.js`, `src/ui/*-tutorial.js` |
| Menüs im Holz/Pergament-Stil: Titel (animiertes Dorf), Optionen, Wie spielt man? + Nachschlagen, Einstellungen, Replays + Player, Match-Ende (Konfetti, Statistik, Revanche); Texte zentral | `src/ui/menus/`, `src/ui/texts.js`, `src/ui/transition.js` |
| Replays speichern/teilen, Revanche im Netz | `src/ui/replay-store.js`, `src/ui/replay-code.js`, `src/ui/lobby-rematch.js` |
| Zwischenkarten | `src/ui/match-card-scene.js` |
| Mehrspieler-Unterbau: Firebase-Wrapper, Speicher-Nachbau, Räume, Anwesenheit, Server-Zeit, Fake-Spieler | `src/net/`, `database.rules.json`, `docs/FIREBASE.md` |
| Lobby (Name, Raum erstellen/beitreten mit Kachel-Tastatur, Teams, Starten, Teilen) | `src/ui/lobby-*.js` |
| Netz-Match 1vs1 und 2vs2: Host-Autorität, Client, Lockstep, Team (Sperren, Cursor, Chat, Pings), Fake-Bots in Workern, Ablauf in `docs/NETZWERK.md` | `src/net/*.js`, `src/ui/net-*.js`, `src/ui/build-coop.js`, `src/ui/battle-coop.js`, `src/ui/bot-*.js` |
| Robustheit: Abbruch, Rückkehr, Host-Wechsel, Prüfungen, Version, Aufräumen, Fehler-Log | `src/net/presence.js`, `host-*.js`, `validate.js`, `net-log.js`, `src/core/match-net.js`, `src/ui/net-watch.js`, `net-overlay.js` |
| Ton: synthetisierte Effekte und Musik (Dorf, Raid, Blutmond, Titel), Kanäle, Stimmen-Begrenzung, Haptik, Sound-Test | `src/audio/`, `src/ui/scene-audio.js`, `src/ui/sound-test-scene.js` |
| Leistung: Messanzeige, Stresstest, statische Ebene, Culling, Raster, A*-Begrenzung, Pools | `src/ui/perf-meter.js`, `src/ui/stress-scene.js`, `src/render/static-layer.js`, `src/core/spatial.js`, `src/core/pools.js`, `docs/LEISTUNG.md` |
| Handy/PWA: Wake Lock, Vollbild, 44-pt-Tippflächen, Drosselung, Service Worker, Icons, Vorladen | `src/ui/device.js`, `src/ui/pwa.js`, `sw.js`, `manifest.webmanifest`, `src/render/preload.js` |
| Artefakt-Modus: Mehrspieler als Claude-Artefakt ohne Firebase (Echtzeit-Raum, zuerst geöffnetes Gerät = Zentrale mit der Datenbank im Speicher, verlustfreier Kanal mit Stücken und Kompression) | `src/net/room-link.js`, `src/net/room-db.js`, `tools/test-room.mjs` |
| Veröffentlichung: GitHub Action (Tests → Pages), Version im Titel, Credits, Datenschutz/Impressum, Lizenzen, Release-Prüfung; Store-Apps mit Capacitor 9 (Querformat, ohne Statusleiste, Icons/Splash), Anleitungen und Store-Texte | `.github/workflows/pages.yml`, `tools/build-site.mjs`, `tools/check-release.mjs`, `tools/make-app-assets.mjs`, `privacy.html`, `impressum.html`, `src/ui/menus/credits-scene.js`, `src/ui/native-app.js`, `app/`, `docs/VEROEFFENTLICHUNG.md`, `docs/APP-STORES.md`, `docs/STORE-TEXTE.md`, `docs/RELEASE-CHECKLISTE.md` |
| Debug-Szenen und Galerie | `src/ui/` |

## Offen

- **Balance** (`docs/balance-report.md`, 26/36 Zielwerte; Verlauf in SPEC 17):
  turtle gewinnt zu oft (84 %), masse und luft zu selten; 3-Sterne-Quote im PvP
  40 % (Ziel < 15 %); Heiler, Greif und Steingolem werden nie gebaut. Nur über
  Zahlen in `config.js` nicht lösbar – braucht einen Entscheid zu Bot-Strategien,
  Limits oder Ablauf.
- **Noch nicht gebaut**: neutraler Server für öffentliches Matchmaking (siehe `docs/NETZWERK.md`, «Grenze»).
- **Firebase**: `src/net/firebase-config.js` ausfüllen und Regeln hochladen (`docs/FIREBASE.md`);
  bis dahin läuft der Mehrspieler im Offline-Testmodus (ein Tab).
