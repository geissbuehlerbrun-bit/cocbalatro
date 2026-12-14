# Balance-Bericht (Bot-Test)

Stand: 2026-12-14 · erzeugt mit `node tools/bot-test.mjs --matches 1000 --lives 3 --seed 1 --strategies alle` (35 s)

1000 Matches, 7914 PvP-Angriffe, Ø 4.0 Antes pro Match. Zielwerte aus SPEC 13: **25/36 erreicht**.

## Zielwerte

| | Kennzahl | Wert | Ziel |
|---|---|---:|---|
| ✗ | Siegquote masse | 19.5 % | 35–65 % |
| ✓ | Siegquote schild_magier | 44.3 % | 35–65 % |
| ✗ | Siegquote luft | 25.8 % | 35–65 % |
| ✓ | Siegquote golem_heiler | 61.0 % | 35–65 % |
| ✓ | Siegquote wirtschaft | 51.7 % | 35–65 % |
| ✓ | Siegquote ausgeglichen | 64.9 % | 35–65 % |
| ✗ | Siegquote turtle | 83.6 % | 35–65 % |
| ✗ | PvP-Schnitt | 67.4 % | 40–60 % |
| ✗ | 3 Sterne im PvP | 39.9 % | < 15 % |
| ✓ | Unentschieden (PvP-Runden) | 0.1 % | < 5 % |
| ✓ | Unentschieden (Matches) | 0.0 % | < 5 % |
| ✓ | Plätze krieger in Siegerarmeen | 37.2 % | ≤ 40 % der Plätze |
| ✓ | Plätze bogenschuetze in Siegerarmeen | 39.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze pluenderer in Siegerarmeen | 1.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze sprengmeister in Siegerarmeen | 0.9 % | ≤ 40 % der Plätze |
| ✓ | Plätze schildtraeger in Siegerarmeen | 13.5 % | ≤ 40 % der Plätze |
| ✓ | Plätze katapult in Siegerarmeen | 2.6 % | ≤ 40 % der Plätze |
| ✓ | Plätze magier in Siegerarmeen | 3.4 % | ≤ 40 % der Plätze |
| ✓ | Plätze bombenballon in Siegerarmeen | 1.9 % | ≤ 40 % der Plätze |
| ✓ | Plätze heiler in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze greif in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze steingolem in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Armeen mit krieger ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit bogenschuetze ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit pluenderer ab Ante 3 | 13.0 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit sprengmeister ab Ante 3 | 15.4 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit schildtraeger ab Ante 3 | 59.6 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit katapult ab Ante 3 | 22.2 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit magier ab Ante 3 | 31.3 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit bombenballon ab Ante 3 | 10.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit heiler ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit greif ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit steingolem ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Kobold-Lager Ante 1 (Startarmee) | 83.9 % | 60–80 % |
| ✓ | Siegquote nach 1. PvP-Niederlage | 38.8 % | ≥ 30 % |
| ✓ | Geschätzte Matchdauer | 14.9 min | 14–20 min (3 Leben) |

## Siegquote Zeile gegen Spalte (%)

| | masse | schild_magier | luft | golem_heiler | wirtschaft | ausgeglichen | turtle |
|---|---:|---:|---:|---:|---:|---:|---:|
| **masse** | – | 35.4 | 66.7 | 12.5 | 2.1 | 0.0 | 0.0 |
| **schild_magier** | 64.6 | – | 56.3 | 31.3 | 62.5 | 41.7 | 8.5 |
| **luft** | 33.3 | 43.8 | – | 35.4 | 12.5 | 20.8 | 8.5 |
| **golem_heiler** | 87.5 | 68.8 | 64.6 | – | 70.8 | 39.6 | 34.0 |
| **wirtschaft** | 97.9 | 37.5 | 87.5 | 29.2 | – | 34.0 | 23.4 |
| **ausgeglichen** | 100.0 | 58.3 | 79.2 | 60.4 | 66.0 | – | 23.9 |
| **turtle** | 100.0 | 91.5 | 91.5 | 66.0 | 76.6 | 76.1 | – |

## PvP je Strategie

| Strategie | Ø % im Angriff | Ø % kassiert als Verteidiger |
|---|---:|---:|
| masse | 73.2 | 97.3 |
| schild_magier | 69.5 | 69.1 |
| luft | 72.9 | 87.7 |
| golem_heiler | 74.3 | 65.1 |
| wirtschaft | 60.1 | 62.6 |
| ausgeglichen | 58.6 | 48.8 |
| turtle | 63.2 | 40.6 |

## PvP nach Ante

| Ante | Angriffe | Ø % | 3 Sterne | Ø Rathaus | Ø Kampfzeit |
|---:|---:|---:|---:|---:|---:|
| 1 | 2000 | 77.2 | 54.1 % | 1.80 | 40.8 s |
| 2 | 2000 | 65.5 | 41.6 % | 2.25 | 43.6 s |
| 3 | 2000 | 60.6 | 30.3 % | 2.85 | 47.3 s |
| 4 | 1272 | 66.2 | 33.6 % | 3.00 | 53.6 s |
| 5 | 642 | 66.7 | 32.4 % | 3.01 | 55.5 s |

PvP-Runden, in denen beide gleich viele Sterne und Prozent hatten (Entscheid nur über die Zeit): **22.7 %**.

## Methode

- Jedes geordnete Strategie-Paar (Seiten getauscht) spielt gleich oft; jedes Match hat einen eigenen Seed.
- Matches laufen komplett über `src/core/match.js` (Tutorial «kurz»): Kobold-Raids und PvP als echte
  Kämpfe mit `runFast`, Bauphasen mit Bau-KI und Layout-KI (`src/core/ai/`).
- Angriffs-KI mit Schwierigkeit 80; sie sieht keine Fallen und keine versteckten Blitztürme.
- Matchdauer = Kämpfe (je Phase der längere) + 2 × 40 s Bauzeit + Sperre + Ergebnis-Anzeige.
- Unentschieden: «PvP-Runden» zählt Runden mit gleichem Ergebnis, «Matches» unentschiedene Matches.
