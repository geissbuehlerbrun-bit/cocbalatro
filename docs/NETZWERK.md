# Netz-Match 1vs1 und 2vs2 (Prompt 20, 21)

Grundprinzip: Der **Host** ist die Autorität für den Match-Zustand. Jedes Handy
rechnet seine **eigenen Kämpfe lokal**; der Host rechnet jeden Kampf mit den
gemeldeten Eingaben nach. Der Host ist gleichzeitig ein normaler Client.

| Datei | Aufgabe |
|---|---|
| `src/net/net-match.js` | Host: Seed, Match, Uhr, Aktionen, Snapshots, Nachrechnen |
| `src/net/net-client.js` | Client: liest public + eigene Seite, optimistische Aktionen, Kampfdaten |
| `src/net/match-sync.js` | gemeinsam: Datenformat, Kampf-Schlüssel und -Parameter, Uhr |
| `src/ui/net-controller.js` | Phasen → Szenen (Raid, Bauphase, PvP, Ende) |
| `src/ui/net-session.js` | verbindet Lobby, Client, Host, Fake-Bot und Szenen |
| `src/ui/net-bot.js` | Fake-Spieler (bauen, Bereit, angreifen; 2vs2 im Lockstep) |
| `src/net/lockstep.js` | 2vs2: gemeinsamer Kampf, Tor, Herzschläge, zu späte Befehle |
| `src/net/team.js` | 2vs2: Sperren, Partner-Cursor, Schnell-Chat, Pings |
| `src/ui/build-coop.js`, `src/ui/battle-coop.js` | 2vs2: Anzeige im Bauen (Leuchten, Hand, «Du ✓ / Partner …», Chat) und im Kampf (Ping-Menü) |
| `src/ui/bot-runner.js`, `bot-worker.js`, `bot-spawn.js` | Fake-Spieler, je in einem eigenen Worker |
| `src/net/worker-db.js` | Offline-Testmodus: Datenbank des Hauptprogramms für Worker |
| `src/net/lag.js` | Entwicklermenü: künstlicher Lag 0 / 150 / 400 ms |
| `tools/make-rules.mjs` | erzeugt `database.rules.json` |

## Daten in Firebase (`rooms/{code}/…`)

| Pfad | Wer schreibt | Wer liest |
|---|---|---|
| `meta` | Host | alle Angemeldeten |
| `players/{uid}` | der Spieler selbst | Mitglieder |
| `match/public` `{phase, ante, phaseEndsAt, startAt, state}` | Host | Mitglieder |
| `match/sides/{s}` `{state, acks}` | Host | Seite s; die andere Seite erst ab `pvp` |
| `actions/{id}` `{uid, action, clientTs}` | Spieler (eigene uid) | nur Host |
| `actionsResult/{id}` `{uid, ok:false, reason}` | Host | Mitglieder |
| `snapshots/{ante}/{s}` `{state}` | Host (in der Sperre) | eigene Seite; die andere ab `lock` |
| `battles/{ante}_{art}_{s}/inputs/{id}` | Spieler der Seite s: Befehle und Herzschläge `{kind:'clock', tick}` | Mitglieder |
| `battles/{ante}_{art}_{s}/results/{uid}` | jeder Spieler der Seite s (einmal) | Mitglieder |
| `battles/{ante}_{art}_{s}/late/{id}` | Spieler der Seite s: Befehl kam bei ihm zu spät | Mitglieder |
| `battles/{ante}_{art}_{s}/verdict` | Host `{ok, stars, percent, checksum, desync}` | Mitglieder |
| `locks/{s}/{gebäudeId}` `{uid, at}` | Team s (Transaktion) | nur Team s |
| `cursors/{s}/{uid}` `{x, y, at}` | der Spieler selbst | nur Team s |
| `chat/{s}/{id}` `{uid, msg, at}` | Team s | nur Team s |
| `pings/{ante}_{art}_{s}/{id}` `{uid, kind, cellX, cellY, at}` | Team s | nur Team s |

`art` = `lager`, `festung` oder `pvp`. `state` ist JSON-Text (Firebase löscht
leere Listen und `null`, JSON-Text kommt unverändert zurück). Aktionen werden
aus demselben Grund als JSON-Text gesendet.

**Geheimhaltung:** Lese-Rechte vererben sich in Firebase nach unten und lassen
sich nicht wieder entziehen. Darum gibt es kein Leserecht auf den ganzen Raum
und keines auf ganz `match`, sondern eines pro Teil.

## Uhr

- Match-Tick t ⇔ Server-Zeit `startAt + t × 100 ms`.
- Alle Timer zeigen `phaseEndsAt − (Date.now() + serverTimeOffset)`.
- Zu Beginn jeder Kampfphase schiebt der Host `startAt` um 8 s
  (`CONFIG.net.battleLeadSeconds`): Zwischenkarte und Countdown kosten keine
  Kampfzeit (im Einzelspieler steht die Uhr dann ganz still).
- Die Simulation zählt nur Ticks, nie die Uhr.

## Ablauf der Nachrichten pro Phase

**Start (Lobby)**
1. Host tippt «Starten». Bedingung: alle Plätze besetzt und verbunden.
2. Host erzeugt einen Seed und das Match (`createMatch`).
3. Host schreibt `match/public` und `match/sides/0`, `match/sides/1` in einem Schritt.
4. Host schreibt `meta {seed, state: 'playing'}`.
5. Alle Clients sehen `state = playing`, starten ihre Session und lesen `match/public` und `match/sides/{eigene}`.

**Raid Kobold-Lager / Kobold-Festung**
1. Host: Phasenwechsel, `startAt += Vorlauf`, schreibt `match/public`.
2. Host beobachtet `battles/{ante}_{art}_{0|1}/result`.
3. Client: Zwischenkarte, Countdown, Kampf lokal mit Seed aus `match/public`.
4. Client: jede Eingabe sofort nach `battles/…/inputs`.
5. Client: Kampfende → `battles/…/result {stars, percent, ticks, checksum, loot, inputCount}`.
6. Host: liest die `inputs`, rechnet mit `replayBattle` nach und schreibt `verdict {ok, …}`.
   Bei falscher Prüfsumme gilt das Host-Ergebnis (Log-Meldung).
7. Host: `submitRaidResult`. Wenn beide da sind oder die Zeit plus Nachfrist um ist, geht es weiter zur Bauphase.
   Neue Ressourcen landen in `match/sides/{s}`.

**Bauphase A / B**
1. Client: die Aktion lokal mit `applyAction` prüfen und sofort anzeigen.
2. Client: senden nach `actions/{id}`.
3. Host: liest `actions/` in Ankunftsreihenfolge (push-Schlüssel) und wendet an (`applyAction` oder `setReady`).
4. Host: schreibt `match/sides/{s}` mit `acks[uid] = id`. Der Client verwirft alle eigenen Aktionen ≤ id.
5. Abgelehnt: Host schreibt `actionsResult/{id} {ok:false, reason}`. Der Client nimmt die Aktion zurück und zeigt den Grund.
6. «Bereit» ist eine Aktion `{type: 'ready'}`.
7. Alle bereit oder Zeit um: Host wechselt die Phase.

**Sperre (3 s)**
1. Host schreibt `snapshots/{ante}/0` und `snapshots/{ante}/1`.
2. Clients zeigen «PvP!» und laden die Snapshots. Ab jetzt ist das Gegner-Dorf lesbar.

**PvP**
1. Host: `startAt += Vorlauf`, beobachtet `battles/{ante}_pvp_{0|1}/result`.
2. Client: greift das Snapshot-Dorf der Gegenseite mit der eigenen Snapshot-Armee an. Kein Lockstep, jeder greift allein an.
3. Client: Eingaben laufend nach `inputs`, am Ende `result`.
4. Host: rechnet nach und meldet beide Ergebnisse mit `submitPvpResult`.
5. Host: wertet aus (Leben, Trotz-Bonus, Verlauf) und schreibt `public` mit `sidesPublic[].history`.
6. Client: Die Ergebnis-Karte wartet («Warte auf den Gegner …») auf die Auswertung des Hosts.
7. Client: lädt die Eingaben des Gegners und zeigt dann die Karte mit der Host-Auswertung. «Gegner ansehen» spielt den Angriff aufs eigene Dorf nach.

**Ergebnis (10 s) → nächste Ante, oder Ende**
1. Host: neue Kobold-Layouts, Phase `raidLager`.
2. Ende: Phase `finished` mit `winner`. Clients zeigen das Ende nach «Weiter» oder spätestens nach 10 s.

## 2vs2 (Prompt 21)

Ein Team ist eine Seite: ein Dorf, eine Kasse, eine Armee, gemeinsame Leben.
Spieler-IDs: Blau 1 und 2, Rot 3 und 4 (Platz 0 helle, Platz 1 dunkle Farbe).

**Gemeinsames Bauen**
1. Beide senden Aktionen nach `actions/`. Der Host wendet sie in Ankunftsreihenfolge an und schreibt `match/sides/{s}`.
   Beide sehen so live, was der Partner macht.
2. Reicht das Gold beim späteren Kauf nicht mehr, bekommt er die Ablehnung `actionsResult/{id}` «Nicht genug Gold».
3. Halten zum Verschieben: Die Transaktion setzt `locks/{s}/{id} = {uid, at}`.
   Sie schlägt fehl, wenn der Partner das Gebäude hält.
   Beim Partner leuchtet das Gebäude in der Farbe des Spielers und ist nicht anfassbar.
4. Loslassen löscht die Sperre. Nach 10 s ist sie ungültig, bei Verbindungsabbruch löscht `onDisconnect` sie.
5. Finger auf dem Dorf: `cursors/{s}/{uid}` höchstens 5× pro Sekunde. Beim Partner erscheint eine kleine Hand.
6. Schnell-Chat: `chat/{s}/{id}` mit einer von 6 Nachrichten. Sie erscheint 4 s lang als Blase über dem Namen.
7. «Bereit»: Beide Spieler einer Seite müssen bereit sein. Die Anzeige lautet «Du ✓ / Partner …».

**Gemeinsamer Angriff (Lockstep)**
1. Beide Handys rechnen denselben Kampf.
2. Absetzen: Der Befehl geht mit `tick` = aktueller Tick und `execTick` = tick + 5 nach `battles/{key}/inputs`.
3. Alle 2 Ticks folgt ein Herzschlag `{kind: 'clock', tick}` in dieselbe Liste. Die Reihenfolge eines Absenders bleibt damit erhalten.
4. Tick T wird erst gerechnet, wenn jeder Partner mindestens T − 4 gemeldet hat.
   Danach kann für T nichts mehr kommen, denn jeder spätere Befehl wird bei ≥ T + 1 ausgeführt.
5. Wartet ein Gerät länger als 1 s (10 Ticks), zeigt es «Warte auf Partner …».
   Ist der Partner getrennt (`players/{uid}/connected = false`), spielt man allein weiter.
6. Kommt ein Befehl trotzdem zu spät, wird er verworfen und gezählt.
   Er landet in `battles/{key}/late/{id}`, der Absender sieht «zu spät», und der Host lässt ihn beim Nachrechnen weg.
7. Wollen beide im selben Tick die letzte Einheit, bekommt sie die kleinere Spieler-ID (core/battle.js).
8. Pings: Feld lange drücken (in der roten Zone oder ohne gewählte Truppe) öffnet das Menü «Hier angreifen» / «Vorsicht».
   Der Ping geht nach `pings/{key}/{id}` und ist bei beiden 3 s sichtbar.
9. Die Truppen des Partners tragen einen Farbring (hell bzw. dunkel).
10. PvP: Blau greift den Snapshot von Rot an und umgekehrt, gleichzeitig. Innerhalb jedes Teams läuft Lockstep.
    Kobold-Raids laufen genauso, jedes Team für sich.

**Ergebnis**
1. Beide Clients melden `results/{uid}` mit Prüfsumme und den Zustands-Prüfsummen alle 20 Ticks.
2. Der Host wartet auf beide, höchstens 6 s nach dem ersten (getrennte Partner zählen nicht).
   Dann rechnet er nach, und sein Ergebnis gilt.
3. Weichen Prüfsummen ab, schreibt er einen Desync-Bericht ins Protokoll und ins Urteil (`verdict.desync`).
   Darin steht, zwischen welchen Ticks das Gerät vom Host abwich.

## Testen allein
- `?fake=3`: Drei Bots (Partner und zwei Gegner) treten dem Raum bei, jeder in einem eigenen Web-Worker.
  - Mit Firebase verbindet sich jeder Worker selbst.
  - Im Offline-Testmodus sprechen die Worker über Nachrichten mit der Datenbank des Hauptprogramms.
  - Der Bot-Partner bildet nur Truppen aus und meldet sich im Chat.
  - Im Kampf setzt er im Lockstep die Hälfte der Armee ab.
- Entwicklermenü (5× aufs Logo tippen → Einstellungen): «Netz-Lag» 0 / 150 / 400 ms verzögert alle Netz-Nachrichten dieses Geräts in beide Richtungen.

## Fehlerfälle
- **Ergebnis fehlt** (Handy weg): Nach Zeit plus Nachfrist zählt 0 Sterne, 0 % (core `fillMissing…`).
- **Host lädt neu:** Lobby → Raum wieder betreten → `resume()` liest `public`, beide Seiten, `acks` und Snapshots aus Firebase.
  Schon verarbeitete Aktionen werden über `acks` übersprungen.
- **Client lädt neu:** wie oben, ohne Host-Teil. Die laufende Phase beginnt auf dem Gerät neu.
- **Noch nicht gebaut:** Host-Übernahme mitten im Match (wenn der Host ganz verschwindet).

## Testen
- `npm test` → `tools/test-net-match.mjs`: Host und zwei Bots spielen ein ganzes Match im Speicher-Nachbau.
  Geprüft werden Phasen, Uhr, Aktionen, Geheimhaltung, Prüfsumme und `resume`.
- Regeln im Emulator: siehe `docs/FIREBASE.md` → `tools/rules-emulator.mjs`, Teil 2.
  Dort laufen echter Host, Client und Bot gegen die Regeln.
- Allein im Browser: `index.html?fake=1` → Mehrspieler → Raum (1 gegen 1) → Starten; `?fake=3` mit «2 gegen 2».
- `npm test` → `tools/test-net-2v2.mjs`: Lockstep, zu späte Befehle, Sperren, Cursor, Chat, Host wartet auf beide Partner, ganzes Match mit vier Bots.
