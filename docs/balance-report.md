# Balance-Bericht (Bot-Test)

Stand: 2026-12-14 · erzeugt mit `node tools/bot-test.mjs --matches 1000 --lives 3 --seed 1 --strategies alle` (35 s)

1000 Matches, 7476 PvP-Angriffe, Ø 3.7 Antes pro Match. Zielwerte aus SPEC 13: **23/36 erreicht**.

## Zielwerte

| | Kennzahl | Wert | Ziel |
|---|---|---:|---|
| ✓ | Siegquote masse | 49.5 % | 35–65 % |
| ✓ | Siegquote schild_magier | 44.9 % | 35–65 % |
| ✗ | Siegquote luft | 22.3 % | 35–65 % |
| ✓ | Siegquote golem_heiler | 35.5 % | 35–65 % |
| ✗ | Siegquote wirtschaft | 82.2 % | 35–65 % |
| ✓ | Siegquote ausgeglichen | 48.8 % | 35–65 % |
| ✗ | Siegquote turtle | 67.3 % | 35–65 % |
| ✗ | PvP-Schnitt | 88.8 % | 40–60 % |
| ✗ | 3 Sterne im PvP | 74.3 % | < 15 % |
| ✓ | Unentschieden (PvP-Runden) | 0.2 % | < 5 % |
| ✓ | Unentschieden (Matches) | 0.0 % | < 5 % |
| ✓ | Plätze krieger in Siegerarmeen | 36.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze bogenschuetze in Siegerarmeen | 39.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze pluenderer in Siegerarmeen | 2.4 % | ≤ 40 % der Plätze |
| ✓ | Plätze sprengmeister in Siegerarmeen | 1.2 % | ≤ 40 % der Plätze |
| ✓ | Plätze schildtraeger in Siegerarmeen | 14.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze katapult in Siegerarmeen | 2.5 % | ≤ 40 % der Plätze |
| ✓ | Plätze magier in Siegerarmeen | 3.3 % | ≤ 40 % der Plätze |
| ✓ | Plätze bombenballon in Siegerarmeen | 0.8 % | ≤ 40 % der Plätze |
| ✓ | Plätze heiler in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze greif in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Plätze steingolem in Siegerarmeen | 0.0 % | ≤ 40 % der Plätze |
| ✓ | Armeen mit krieger ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit bogenschuetze ab Ante 3 | 100.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit pluenderer ab Ante 3 | 14.1 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit sprengmeister ab Ante 3 | 14.5 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit schildtraeger ab Ante 3 | 58.0 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit katapult ab Ante 3 | 26.6 % | ≥ 15 % der Armeen |
| ✓ | Armeen mit magier ab Ante 3 | 26.7 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit bombenballon ab Ante 3 | 9.1 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit heiler ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit greif ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Armeen mit steingolem ab Ante 3 | 0.0 % | ≥ 15 % der Armeen |
| ✗ | Kobold-Lager Ante 1 (Startarmee) | 83.9 % | 60–80 % |
| ✓ | Siegquote nach 1. PvP-Niederlage | 42.4 % | ≥ 30 % |
| ✗ | Geschätzte Matchdauer | 13.8 min | 14–20 min (3 Leben) |

## Siegquote Zeile gegen Spalte (%)

| | masse | schild_magier | luft | golem_heiler | wirtschaft | ausgeglichen | turtle |
|---|---:|---:|---:|---:|---:|---:|---:|
| **masse** | – | 79.2 | 75.0 | 83.3 | 2.1 | 43.8 | 12.8 |
| **schild_magier** | 20.8 | – | 56.3 | 64.6 | 18.8 | 66.7 | 42.6 |
| **luft** | 25.0 | 43.8 | – | 41.7 | 2.1 | 10.4 | 10.6 |
| **golem_heiler** | 16.7 | 35.4 | 58.3 | – | 14.6 | 50.0 | 38.3 |
| **wirtschaft** | 97.9 | 81.3 | 97.9 | 85.4 | – | 76.6 | 53.2 |
| **ausgeglichen** | 56.3 | 33.3 | 89.6 | 50.0 | 23.4 | – | 39.1 |
| **turtle** | 87.2 | 57.4 | 89.4 | 61.7 | 46.8 | 60.9 | – |

## PvP je Strategie

| Strategie | Ø % im Angriff | Ø % kassiert als Verteidiger |
|---|---:|---:|
| masse | 91.5 | 99.8 |
| schild_magier | 94.8 | 90.8 |
| luft | 87.1 | 98.8 |
| golem_heiler | 95.8 | 90.3 |
| wirtschaft | 84.9 | 86.0 |
| ausgeglichen | 84.8 | 83.0 |
| turtle | 82.6 | 72.3 |

## PvP nach Ante

| Ante | Angriffe | Ø % | 3 Sterne | Ø Rathaus | Ø Kampfzeit |
|---:|---:|---:|---:|---:|---:|
| 1 | 2000 | 93.9 | 86.8 % | 1.68 | 35.3 s |
| 2 | 2000 | 86.0 | 70.9 % | 2.19 | 40.7 s |
| 3 | 2000 | 86.7 | 68.3 % | 2.80 | 48.3 s |
| 4 | 1476 | 88.6 | 70.3 % | 3.06 | 48.8 s |

PvP-Runden, in denen beide gleich viele Sterne und Prozent hatten (Entscheid nur über die Zeit): **58.4 %**.

## Methode

- Jedes geordnete Strategie-Paar (Seiten getauscht) spielt gleich oft; jedes Match hat einen eigenen Seed.
- Matches laufen komplett über `src/core/match.js` (Tutorial «kurz»): Kobold-Raids und PvP als echte
  Kämpfe mit `runFast`, Bauphasen mit Bau-KI und Layout-KI (`src/core/ai/`).
- Angriffs-KI mit Schwierigkeit 80; sie sieht keine Fallen und keine versteckten Blitztürme.
- Matchdauer = Kämpfe (je Phase der längere) + 2 × 40 s Bauzeit + Sperre + Ergebnis-Anzeige.
- Unentschieden: «PvP-Runden» zählt Runden mit gleichem Ergebnis, «Matches» unentschiedene Matches.
