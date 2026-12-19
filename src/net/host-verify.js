/**
 * Nachrechnen der Kämpfe durch den Host (Prompt 20–22): Eingaben lesen
 * (ohne zu späte, ohne Befehle Getrennter nach ihrem Trenn-Schlüssel, ohne
 * fremde Spieler-IDs, nur gültige – validate.js), Kampf in Stücken
 * rechnen, Prüfsummen vergleichen, Urteil schreiben, Ergebnis übernehmen.
 * Es gilt immer das Host-Ergebnis; Abweichungen landen im Desync-Bericht.
 */
import { createBattle, loadInputs } from '../core/battle.js';
import { PATHS } from './db.js';
import { battleKey, battleKind, decodeHashes, decodeInputs, firstDesync, pvpParams, raidParams } from './match-sync.js';
import { recordHash } from './lockstep.js';

/**
 * Prompt 22: Sind alle Spieler einer Seite im Kampf getrennt, meldet
 * niemand mehr ein Ergebnis – der Host rechnet den Kampf mit den bis
 * dahin abgesetzten Truppen selbst zu Ende.
 * @param {import('./net-match.js').NetMatchHost} host
 */
export function checkAllDropped(host) {
  if (host.stopped) return; // abgesetzt: rechnet nicht mehr
  const m = host.match;
  const kind = battleKind(m?.phase ?? '');
  if (!kind) return;
  for (const side of m.sides) {
    const key = battleKey(m.ante, kind, side.sideId);
    if (m.pendingResults[String(side.sideId)] || host.checked.has(key) || host.collecting.has(key) || !host.drops[key]) continue;
    if (host.expectedUids(side.sideId, key).length > 0) continue;
    host.checked.add(key);
    host.log(`${key}: alle getrennt – Host rechnet mit den abgesetzten Truppen`, 'verbindung');
    verifyBattle(host, key, side.sideId, kind, {});
  }
}

/**
 * Gemeldete Ergebnisse nachrechnen und ins Match übernehmen. Es gilt immer
 * das Host-Ergebnis; Abweichungen landen im Desync-Bericht.
 * @param {string} key @param {number} sideId @param {'lager' | 'festung' | 'pvp'} kind
 * @param {Record<string, any>} reports uid → gemeldetes Ergebnis
 */
export async function verifyBattle(host, key, sideId, kind, reports) {
  if (host.stopped) return;
  const m = host.match;
  const [raw, late] = await Promise.all([
    host.db.get(PATHS.inputs(host.code, key)).catch(() => null), host.db.get(PATHS.late(host.code, key)).catch(() => null),
  ]);
  /** @type {Record<string, number>} */
  const playerOf = {};
  for (const [uid, seat] of Object.entries(host.seats)) if (seat.side === sideId) playerOf[uid] = seat.playerId;
  const inputs = decodeInputs(raw, late, { dropped: host.drops[key] ?? null, playerOf });
  // Meldungen von Getrennten zählen nicht (sie haben nur zugeschaut)
  reports = Object.fromEntries(Object.entries(reports).filter(([uid]) => !host.drops[key]?.[uid]));
  if (late) host.log(`${key}: ${Object.keys(late).length} Befehl(e) kamen beim Partner zu spät und zählen nicht`);
  for (const [uid, rep] of Object.entries(reports)) {
    const pid = host.seats[uid]?.playerId;
    const n = inputs.filter((i) => i.playerId === pid).length;
    if (Number.isInteger(rep.inputCount) && n !== rep.inputCount) host.log(`${key}: von Spieler ${pid} ${n} statt ${rep.inputCount} Eingaben angekommen`);
  }
  const snaps = m.snapshots;
  const params = kind === 'pvp'
    ? pvpParams(m, snaps[String(sideId)], snaps[String(1 - sideId)], sideId)
    : raidParams(m, m.sides[sideId], sideId, kind);
  const battle = createBattle(params);
  loadInputs(battle, inputs);
  /** @type {number[]} */
  const hashes = [];
  host.jobs.add({
    id: key, battle,
    onStep: (b) => recordHash(b, hashes),
    onDone: (b) => {
      const desync = desyncReport(host, key, reports, b.result.checksum, hashes);
      host.db.set(PATHS.verdict(host.code, key), {
        ok: Object.keys(desync).length === 0, stars: b.result.stars, percent: b.result.percent, ticks: b.result.ticksUsed,
        checksum: b.result.checksum, desync,
      }).catch(() => {});
      host.submit(sideId, kind, b.result);
    },
  });
}

/**
 * Prüfsummen vergleichen und Abweichungen festhalten.
 * @param {import('./net-match.js').NetMatchHost} host
 * @param {string} key @param {Record<string, any>} reports @param {number} checksum Host
 * @param {number[]} hashes Host
 * @returns {Record<string, number>} uid → Tick, ab dem abgewichen (-1 = unbekannt)
 */
export function desyncReport(host, key, reports, checksum, hashes) {
  /** @type {Record<string, number>} */
  const out = {};
  const sums = Object.values(reports).map((r) => r.checksum);
  if (sums.length > 1 && sums.some((x) => x !== sums[0])) host.log(`${key}: Partner melden verschiedene Prüfsummen (${sums.join(' / ')})`);
  for (const [uid, rep] of Object.entries(reports)) {
    if (rep.checksum === checksum) continue;
    const d = firstDesync(decodeHashes(rep), hashes);
    out[uid] = d ? d.from : -1;
    host.log(`Desync ${key}: Spieler ${host.seats[uid]?.playerId ?? uid} Prüfsumme ${rep.checksum} ≠ Host ${checksum}`
      + (d ? `, auseinander zwischen Tick ${d.from} und ${d.to}` : ', Tick nicht ermittelbar') + ' – es gilt das Host-Ergebnis');
  }
  return out;
}
