# Balance-Bericht (Bot-Test)

Stand: 2026-12-18 · erzeugt mit `node tools/bot-test.mjs --matches 2000 --lives 3 --seed 1 --strategies alle` (102 s)

2000 Matches, 15856 PvP-Angriffe, Ø 4.0 Antes pro Match. Zielwerte aus SPEC 13: **26/36 erreicht**.

## Zielwerte

| | Kennzahl | Wert | Ziel |
|---|---|---:|---|
| ✗ | Siegquote masse | 19.3 % | 35–65 % |
| ✓ | Siegquote schild_magier | 48.8 % | 35–65 % |
| ✗ | Siegquote luft | 25.8 % | 35–65 % |
| ✓ | Siegquote golem_heiler | 58.6 % | 35–65 % |
| ✓ | Siegquote wirtschaft | 51.2 % | 35–65 % |
| ✓ | Siegquote ausgeglichen | 62.5 % | 35–65 % |
| ✗ | Siegquote turtle | 84.2 % | 35–65 % |
| ✗ | PvP-Schnitt | 67.5 % | 40–60 % |
| ✗ | 3 Sterne im PvP | 39.9 % | < 15 % |
| ✓ | Unentschieden (PvP-Runden) | 0.1 % | < 5 % |
| ✓ | Unentschieden (Matches) | 0.0 % | < 5 % |
| ✓ | Plätze krieger in Siegerarmeen | 37.2 % | ≤ 40 % der Plätze |
| ✓ | Plätze bogenschuetze in Siegerarmeen | 39.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze pluenderer in Siegerarmeen | 1.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze sprengmeister in Siegerarmeen | 1.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze schildtraeger in Siegerarmeen | 13.4 % | ≤ 40 % der Plätze |
| ✓ | Plätze katapult in Siegerarmeen | 2.8 % | ≤ 40 % der Plätze |
| ✓ | Plätze magier in Siegerarmeen | 3.2 % | ≤ 40 % der Plätze |
| ✓ | Plätze bombenballon in Siegerarmeen | 1.8 % | ≤ 40 % der Plätze |
| ✓ | Plätze heiler in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze greif in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze steingolem in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Armeen mit krieger ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit bogenschuetze ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit pluenderer ab Ante 3 | 12.8 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit sprengmeister ab Ante 3 | 15.2 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit schildtraeger ab Ante 3 | 59.5 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit katapult ab Ante 3 | 22.1 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit magier ab Ante 3 | 29.4 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit bombenballon ab Ante 3 | 10.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit heiler ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit greif ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit steingolem ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✓ | Kobold-Lager Ante 1 (Startarmee) | 75.5 % | 60–80 % |
| ✓ | Siegquote nach 1. PvP-Niederlage | 39.6 % | ≥ 30 % |
| ✓ | Geschätzte Matchdauer | 14.9 min | 14–20 min (3 Leben) |

## Siegquote Zeile gegen Spalte (%)

| | masse | schild_magier | luft | golem_heiler | wirtschaft | ausgeglichen | turtle |
|---|---:|---:|---:|---:|---:|---:|---:|
| **masse** | – | 24.0 | 62.5 | 28.1 | 1.0 | 0.0 | 0.0 |
| **schild_magier** | 76.0 | – | 59.4 | 42.7 | 50.0 | 44.2 | 20.0 |
| **luft** | 37.5 | 40.6 | – | 33.3 | 20.0 | 15.8 | 7.4 |
| **golem_heiler** | 71.9 | 57.3 | 66.7 | – | 74.7 | 51.6 | 29.5 |
| **wirtschaft** | 99.0 | 50.0 | 80.0 | 25.3 | – | 35.1 | 17.0 |
| **ausgeglichen** | 100.0 | 55.8 | 84.2 | 48.4 | 64.9 | – | 21.3 |
| **turtle** | 100.0 | 80.0 | 92.6 | 70.5 | 83.0 | 78.7 | – |

## PvP je Strategie

| Strategie | Ø % im Angriff | Ø % kassiert als Verteidiger |
|---|---:|---:|
| masse | 73.4 | 97.4 |
| schild_magier | 70.1 | 68.3 |
| luft | 72.3 | 87.6 |
| golem_heiler | 74.1 | 64.7 |
| wirtschaft | 60.0 | 63.2 |
| ausgeglichen | 58.4 | 49.9 |
| turtle | 63.8 | 41.1 |

## PvP nach Ante

| Ante | Angriffe | Ø % | 3 Sterne | Ø Rathaus | Ø Kampfzeit |
|---:|---:|---:|---:|---:|---:|
| 1 | 4000 | 77.9 | 54.8 % | 1.77 | 40.5 s |
| 2 | 4000 | 65.0 | 40.6 % | 2.23 | 43.7 s |
| 3 | 4000 | 60.3 | 30.3 % | 2.83 | 47.2 s |
| 4 | 2628 | 66.2 | 33.9 % | 3.00 | 53.8 s |
| 5 | 1228 | 67.6 | 33.6 % | 3.00 | 55.5 s |

PvP-Runden, in denen beide gleich viele Sterne und Prozent hatten (Entscheid nur über die Zeit): **23.1 %**.

## Methode

- Jedes geordnete Strategie-Paar (Seiten getauscht) spielt gleich oft; jedes Match hat einen eigenen Seed.
- Matches laufen komplett über `src/core/match.js` (Tutorial «kurz»): Kobold-Raids und PvP als echte
  Kämpfe mit `runFast`, Bauphasen mit Bau-KI und Layout-KI (`src/core/ai/`).
- Angriffs-KI mit Schwierigkeit 80; sie sieht keine Fallen und keine versteckten Blitztürme.
- Matchdauer = Kämpfe (je Phase der längere) + 2 × 40 s Bauzeit + Sperre + Ergebnis-Anzeige.
- Unentschieden: «PvP-Runden» zählt Runden mit gleichem Ergebnis, «Matches» unentschiedene Matches.
