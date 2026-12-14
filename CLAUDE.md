# Regeln für Claude Code

## Projekt
- **Kobold-Raid**: Multiplayer-Strategiespiel fürs Handy im Querformat
  (wie Clash of Clans + Balatro-Ablauf).
- Alle Regeln und Zahlen stehen in `docs/SPEC.md`. Diese Datei ist die einzige
  Wahrheit; wenn Code und SPEC sich widersprechen, gilt SPEC.
- Grafikstil: isometrische Infografik (Vorlage «Isometric Infographic» von
  lemon-opuscar auf GitHub).

## Technik
- Reines JavaScript mit ES-Modulen, HTML5 Canvas 2D, keine Frameworks,
  kein Build-Schritt.
- npm nur für Node-Testskripte in `tools/`.
- Hosting über GitHub Pages.
- Multiplayer über Firebase Realtime Database.

## Ordner
- `src/core` – deterministische Spiellogik: KEIN DOM, KEIN `Math.random`,
  KEINE Gleitkommazahlen in der Simulation, KEIN `Date.now`
- `src/render` – Zeichnen
- `src/ui` – Bedienung
- `src/net` – Netzwerk
- `src/audio` – Sound
- `data` – Layouts
- `tools` – Node-Skripte
- `docs` – Dokumentation

## Code-Regeln
- Alle Spielzahlen stehen in `src/config.js` und nirgends sonst.
- Spielsprache Deutsch (Schweiz): «ss» statt «ß».
- Dateien klein halten (unter ca. 400 Zeilen), JSDoc-Kommentare,
  sprechende Namen.

## Arbeitsweise
- Am Ende jeder Aufgabe in 3–6 Punkten erklären, was der Nutzer selbst
  testen soll.
