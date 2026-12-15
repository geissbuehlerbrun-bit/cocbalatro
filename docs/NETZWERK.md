# Netz-Match 1vs1 (Prompt 20)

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
| `src/ui/net-bot.js` | Fake-Gegner für `?fake=1` (builder + attacker) |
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
| `battles/{ante}_{art}_{s}/inputs/{id}` | Spieler der Seite s | Mitglieder |
| `battles/{ante}_{art}_{s}/result` | Spieler der Seite s (einmal) | Mitglieder |
| `battles/{ante}_{art}_{s}/verdict` | Host | Mitglieder |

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

## Fehlerfälle
- **Ergebnis fehlt** (Handy weg): Nach Zeit plus Nachfrist zählt 0 Sterne, 0 % (core `fillMissing…`).
- **Host lädt neu:** Lobby → Raum wieder betreten → `resume()` liest `public`, beide Seiten, `acks` und Snapshots aus Firebase.
  Schon verarbeitete Aktionen werden über `acks` übersprungen.
- **Client lädt neu:** wie oben, ohne Host-Teil. Die laufende Phase beginnt auf dem Gerät neu.
- **Noch nicht gebaut:** Host-Übernahme mitten im Match (wenn der Host ganz verschwindet), 2vs2 im Netz.

## Testen
- `npm test` → `tools/test-net-match.mjs`: Host und zwei Bots spielen ein ganzes Match im Speicher-Nachbau.
  Geprüft werden Phasen, Uhr, Aktionen, Geheimhaltung, Prüfsumme und `resume`.
- Regeln im Emulator: siehe `docs/FIREBASE.md` → `tools/rules-emulator.mjs`, Teil 2.
  Dort laufen echter Host, Client und Bot gegen die Regeln.
- Allein im Browser: `index.html?fake=1` → Mehrspieler → Raum (1 gegen 1) → Starten.
