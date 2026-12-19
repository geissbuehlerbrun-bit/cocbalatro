# Leistung auf echten Handys (Prompt 25)

Ziel: 60 FPS auf einem Mittelklasse-Handy von 2021, mindestens 30 FPS auf
einem iPhone 8 / älteren Android mit Grafik «Sparsam».

## Messen

- **Im Spiel:** Entwicklermodus (5× aufs Logo) → oben rechts FPS, Logik- und
  Zeichenzeit (ms pro Bild), Sprites, Partikel, A*-Suchen pro Sekunde.
- **Stresstest:** Sandbox → «Stresstest»: 70 Krieger + Steingolem + 6 Heiler
  (volle Forschung) gegen ein volles Rathaus-5-Dorf mit 75 Mauern, alle
  Effekte an, startet am Ende von selbst neu. Knopf «Grafik» schaltet
  Hoch / Mittel / Sparsam. Die Anzeige ist hier immer sichtbar.
- **Logik allein (Node):** `node tools/bench-stress.mjs 5`.
- **Browser automatisch (Playwright):** `node tools/measure-stress.cjs name 10`.
  Chromium ohne GPU; «Mittelklasse» = CPU 4× gedrosselt, Bild 844×390 @3×,
  «altes Handy» = CPU 6×, 667×375 @2×, Sparsam. Die Zeichenzeit enthält das
  Rastern (ein Pixel wird nach jedem Bild gelesen). Weil ohne GPU gerechnet
  wird, sind die Werte deutlich strenger als auf einem echten Handy.

## Vorher / nachher (Stresstest, 10 s nach 3 s Absetzen)

| Fall | FPS vorher | FPS nachher | Zeichnen ms vorher | nachher | Logik ms/Bild vorher | nachher |
|---|---:|---:|---:|---:|---:|---:|
| Desktop 1280×720 @2×, Hoch | 30,1 | **60,0** | 31,1 | 8,2 | 0,08 | 0,03 |
| Mittelklasse (CPU 4×, 844×390 @3×, Hoch) | 13,3 | **40,0** | 69,5 | 21,4 | 0,76 | 0,21 |
| Altes Handy (CPU 6×, 667×375 @2×, Sparsam) | 11,5 | **30,0** (Grenze) | 80,0 | 14,3 | 1,23 | 0,36 |

Sprites pro Bild: 265 → 162 (Hoch) bzw. 140 (Sparsam); Partikel Sparsam etwa
halb so viele wie Hoch. Logik pro Tick in Node: 0,046 → 0,033 ms (Mittel),
Prüfsumme des Stresskampfs unverändert (3173498207).

## Was gemacht wurde

**Zeichnen**
- Statische Ebene (`src/render/static-layer.js`): Boden, rote Zone und die
  festen Teile aller Gebäude (Schatten, Grundbild, Ruinen, Mauern samt Runen)
  in einem Offscreen-Canvas pro Zoom-Stufe. Ändert sich ein Gebäude
  (zerstört, Füllstand, Mauer-Schaden), wird nur sein Rechteck neu gemalt.
  Pro Bild wird nur der sichtbare Ausschnitt kopiert.
- Pro Bild sortiert werden nur bewegte Dinge: Truppen, bewegte Gebäude-Teile
  (Aufbauten, Rauch, Glanz, Lebensbalken) und Gebäude, hinter denen gerade
  eine Truppe läuft (die werden darüber neu gezeichnet, damit die Verdeckung stimmt).
- Culling: Truppen und Gebäude ausserhalb des Bildausschnitts werden übersprungen.
- Vorgerenderte Bitmaps: Schatten und Farbringe der Truppen; Vignette in
  Geräte-Pixeln (1:1 statt weich skaliert); ein gemeinsamer Sprite-Cache für
  alle Szenen. Die rote Zone pulsiert nicht mehr (liegt in der statischen Ebene).
- Grafik «Sparsam»: Pixelverhältnis 1, keine Leucht-Effekte, keine Vignette,
  halbe Partikel, höchstens 30 Bilder/s.

**Logik** (Ergebnisse gleich, ausser der A*-Begrenzung bei mehr als 20 Suchen)
- Räumliches Raster (`src/core/spatial.js`) für die Zielsuche der Truppen und
  Verteidigungen; liefert dieselben Ziele (nächstes, Gleichstand kleinere ID).
- Höchstens 20 neue A*-Suchen pro Tick (SPEC 9); Rest im nächsten Tick,
  in Truppen-ID-Reihenfolge; Spielversion 0.25.0 (seit 0.26.0 Balancing, SPEC 17).
- Geschoss-Pool (`src/core/pools.js`), keine Listen-Kopien pro Tick,
  A*-Arbeitsspeicher wird wiederverwendet. Ereignisse bleiben für Replays und
  Effekte gespeichert, werden aber nicht mehr kopiert.

**Akku, Bedienung, PWA**
- Bauphase ohne Eingabe und Kamera-Bewegung: 30 Bilder/s. Versteckter Tab:
  kein Zeichnen, Logik und Netz laufen per Timer weiter.
- Jede Tippfläche mindestens 44 pt (auch wenn ein Knopf kleiner gezeichnet ist);
  Spielfläche innerhalb von Notch und Home-Leiste (safe-area); kein
  Pull-to-Refresh (overscroll-behavior: none).
- Bildschirm bleibt im Match an (Screen Wake Lock, falls vorhanden).
- Titel: Knopf «Vollbild» (Android/Desktop); auf dem iPhone Hinweis
  «Zum Home-Bildschirm hinzufügen».
- PWA: Manifest mit Icons (per Code erzeugt: `node tools/make-icons.mjs`),
  Service Worker `sw.js` cacht alle Spieldateien (Offline-Start im
  Einzelspieler). Nach jeder Änderung an Spieldateien `node tools/update-sw.mjs`
  ausführen (npm test prüft das): dann erscheint bei Spielern
  «Update verfügbar – neu laden».
- Ladezeit: Start bis Titelbild ca. 0,4 s; danach werden etwa 450 Sprite-Gruppen
  in Zeitscheiben vorbereitet (ca. 0,5 s, Ladebalken im Titel).
