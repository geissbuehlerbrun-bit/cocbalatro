# Kobold-Raid – Spezifikation v1

## 1 Überblick

Ein Match besteht aus mehreren Antes. Jede Ante: Raid auf Kobold-Lager →
Bauphase A → Raid auf Kobold-Festung → Bauphase B → Sperre → PvP → Ergebnis.
Im PvP greifen beide Seiten gleichzeitig eine eingefrorene Kopie (Snapshot)
des gegnerischen Dorfs an. Wer weniger Sterne holt (bei Gleichstand weniger
%, dann mehr Zeit gebraucht), verliert Leben. Wer zuletzt noch Leben hat,
gewinnt. Modi: 1vs1 (2 Handys) und 2vs2 (4 Handys; je 2 Spieler teilen sich
eine Basis). Match-Optionen im Raum: Modus, Leben (1–5, Standard 3), Tutorial
(normal/kurz).

## 2 Ablauf einer Ante

| Phase | Timer |
|---|---|
| Raid Kobold-Lager | 45 s (allererster Raid in Ante 1 mit Tutorial «normal»: 60 s, für alle gleich) |
| Bauphase A | 60 s (in Ante 1: 90 s) |
| Raid Kobold-Festung | 60 s |
| Bauphase B | 75 s |
| Sperre (Snapshot senden) | 3 s |
| PvP | 90 s |
| Ergebnis + Replays | 10 s |

Bauphasen enden früher, wenn alle «Bereit» gedrückt haben. Raids enden früher
bei 100 %, Aufgeben, oder wenn keine Truppen mehr auf dem Feld und im Vorrat
sind. Dorf, Armee, Forschung und Ressourcen bleiben zwischen Antes erhalten.

Leben: Verlierer eines PvP verliert 1 Leben. Unentschieden: niemand verliert.
Blutmond ab Ante 5: Verlierer verliert 2 Leben, Unentschieden kostet beide 1
Leben. Fallen beide gleichzeitig auf 0: Sieger ist, wer im ganzen Match mehr
PvP-Sterne hat, dann mehr PvP-Prozent (Summe), sonst Unentschieden.

## 3 Ressourcen

Nur Gold und Energie.

- Gold: neue Gebäude bauen, Rathaus-Stufen.
- Energie: Truppen ausbilden, Truppen erforschen.
- Upgrades aller Gebäude ausser Rathaus: wahlweise Gold oder Energie zum
  gleichen Preis, auch gemischt.

| Quelle | Gold | Energie |
|---|---|---|
| Start | 300 | 200 |
| Kobold-Lager Ante 1, volle Beute | 400 | 250 |
| Kobold-Festung Ante 1, volle Beute | 700 | 400 |
| Grundeinkommen nach jedem Raid | 100 | 75 |
| Goldmine pro Raid | 55, +28 je weitere Stufe | – |
| Energiegenerator pro Raid | – | 60, +30 je weitere Stufe |
| Trotz-Bonus für PvP-Verlierer | 150 × Ante-Nr. | 100 × Ante-Nr. |

Kobold-Beute-Faktor pro Ante: A1 ×1, A2 ×1.5, A3 ×2.25, A4 ×3.4, ab A5 ×5.

Lagergrenze: Basis 1000 Gold / 800 Energie. Jedes eigene Goldlager +1000 Gold
(+500 je weitere Stufe), jeder Energiespeicher +800 Energie (+400 je weitere
Stufe). Überschuss verfällt mit Hinweis.

Im PvP wird nichts geplündert.

## 4 Truppen

Truppen sind dauerhaft: Im Kampf gefallene Truppen sind in der nächsten Runde
wieder da. Ausbilden = dauerhaft zur Armee hinzufügen (kostet Energie).
Armeelager-Kapazität begrenzt die Plätze. Truppen können für 0 zurückgegeben
werden (keine Rückerstattung).

| Truppe | Plätze | HP | Schaden/s | Schlag alle | Reichweite | Tempo (Felder/s) | Ziel | Energie | Kaserne |
|---|---|---|---|---|---|---|---|---|---|
| Krieger | 1 | 120 | 14 | 1.0 s | 0.6 | 2.0 | nächstes Gebäude | 25 | 1 |
| Bogenschütze | 1 | 55 | 12 | 1.0 s | 3.5 | 2.0 | nächstes Gebäude | 25 | 1 |
| Plünderer | 1 | 60 | 10 (×2 an Lagern, Minen, Generatoren) | 1.0 s | 0.6 | 3.0 | Ressourcengebäude | 20 | 2 |
| Sprengmeister | 2 | 60 | einmalig: 400 an Mauern r 1.5, 60 an Gebäuden | – | 0.6 | 3.0 | Mauern | 40 | 2 |
| Schildträger | 5 | 800 | 22 | 1.5 s | 0.6 | 1.2 | nur Verteidigungen | 100 | 3 |
| Katapult | 3 | 120 | 30, Fläche r 1 | 2.5 s | 8 | 0.8 | nächstes Gebäude, schiesst über Mauern | 90 | 3 |
| Magier | 4 | 110 | 42, Fläche r 1 | 1.5 s | 3 | 1.6 | nächstes Gebäude | 100 | 4 |
| Bombenballon (Luft) | 4 | 380 | 50, Fläche r 1 | 2.0 s | 0.6 | 1.0 | nur Verteidigungen | 108 | 4 |
| Heiler (Luft) | 5 | 300 | heilt 30/s in r 2 | 0.5 s | 4 | 1.5 | folgt nächster Bodentruppe | 110 | 5 |
| Greif (Luft) | 6 | 500 | 45 | 1.0 s | 1.0 | 2.0 | nächstes Gebäude | 150 | 5 |
| Steingolem | 12 | 2400 | 25 | 2.0 s | 0.6 | 0.8 | nur Verteidigungen | 220 | 6 |

Sonderregeln: Steingolem zerfällt beim Tod in 2 Mini-Golems (je 400 HP, 10/s,
Schlag alle 1.0 s, Tempo 1.2, Ziel Verteidigungen, 0 Plätze). Heiler heilen
keine Lufttruppen und keine Heiler. Gibt es kein Gebäude des Zieltyps mehr,
greift die Truppe das nächste beliebige Gebäude an. Mauern sind nie «nächstes
Gebäude», nur Wegblocker. Lufttruppen fliegen geradeaus über alles.

Forschung (Labor, kostet Energie): pro Stufe +15 % HP und Schaden. Stufe 2:
100, 3: 200, 4: 350, 5: 550 Energie. Maximal = Labor-Stufe.

## 5 Gebäude

Dorf-Raster 26 × 26 Felder. Maximale Stufe eines Gebäudes = min(Rathaus-Stufe
+ 1, eigenes Maximum). Upgrade-Regel (alle Gebäude ausser Rathaus, Kaserne,
Armeelager, Labor): jede Stufe +20 % HP und Schaden bzw. Produktion; Kosten =
Baukosten × 0.75 × (Zielstufe − 1), gerundet. Bezahlen mit Gold oder Energie
oder gemischt.

Verteidigungen (max. Stufe 5):

| Gebäude | Grösse | HP | Schaden/s | Schuss alle | Reichweite | Trifft | Gold |
|---|---|---|---|---|---|---|---|
| Kanone | 3×3 | 570 | 54 | 0.8 s | 7 | Boden | 120 |
| Bogenturm | 3×3 | 510 | 30 | 0.5 s | 9 | Boden + Luft | 130 |
| Mörser | 3×3 | 610 | 22, Fläche r 1.5 | 3.0 s | 4 bis 11 | Boden | 180 |
| Luftabwehr | 3×3 | 680 | 80 | 1.0 s | 10 | nur Luft | 135 |
| Flammenwerfer | 2×2 | 610 | 47, Kegel 60° | 0.2 s | 4 | Boden | 160 |
| Blitzturm | 2×2 | 540 | 61 | 0.6 s | 6 | Boden + Luft | 220 |
| Ballista | 3×3 | 680 | 81 | 3.0 s | 12 | Boden | 220 |

Blitzturm ist unsichtbar und nicht angreifbar, bis eine Truppe näher als 6
Felder ist; danach dauerhaft sichtbar.

Fallen und Mauern (Fallen sind für den Angreifer unsichtbar, zählen nicht für
%):

| Objekt | Wirkung | Gold |
|---|---|---|
| Mauer 1×1 | 300 HP (St. 2: 360, 3: 430, 4: 520, 5: 620) | 5 |
| Bombe 1×1 | löst aus bei Bodentruppe in r 1, explodiert nach 0.5 s: 60 Schaden r 1.5 | 30 |
| Federfalle 1×1 | löst aus bei Bodentruppe darauf; entfernt Bodentruppen in r 1 nach ID sortiert bis max. 5 Plätze | 60 |
| Luftmine 1×1 | löst aus bei Lufttruppe in r 1.5: 250 Schaden an dieser Truppe | 50 |

Fallen sind nach dem Auslösen für diesen Kampf verbraucht.

Haupt- und Wirtschaftsgebäude:

| Gebäude | Grösse | HP | Wirkung | Gold |
|---|---|---|---|---|
| Rathaus | 4×4 | 1500 (+400/Stufe) | bestimmt Limits, max. St. 5 | St. 2: 400, 3: 720, 4: 1120, 5: 1600 (nur Gold) |
| Kaserne | 3×3 | 500 | schaltet Truppen frei, max. St. 6 | Upgrade: 150 / 300 / 500 / 800 / 1100 |
| Armeelager | 4×4 | 600 | 20 Plätze, +8 pro Stufe, max. St. 6 | Upgrade: 150 / 300 / 500 / 800 / 1100 |
| Labor | 3×3 | 500 | Forschung bis Labor-Stufe, max. St. 5 | Bau 250; Upgrade 300 / 500 / 800 / 1100 |
| Goldmine | 2×2 | 350 | +55 Gold pro Raid | 250 |
| Energiegenerator | 2×2 | 350 | +60 Energie pro Raid | 250 |
| Goldlager | 3×3 | 500 | +1000 Lagergrenze Gold | 150 |
| Energiespeicher | 3×3 | 500 | +800 Lagergrenze Energie | 150 |

Kaserne-, Armeelager- und Labor-Upgrades: Gold oder Energie, +20 % HP pro
Stufe.

Limits pro Rathaus-Stufe (RH1/RH2/RH3/RH4/RH5):
Kanone 2/2/3/3/4 · Bogenturm 1/2/2/3/3 · Mörser 0/1/1/2/2 · Luftabwehr
0/1/1/2/2 · Flammenwerfer 0/0/1/1/2 · Blitzturm 0/0/0/1/2 · Ballista
0/0/0/1/1 · Bombe 2/3/4/5/6 · Federfalle 0/1/2/2/3 · Luftmine 0/1/1/2/3 ·
Mauer 15/30/45/60/75 · Goldmine 1/1/2/2/3 · Energiegenerator 1/1/2/2/3 ·
Goldlager 1/1/2/2/3 · Energiespeicher 1/1/2/2/3 · Labor 0/1/1/1/1 · Kaserne,
Armeelager, Rathaus je 1.

Kaserne schaltet frei: St. 1 Krieger, Bogenschütze · St. 2 Plünderer,
Sprengmeister · St. 3 Schildträger, Katapult · St. 4 Magier, Bombenballon ·
St. 5 Heiler, Greif · St. 6 Steingolem.

Startdorf: Rathaus St. 1 (Mitte), Kaserne St. 1, Armeelager St. 1, 8 Mauern.
Startarmee: 10 Krieger, 6 Bogenschützen. Keine Verteidigung (die erste Kanone
kommt im Tutorial).

## 6 Sichtbare Upgrades

Jede Stufe jedes Gebäudes und jeder Truppe sieht sichtbar anders aus.

Mauern: St. 1 Holzpalisade · St. 2 grauer Feldstein · St. 3 behauene
Steinblöcke mit Eisenbändern · St. 4 dunkler Basalt mit Zinnen · St. 5
goldverzierter Stein mit leuchtenden Runen. Mauern verbinden sich automatisch
mit Nachbarn (gerade, Ecke, T, Kreuz, Ende, einzeln), auch bei verschiedenen
Stufen. Risse unter 50 % HP, bröckelnd unter 25 %. Knopf «Alle Mauern
upgraden» upgradet die schwächsten zuerst, so viele wie bezahlbar.

Andere Gebäude: St. 1 Holz und Seil · St. 2 Steinsockel, Metallbeschläge ·
St. 3 neue Form (z. B. Kanone Doppellauf, Bogenturm höher mit Dach) · St. 4
dunkles Metall, Banner in Spielerfarbe · St. 5 Gold-Details, Leucht-Effekt,
stärkerer Schuss-Effekt.

Truppen: Rüstung Leder → Eisen → Stahl → Dunkelstahl → Gold je
Forschungsstufe; ab Stufe 3 andere Waffe.

Rathaus: Holzhaus → Steinhaus → Turm → Burg → Festung.

Lange drücken auf ein Gebäude zeigt Name, Stufe, HP.

## 7 Kobold-Dörfer

Alle Spieler eines Matches greifen in derselben Runde dasselbe Layout an
(Seed). 4 Layouts pro Art. Kobold-Gebäudestufe = Ante-Nr. (max. 5). Beute: 20
% im Kobold-Rathaus, 80 % verteilt auf Goldlager (Gold) bzw. Energiespeicher
(Energie); Auszahlung anteilig zum zugefügten Schaden an diesen Gebäuden.

Kobold-Lager (Ante 1): Rathaus 1150 HP, 1 Kanone, 1 Bogenturm, 10 Mauern, 2
Goldlager, 1 Energiespeicher, 3 Hütten. Ziel mit Startarmee: 60–80 %.

Kobold-Festung (Ante 1): Rathaus 1500 HP, 2 Kanonen, 1 Bogenturm, 1 Mörser, 1
Luftabwehr, 2 Bomben, 20 Mauern als geschlossener Ring um Rathaus und Lager,
3 Goldlager, 2 Energiespeicher, 4 Hütten. Ziel mit Startarmee: 25–40 %.

Neu in der Festung: Ante 2 Flammenwerfer, Federfalle · Ante 3 Blitzturm,
Luftmine, 2. Mörser · Ante 4 Ballista · Ante 5+ 2. Blitzturm. Kobold-Lager
bekommt ab Ante 2 je 1 Verteidigung mehr (abwechselnd Bogenturm, Kanone).

Kobold-Verteidigungen haben 74 % der HP und des Schadens der Spieler-Verteidigungen.

Kobold-Gebäude: Goldlager 400 HP, Energiespeicher 400 HP, Hütte 230 HP, +20 %
pro Stufe.

## 8 Tutorial (Bauphase A in Ante 1)

Alle Spieler bekommen dasselbe gratis: (1) eine Kanone platzieren, (2) diese
Kanone gratis auf Stufe 2 upgraden, (3) 3 Krieger gratis ausbilden (einzeln).
«Bereit» erst danach möglich. Option «kurz»: alles wird automatisch erledigt
(Kanone neben das Rathaus).

Die Gratis-Schritte sind eigene Aktionen (tutorialPlaceCannon,
tutorialUpgradeCannon, tutorialTrain), damit sie im Multiplayer für alle gleich
geprüft werden: nur in Bauphase A von Ante 1, je einmal pro Seite (Krieger:
dreimal je einer). Im 2vs2 erledigt sie der Spieler, der zuerst tippt.
Mit Tutorial «normal» erklärt der Kobold-Erzähler «Knirps» die ersten Schritte
im Kampf und in der Bauphase; der allererste Kobold-Lager-Raid dauert dafür
60 statt 45 Sekunden.

## 9 Kampfregeln

Schlachtfeld = Dorf-Raster 26 × 26 plus 2 Felder Rand rundum (30 × 30).
Simulation mit 10 Ticks pro Sekunde, nur Ganzzahlen: Positionen in
Tausendstel-Feldern, HP und Schaden intern ×100. Absetzen nur auf Feldern mit
mindestens 2 Felder Abstand zu jedem Gebäude inklusive Mauern (rote Zone wird
angezeigt). Antippen = 1 Einheit, gedrückt halten = 5 Einheiten pro Sekunde.
Truppen erscheinen nach 5 Ticks (Portal-Animation 0.5 s).

Zielwahl: nächstes passendes Gebäude nach Luftlinie zum nächsten Feld des
Gebäudes; Gleichstand → kleinere Gebäude-ID. Ziel wird behalten, bis es
zerstört ist.

Wegfindung Boden: A* auf dem Raster (8 Richtungen, keine Ecken schneiden).
Kein Weg oder Weg länger als 3 × Luftlinie → die Truppe greift die erste
Mauer auf der Luftlinie an. Neuberechnung, wenn eine Mauer fällt.
Begrenzung (v0.25): höchstens 20 neue A*-Suchen pro Tick (Ergebnisse aus dem
Pfad-Cache zählen nicht). Die Truppen kommen in ID-Reihenfolge dran; wer keine
Suche mehr bekommt, läuft auf dem alten Weg weiter (gleiches Ziel) oder wartet
und sucht im nächsten Tick.

Verteidigungen: zielen auf die nächste erreichbare Truppe in Reichweite;
Gleichstand → kleinere Truppen-ID; wechseln erst bei Tod oder Verlassen der
Reichweite.

Prozent = zerstörte Gebäude / alle Gebäude (ohne Mauern und Fallen),
abgerundet.

Sterne: 1 Stern ab 50 %, 1 Stern für zerstörtes Rathaus, 1 Stern für 100 %.

Kampfende: Zeit um, 100 %, keine Truppen mehr auf Feld und im Vorrat, oder
Aufgeben.

## 10 PvP und Leben

Wer verliert: weniger Sterne → weniger % → mehr Zeit gebraucht → sonst
Unentschieden. Gegnerisches Dorf erst beim Angriff sichtbar. Verlierer
bekommt Trotz-Bonus. Nach dem PvP sehen alle beide Replays.

## 11 2vs2

Ein Team = ein gemeinsames Rathaus, ein Dorf, eine Kasse, eine Armee,
gemeinsame Leben. Alle Zahlen wie im 1vs1. Beide Spieler bauen gleichzeitig;
ein Gebäude, das ein Spieler gerade hält, ist für den anderen gesperrt
(Spielerfarbe). Käufe prüft der Host in Ankunftsreihenfolge («Nicht genug
Gold»). Beide setzen gleichzeitig Truppen aus der gemeinsamen Armee ab
(Lockstep). Wollen beide im selben Tick die letzte Einheit, bekommt sie die
kleinere Spieler-ID. Ping: Feld lange drücken → Markierung «Hier angreifen» /
«Vorsicht» für 3 s. Beide müssen «Bereit» drücken.

## 12 Netzwerk und Determinismus

Gleiche Eingaben ergeben auf jedem Gerät exakt dasselbe Ergebnis. Seed-
basierter Zufall (mulberry32). Im Kampf werden nur Befehle gesendet: {Truppe,
Feld, Tick}. Ein Befehl gilt bei Tick + 5. Kommt eine Eingabe zu spät, wartet
die Simulation max. 1 s. Host: erstellt Raum (4-stelliger Code), führt Timer,
prüft Käufe, rechnet jedes Replay nach (Prüfsumme). Verlässt der Host das
Spiel, übernimmt der nächste. Verbindungsabbruch: 60 s Wiederverbinden; im
Kampf zählt, was abgesetzt war; im 2vs2 spielt der Partner weiter.

Räume (Firebase Realtime Database, Einrichtung: docs/FIREBASE.md): Code aus 4
Buchstaben ohne I und O, beim Erstellen per Transaktion als frei geprüft.
Ein Raum gilt 6 h, danach ist der Code wieder frei. Lobby: Modus 1vs1/2vs2,
Leben 1–5, Tutorial normal/kurz; Teams Blau/Rot (2vs2: zwei Plätze pro Team),
Wechsel per Tipp aufs andere Team, falls dort ein Platz frei ist. Beitreten nur
in der Lobby; wer schon Mitglied war, kommt jederzeit wieder hinein. Der Host
startet, sobald alle Plätze besetzt und verbunden sind. Nur der Host schreibt
`meta` und `match`; jeder schreibt nur seinen eigenen Spieler-Eintrag; Aktionen,
Kampf-Eingaben und Pings tragen die eigene uid. Zeiten (`phaseEndsAt`) sind
Server-Zeit; jedes Gerät rechnet mit `.info/serverTimeOffset` um.

Netz-Match 1vs1 (Ablauf: docs/NETZWERK.md): Der Host führt den Match-Zustand;
jedes Gerät rechnet seine eigenen Kämpfe, der Host rechnet sie mit den
Eingaben nach (bei falscher Prüfsumme gilt sein Ergebnis). Bau-Aktionen
erscheinen sofort und werden zurückgenommen, wenn der Host ablehnt. Das Dorf
der Gegenseite ist bis zur Sperre geheim (auch für die Datenbank-Regeln).
Kampfphasen beginnen mit 8 s Vorlauf (Zwischenkarte + Countdown), in dem die
Match-Uhr steht.

Netz-Match 2vs2 (Prompt 21, docs/NETZWERK.md): Bau-Aktionen beider Partner
gehen an den Host; Sperren beim Verschieben (verfallen nach 10 s), Partner-
Cursor (≤ 5/s), Schnell-Chat mit 6 Nachrichten. Kämpfe im Lockstep: Befehl
bei Tick + 5, Herzschlag alle 2 Ticks in derselben Liste; Tick T erst, wenn
der Partner T − 4 gemeldet hat, sonst warten («Warte auf Partner …» nach
1 s). Zu späte Befehle werden verworfen und gemeldet. Beide melden ihre
Prüfsumme; der Host rechnet nach (sein Ergebnis gilt) und schreibt bei
Abweichung einen Desync-Bericht mit dem Tick-Bereich.

Robustheit (Prompt 22, docs/NETZWERK.md):
- **Abbruch erkennen:** onDisconnect oder kein Herzschlag (`players/{uid}/lastSeen`,
  1×/s) seit über 3 s. Die anderen sehen «[Name] hat die Verbindung verloren –
  warte bis 60 s» mit Countdown. Phasen-Timer laufen weiter.
- **Im Kampf:** Was abgesetzt war, zählt. Der Host trägt
  `battles/{key}/dropped/{uid}` = letzter Eintrag ein; ab dort ignorieren alle
  dessen Befehle (deterministisch), der Partner wartet nicht mehr. Sind alle
  Spieler eines Kampfs weg, rechnet der Host ihn mit den abgesetzten Truppen.
- **Bauphase:** Das Dorf bleibt, wie es ist; bei Zeitablauf werden ungesetzte
  Gebäude mit autoPlace gesetzt (für alle, nach Gebäude-ID).
- **Rückkehr:** Raum-Code und uid liegen im Gerät; das Titelbild fragt «Match
  läuft noch – zurück ins Spiel?». Ein laufender Kampf wird als Zuschauer
  gezeigt, ab dem nächsten spielt man wieder mit.
- **60 s weg:** 1vs1 → Match verloren; 2vs2 → der Partner spielt allein (sein
  «Bereit» zählt nicht mehr), sind beide weg, verliert das Team.
- **Host-Wechsel:** Der Host schreibt `meta/hostHeartbeat` jede Sekunde. Fehlt
  er 5 s, übernimmt der verbundene Spieler mit der kleinsten uid (Transaktion
  auf `meta`). Der Host schreibt nach jeder Änderung den vollen Zustand nach
  `hostState/` (nur Host lesbar); Aktionen haben IDs, bestätigte werden nie
  doppelt angewendet.
- **Prüfungen:** Aktionen nur bekannte Typen und Felder, nur in Bauphasen;
  Kampf-Befehle nur bekannte Truppen, eigene Spieler-Nummer, erlaubtes Feld;
  Snapshots über validateVillage. Prüfsumme jedes Kampfs, Host rechnet nach.
- **Version:** `meta.version` = Spielversion; andere Versionen dürfen nicht
  beitreten («Bitte Spiel aktualisieren»).
- **Aufräumen:** Der Host löscht den Raum 10 min nach Match-Ende; ältere Räume
  (über 6 h) gibt die Regel frei, der nächste Host räumt seine alten auf.
- **Fehler-Log** im Gerät (Desyncs, Ablehnungen, Verbindung), Entwicklermenü
  «Log kopieren».

## 13 Balancing-Zielwerte

Startarmee vs. Kobold-Lager A1: 60–80 % · PvP-Schnitt 40–60 % · 3 Sterne im
PvP unter 15 % · Unentschieden unter 5 % · keine Truppe über 40 % der Plätze
in Gewinner-Armeen · jede Truppe in mind. 15 % der Armeen ab Ante 3 ·
Siegquote jeder Bot-Strategie 35–65 % · Siegquote nach erster PvP-Niederlage
mind. 30 % · Dauer bei 3 Leben 14–20 min.

Kampfwert = Wurzel(HP × Schaden/s) × F / Kosten. Truppen sollen 1.35–1.65 pro
Energie liegen, Verteidigungen 0.9–1.15 pro Gold.

## 14 Ton und Haptik
- Alles per Web Audio synthetisiert (Oszillatoren, Rauschen, Hüllkurven, Filter), keine Dateien.
  Code in `src/audio/`; `src/core` kennt kein Audio, Auslöser sind `battle.events` und UI-Ereignisse.
- Der AudioContext startet erst bei der ersten Berührung/Taste (Handy-Regel).
- Kanäle Musik, Effekte, Bedienung mit eigener Lautstärke (0/25/50/75/100 %) und Master-Stumm;
  gespeichert im Gerät. Höchstens 16 Effekt-Stimmen (UI eigene 6), gleicher Sound innerhalb
  50 ms nur einmal; leichte Stereo-Verteilung nach Bildschirm-x.
- Musik: «Dorf» (Bauphase, 90 BPM), «Raid» (Kampf, 140 BPM, letzte 10 s +10 % Tempo),
  «Blutmond» (Raid in Moll, ab der Blutmond-Ante), «Titel» (Dorf mit voller Besetzung);
  nahtlose Schleifen von 60–90 s, 1 s Überblenden.
- Haptik (abschaltbar): Fehler, Leben verloren, grosse Explosion (Gebäude ab Grösse 3).
- Sandbox → «Sound-Test»: ein Knopf pro Sound, Varianten, Musik-Umschalter.

## 15 Menüs, Replays, Einstellungen
- Einheitlicher Pixel-Stil: Holzrahmen-Tafeln, Pergament für Texte, Knöpfe mit Druck-Animation
  und Klick-Ton. Szenenwechsel mit Pixel-Wischen (0.3 s). Alle Menütexte in `src/ui/texts.js`.
- Titel: animiertes Kobold-Lager (echter Kampf in halber Geschwindigkeit), langsamer
  Tag-Nacht-Wechsel, Logo mit Glanz. Knöpfe: Einzelspieler, Mehrspieler, Wie spielt man?,
  Replays, Einstellungen, oben links «Credits». Unten rechts klein die Spielversion
  (`CONFIG.net.gameVersion`, dieselbe wie `meta.version` im Mehrspieler).
- Credits: Entwickler, Schrift und Bibliotheken mit Lizenz; Knöpfe «Datenschutz»
  (`privacy.html`, DE + EN), «Impressum» (`impressum.html`), «Lizenzen» (`LICENSES/`).
- «Wie spielt man?»: 6 Seiten (Ante-Ablauf, Gold & Energie, Truppen und Konter, Verteidigungen,
  PvP/Leben/Blutmond, 2vs2) und «Nachschlagen» mit allen Werten, automatisch aus `CONFIG`.
- Einstellungen (im Gerät): Lautstärken, Vibration, Bildschirmwackeln, Schadenszahlen,
  Grafikqualität (Hoch / Mittel / Sparsam = halbe Partikel, kein Leuchten, 30 FPS,
  Bildschirm-Pixelverhältnis 1). Hoch und Mittel zeichnen in HD (`menus.quality.*.artRes`
  = 3 bzw. 2 Bildpunkte pro Kunst-Pixel): Gebäude und Truppen geglättet mit weichem
  Licht-Verlauf und feiner Kontur, ruhiger Rasen mit weichen Flecken, runde Felsen und Bäume,
  feine Schraffur der roten Zone, Schrift «Fredoka» statt der Pixel-Schrift. Sparsam bleibt
  im Pixel-Stil (artRes 1, «Press Start 2P»).
  Linkshänder-Modus (Truppenleiste und Knöpfe gespiegelt), Spielername,
  Tutorial-Hinweise zurücksetzen, Entwicklermodus.
- Replays: Nach jedem Kampf werden Erstellungs-Parameter + Eingaben gespeichert (kein Zustand,
  abgespielt wird deterministisch neu), die letzten 20 Matches. Abspielen mit ×1/×2/×4, Pause,
  Spulen (= neu rechnen bis zum Ziel-Tick); Prüfsumme wird mit dem Original verglichen.
  «Teilen» erzeugt einen Link `?replay=CODE` (JSON, deflate-komprimiert, base64url); fremde
  Codes werden vor dem Abspielen geprüft (nur bekannte Gebäude/Truppen, Grenzen).
- Match-Ende: Konfetti bei Sieg; Statistik: Antes, PvP-Sterne, Prozent pro PvP (Balken),
  meistgenutzte Truppe, höchste Rathaus-Stufe, längster Angriff. «Revanche» und «Menü».
- Revanche im Netz: Ein beendeter Raum kann nicht wiederverwendet werden (Kampf-Eingaben und
  Ergebnisse sind in Firebase nur einmal schreibbar). Der Host öffnet einen neuen Raum mit
  denselben Einstellungen und schreibt dessen Code als `meta.rematch` in den alten; wer
  «Revanche» drückt, folgt automatisch. Der Host startet in der Lobby.

- Effekte, die sich gut anfühlen (`CONFIG.juice`, nur Anzeige): Druckwelle unter jedem
  zerstörten Gebäude; aus Gebäuden (nicht Mauern) fliegen Münzen in die Beute-Anzeige
  (im PvP zur Prozentzahl), jede mit hellem «Pling», Tonhöhe steigt bei Serien; Beute- und
  Prozent-Anzeige hüpfen; neuer Stern mit Strahlenkranz und kurzer Vibration; Knöpfe
  federn (gedrückt kleiner, beim Loslassen kurz grösser); in der Bauphase staucht und
  federt ein Gebäude, wenn es neu gesetzt, verschoben oder verbessert wurde.

## 16 Leistung, Handy, PWA

- Ziel: 60 FPS auf einem Mittelklasse-Handy (2021), mindestens 30 FPS auf älteren Handys mit
  Grafik «Sparsam». Messung und Werte: `docs/LEISTUNG.md`; Stresstest in der Sandbox.
- Grafik «Sparsam»: Pixelverhältnis 1, keine Leucht-Effekte, halbe Partikel, höchstens 30 FPS.
- Bauphase ohne Eingabe und ohne Kamera-Bewegung: höchstens 30 FPS. Versteckter Tab: kein
  Zeichnen, Logik und Netz laufen weiter.
- Tippflächen mindestens 44 pt; Spielfläche innerhalb der Safe-Area; kein Pull-to-Refresh.
- Im Match bleibt der Bildschirm an (Wake Lock, falls vorhanden). Vollbild-Knopf auf Android,
  auf dem iPhone Hinweis «Zum Home-Bildschirm hinzufügen».
- PWA: Manifest (Querformat, Vollbild, Icons 192/512), Service Worker mit versioniertem Cache
  aller Spieldateien; Einzelspieler startet offline, Mehrspieler braucht Internet. Neue Version
  → «Update verfügbar – neu laden».

## 17 Balancing-Verlauf

### 2026-12-18 · Version 0.26.0 · Bot-Test (`tools/bot-test.mjs`, Seed 1)

Regeln des Durchlaufs: nur Werte in `src/config.js`, höchstens 3 Änderungen pro
Runde, je höchstens 10–15 %, Reihenfolge Kosten → HP → Schaden → Reichweite;
nach jeder Runde 1000 Matches; Runden, die einen anderen Zielwert
verschlechtern, werden zurückgenommen; höchstens 5 Runden.

| Runde | Änderungen | Ergebnis (3 Leben, 1000 Matches) | Entscheid |
|---|---|---|---|
| 1 | Bogenturm 130 → 115 Gold, Luftabwehr 120 → 135 Gold, Kobold-Lager-Rathaus 1000 → 1150 HP | 24/36; luft 26 → 22 %, ausgeglichen > 65 % | zurück |
| 2 | Bogenschütze 25 → 22 Energie, Flammenwerfer 160 → 180 Gold, Kanone 120 → 135 Gold | 24/36; PvP-Schnitt 69.8 %, 3 Sterne 42.7 % | zurück |
| 3 | Rathaus 1500 → 1725 HP, Kaserne 500 → 575 HP, Kobold-Lager-Rathaus 1150 HP | 24/36; ausgeglichen > 65 %, luft 22.6 % | zurück (nur Lager-Rathaus behalten) |
| 4 | Mörser 22 → 19, Flammenwerfer 47 → 41, Bombe 60 → 52 Schaden | 24/36; masse 19 → 27 %, aber turtle 86.8 %, PvP 68.8 %, 3 Sterne 41.1 % | zurück |
| 5 | Hütte 200 → 230 HP, Luftabwehr 120 → 135 Gold, Bombenballon 120 → 108 Energie (+ Lager-Rathaus 1150 HP) | 26/36; Kobold-Lager 75 % | behalten |

Gültige Änderungen: Kobold-Lager-Rathaus 1150 HP, Hütte 230 HP, Luftabwehr
135 Gold, Bombenballon 108 Energie. Schlussmessung 2000 Matches: 3 Leben
25/36 → 26/36, 1 Leben 15/35 → 16/35 (Bericht: `docs/balance-report.md`).

Befund: Mit den heutigen Bot-Strategien lassen sich die Zielwerte nicht nur über
Zahlen erreichen. turtle (70 % Verteidigung) gewinnt bei jeder geprüften
Änderung über 80 %, während masse und luft kaum verteidigen und im PvP
fast alles verlieren (PvP-Schnitt 67 %, 3 Sterne 40 %). Schwächere
Verteidigungen senken turtle nicht, erhöhen aber PvP-Prozent und 3-Sterne-Quote;
stärkere Verteidigungen tun das Umgekehrte. Heiler, Greif und Steingolem
erscheinen nie, weil die Matches (Ø 4 Antes) vor Kaserne 5–6 enden. Nächster
Schritt braucht einen Entscheid ausserhalb von `config.js` (Bot-Strategien,
Limits oder Ablauf).

