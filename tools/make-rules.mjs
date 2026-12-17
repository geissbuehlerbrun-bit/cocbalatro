/**
 * Erzeugt database.rules.json (Firebase-Sicherheitsregeln) aus lesbaren
 * Bausteinen. Aufruf: node tools/make-rules.mjs
 *
 * Wichtig in Firebase: Lese- und Schreibrechte vererben sich nach unten und
 * lassen sich weiter unten NICHT wieder entziehen. Darum gibt es kein
 * Leserecht auf den ganzen Raum, sondern eines pro Teil – nur so bleibt
 * match/sides/{andereSeite} bis zum PvP geheim.
 */
import { writeFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';

const TTL = CONFIG.net.roomTtlHours * 3600 * 1000;
const LETTERS = CONFIG.net.codeLetters;
const R = "root.child('rooms/' + $code)";
const AUTH = 'auth != null';
const MEMBER = `${R}.child('players/' + auth.uid).exists()`;
const FRESH = `${R}.child('meta/createdAt').val() > now - ${TTL}`;
const HOST = `${R}.child('meta/hostId').val() === auth.uid`;
const MY_SIDE = `${R}.child('players/' + auth.uid + '/side').val()`;
const PHASE = `${R}.child('match/public/phase').val()`;
const IN = (/** @type {string[]} */ phases) => `(${phases.map((p) => `${PHASE} === '${p}'`).join(' || ')})`;
const OK = `${AUTH} && ${MEMBER} && ${FRESH}`;
const HOST_OK = `${AUTH} && ${HOST} && ${FRESH}`;
const OWN_BATTLE = `$battleKey.endsWith('_' + ${MY_SIDE})`;
const SAME_SIDE = `${MY_SIDE} + '' === $side`;
const LOCK_MS = CONFIG.net.lockSeconds * 1000;
const EXPIRED = (/** @type {string} */ d) => `${d}.child('meta/createdAt').val() < now - ${TTL}`;
const CLEAN_MS = CONFIG.net.cleanupMinutes * 60000;
// beendet und Aufräumfrist vorbei (Prompt 22)
const DONE = (/** @type {string} */ d) => `(${d}.child('meta/state').val() === 'finished' && ${d}.child('meta/finishedAt').val() < now - ${CLEAN_MS})`;
const FREE = `(!data.exists() || ${EXPIRED('data')} || ${DONE('data')})`;
const HOST_GONE = `${CONFIG.net.hostTimeoutSeconds * 1000}`;
// Host-Wechsel: alter Host getrennt oder Herzschlag zu alt; Rest von meta bleibt gleich
const TAKEOVER = `${MEMBER} && newData.child('hostId').val() === auth.uid`
  + ` && (${R}.child('players/' + data.child('hostId').val() + '/connected').val() === false`
  + ` || !data.child('hostHeartbeat').exists() || data.child('hostHeartbeat').val() < now - ${HOST_GONE})`
  + " && newData.child('seed').val() === data.child('seed').val() && newData.child('mode').val() === data.child('mode').val()"
  + " && newData.child('createdAt').val() === data.child('createdAt').val()";

const rules = {
  rules: {
    '.read': false,
    '.write': false,
    rooms: {
      $code: {
        '.validate': `$code.matches(/^[${LETTERS}]{${CONFIG.net.roomCodeLength}}$/)`,
        // nur zum Erstellen (Transaktion): freier oder abgelaufener Code
        // (oder beendet und Aufräumfrist vorbei); löschen: Host nach Match-Ende, jeder bei abgelaufenen
        '.read': `${AUTH} && ${FREE}`,
        '.write': `${AUTH} && ((${FREE} && newData.child('meta/hostId').val() === auth.uid`
          + ` && newData.child('meta/createdAt').val() > now - 60000 && newData.child('players/' + auth.uid).exists())`
          + ` || (!newData.exists() && (${EXPIRED('data')} || (data.child('meta/hostId').val() === auth.uid`
          + ` && data.child('meta/state').val() === 'finished'))))`,
        meta: {
          '.read': AUTH,
          '.write': `${AUTH} && data.exists() && ${FRESH} && (data.child('hostId').val() === auth.uid || (${TAKEOVER}))`,
          '.validate': "newData.hasChildren(['hostId', 'mode', 'lives', 'tutorial', 'createdAt', 'state', 'seed', 'version'])",
          mode: { '.validate': "newData.val() === '1v1' || newData.val() === '2v2'" },
          lives: { '.validate': 'newData.isNumber() && newData.val() >= 1 && newData.val() <= 5' },
          tutorial: { '.validate': "newData.val() === 'normal' || newData.val() === 'kurz'" },
          state: { '.validate': "newData.val() === 'lobby' || newData.val() === 'playing' || newData.val() === 'finished'" },
          createdAt: { '.validate': `newData.isNumber() && newData.val() <= now + 60000 && (!data.exists() || newData.val() === data.val() || data.val() < now - ${TTL})` },
          hostId: { '.validate': 'newData.isString()' },
          seed: { '.validate': 'newData.isNumber()' },
          version: { '.validate': 'newData.isString()' },
          hostHeartbeat: { '.validate': 'newData.isNumber() && newData.val() <= now + 60000' },
          finishedAt: { '.validate': 'newData.isNumber() && newData.val() <= now + 60000' },
          rematch: { '.validate': `newData.isString() && newData.val().matches(/^[${LETTERS}]{${CONFIG.net.roomCodeLength}}$/)` },
          $other: { '.validate': false },
        },
        players: {
          '.read': OK,
          $uid: {
            '.write': `${AUTH} && $uid === auth.uid && ${R}.child('meta').exists() && ${FRESH} && (data.exists() || ${R}.child('meta/state').val() === 'lobby')`,
            '.validate': "newData.hasChildren(['name', 'connected', 'lastSeen'])",
            name: { '.validate': `newData.isString() && newData.val().length >= 1 && newData.val().length <= ${CONFIG.net.nameMax}` },
            side: { '.validate': 'newData.val() === 0 || newData.val() === 1' },
            slot: { '.validate': 'newData.val() === 0 || newData.val() === 1' },
            connected: { '.validate': 'newData.isBoolean()' },
            lastSeen: { '.validate': 'newData.isNumber()' },
            color: { '.validate': "newData.val() === 'blau' || newData.val() === 'rot'" },
            bot: { '.validate': 'newData.isBoolean()' }, // Fake-Spieler (?fake=N)
            $other: { '.validate': false },
          },
        },
        // voller Zustand inkl. Geheimem für einen neuen Host (Prompt 22): nur der Host
        hostState: {
          '.read': HOST_OK,
          '.write': HOST_OK,
        },
        // Match-Zustand: schreibt nur der Host
        match: {
          '.write': HOST_OK,
          public: { '.read': OK },
          sides: {
            // Dorf, Armee, Ressourcen: eigene Seite immer, die andere erst ab dem PvP
            $side: { '.read': `${OK} && (${HOST} || ${MY_SIDE} + '' === $side || ${IN(['pvp', 'result', 'finished'])})` },
          },
        },
        actions: {
          '.read': HOST_OK,
          $id: {
            '.write': `${OK} && !data.exists()`,
            '.validate': "newData.hasChildren(['uid', 'action', 'clientTs']) && newData.child('uid').val() === auth.uid"
              + " && newData.child('action').isString() && newData.child('action').val().length < 20000",
          },
        },
        actionsResult: {
          '.read': OK,
          '.write': HOST_OK,
        },
        ready: {
          $uid: {
            '.write': `${OK} && $uid === auth.uid`,
            '.validate': 'newData.isBoolean()',
          },
        },
        snapshots: {
          $ante: {
            $side: {
              '.write': HOST_OK,
              // ab der Sperre (dann wird angegriffen) oder aus früheren Antes
              '.read': `${OK} && (${HOST} || ${MY_SIDE} + '' === $side || ${IN(['lock', 'pvp', 'result', 'finished'])}`
                + ` || ${R}.child('match/public/ante').val() + '' !== $ante)`,
            },
          },
        },
        battles: {
          '.read': OK,
          $battleKey: {
            inputs: {
              // Befehle und Herzschläge (Lockstep) in derselben Liste
              $id: {
                '.write': `${OK} && !data.exists() && ${OWN_BATTLE}`,
                '.validate': "newData.hasChildren(['uid', 'kind', 'playerId', 'tick']) && newData.child('uid').val() === auth.uid"
                  + " && newData.child('tick').isNumber() && (newData.child('kind').val() === 'clock'"
                  + " || ((newData.child('kind').val() === 'deploy' || newData.child('kind').val() === 'surrender')"
                  + " && newData.child('seq').isNumber() && newData.child('execTick').isNumber()))",
              },
            },
            // Ergebnis pro Spieler (2vs2: beide Partner), nur einmal
            results: {
              $uid: {
                '.write': `${OK} && $uid === auth.uid && !data.exists() && ${OWN_BATTLE}`,
                '.validate': "newData.hasChildren(['stars', 'percent', 'ticks', 'checksum'])",
              },
            },
            // Lockstep: beim Partner zu spät angekommene Befehle
            late: {
              $id: {
                '.write': `${OK} && !data.exists() && ${OWN_BATTLE}`,
                '.validate': "newData.hasChildren(['uid', 'from', 'tick']) && newData.child('uid').val() === auth.uid",
              },
            },
            verdict: { '.write': HOST_OK },
            // Prompt 22: ab diesem Befehl (key) zählt der Getrennte nicht mehr –
            // setzt der Host, oder der Spieler selbst bei der Rückkehr; nur einmal
            dropped: {
              $uid: {
                '.write': `${OK} && !data.exists() && (${HOST} || ($uid === auth.uid && ${OWN_BATTLE}))`,
                '.validate': "newData.hasChildren(['key', 'tick']) && newData.child('key').isString() && newData.child('tick').isNumber()",
              },
            },
          },
        },
        // 2vs2: nur das eigene Team
        pings: {
          $battleKey: {
            '.read': `${OK} && ${OWN_BATTLE}`,
            $id: {
              '.write': `${OK} && !data.exists() && ${OWN_BATTLE}`,
              '.validate': "newData.hasChildren(['uid', 'cellX', 'cellY', 'kind', 'at']) && newData.child('uid').val() === auth.uid"
                + " && newData.child('kind').isNumber()",
            },
          },
        },
        locks: {
          $side: {
            '.read': `${OK} && ${SAME_SIDE}`,
            $id: {
              // frei, eigene oder abgelaufene Sperre
              '.write': `${OK} && ${SAME_SIDE} && (!data.exists() || data.child('uid').val() === auth.uid`
                + ` || data.child('at').val() < now - ${LOCK_MS})`,
              '.validate': "newData.hasChildren(['uid', 'at']) && newData.child('uid').val() === auth.uid"
                + " && newData.child('at').isNumber() && newData.child('at').val() < now + 60000",
            },
          },
        },
        cursors: {
          $side: {
            '.read': `${OK} && ${SAME_SIDE}`,
            $uid: {
              '.write': `${OK} && ${SAME_SIDE} && $uid === auth.uid`,
              '.validate': "newData.hasChildren(['x', 'y', 'at']) && newData.child('x').isNumber() && newData.child('y').isNumber()",
            },
          },
        },
        chat: {
          $side: {
            '.read': `${OK} && ${SAME_SIDE}`,
            $id: {
              '.write': `${OK} && ${SAME_SIDE} && !data.exists()`,
              '.validate': "newData.hasChildren(['uid', 'msg', 'at']) && newData.child('uid').val() === auth.uid"
                + ` && newData.child('msg').isNumber() && newData.child('msg').val() >= 0 && newData.child('msg').val() < ${CONFIG.net.quickChat.length}`,
            },
          },
        },
        $other: { '.validate': false },
      },
    },
  },
};

writeFileSync(new URL('../database.rules.json', import.meta.url), `${JSON.stringify(rules, null, 2)}\n`);
console.log('database.rules.json geschrieben.');
