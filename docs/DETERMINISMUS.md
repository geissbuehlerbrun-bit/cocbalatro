# Determinismus-Regeln für `src/core`

Im PvP und im 2vs2 rechnet jedes Handy denselben Kampf selbst aus; übers Netz
gehen nur Befehle ({Truppe, Feld, Tick}, SPEC 12). Der Host rechnet jedes
Replay nach und vergleicht Prüfsummen. Das klappt nur, wenn **gleiche Eingaben
auf jedem Gerät exakt denselben Zustand** ergeben – Bit für Bit. Schon ein
einziger abweichender Wert führt zu auseinanderlaufenden Kämpfen
(«Desync»).

## Verboten in `src/core`

| Verboten | Warum | Stattdessen |
|---|---|---|
| `Math.random()` | Jedes Gerät würfelt anders. | `Rng` aus `rng.js` mit gemeinsamem Seed (`hashString(raumCode)`, `fork(salt)`). |
| `Date`, `Date.now()`, `performance.now()` | Uhren laufen auf jedem Gerät anders; Bildrate schwankt. | `TickClock` – nur Ticks zählen. |
| Kommazahlen im Zustand (Positionen, HP, Timer, Prozent) | Rundung kann je nach Rechenweg minimal abweichen; Fehler summieren sich über Tausende Ticks. | Ganzzahlen: Positionen in FP (1 Feld = 1000), HP/Schaden × 100, Prozent als ganze Zahl. Helfer in `fixed.js`. |
| `Math.sqrt`, `Math.sin/cos`, `Math.atan2`, `Math.pow` mit Kommazahlen | Ergebnisse sind nicht auf allen JS-Engines garantiert gleich. | `isqrt`, `angleBucket`, `inCone`, `levelMul`. |
| Bit-Operatoren (`\|0`, `>>`) auf Distanzen/Produkten | Schneiden auf 32 Bit ab; dist² bis 1.8e9, Produkte noch grösser. | Normale Numbers (exakt bis 2^53), Division über `idiv()`. |
| Iteration über Objekte ohne Sortierung (`for…in`, `Object.keys` von dynamisch befüllten Objekten) | Reihenfolge hängt davon ab, in welcher Reihenfolge Schlüssel angelegt wurden – nach Netzwerk-Ereignissen kann das je Gerät anders sein. | Arrays, sortiert nach ID; oder Schlüssel vorher sortieren. |
| `Set`/`Map`-Reihenfolge ohne Sortierung nach ID | Einfügereihenfolge kann sich je Gerät unterscheiden. | Vor dem Durchlaufen nach ID sortieren; im Zustand lieber Arrays. |
| DOM, `window`, `document`, Netzwerk, Audio | `src/core` muss in Node (Tests, Host-Prüfung) und im Browser gleich laufen. | Nur reine Funktionen und Daten; Eingaben kommen von aussen. |
| Spielzahlen im Code | Eine Quelle der Wahrheit. | `CONFIG` aus `src/config.js`. |

## Gleichstände

Immer eindeutig auflösen, nie «zufällig» oder nach Array-Position:
kleinere Gebäude-ID bzw. Truppen-ID gewinnt (SPEC 9), kleinere Spieler-ID im
2vs2 (SPEC 11). IDs vergibt `IdGenerator` pro Kampf in fester Reihenfolge.

## Erlaubt

- Kommazahlen aus `CONFIG` **beim Laden** in Ganzzahlen umrechnen
  (`toFP(0.6)` → 600, `stepPerTick(2.0)` → 200).
- Kommazahlen **zur Anzeige** (`fromFP`, `ticksToSeconds`) in `src/render`
  und `src/ui` – nie zurück in den Zustand schreiben.

## Prüfen

`npm test` führt `tools/test-core.mjs` aus. Der letzte Test durchsucht
`src/core` nach `Math.random`, `Date`, `window`, `document`,
`performance.now` und `Math.atan2`. `checksum()` lehnt Kommazahlen, `Map`
und `Set` im Zustand ab.
