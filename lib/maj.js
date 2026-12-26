// Vérification de 22 h 30 : les lignes publiées vers 18 h sont recalculées avec les absents annoncés depuis, pour information.
// La ligne de 18 h ne change pas et compte seule dans le bilan (table algo_picks) ; la nouvelle estimation est rangée à part (table algo_maj).
import { sql } from './jobs.js';
import { nbaLines } from './lignes.js';
import { instantParis } from './format.js';

export const algoMajTable = () => sql.query(`CREATE TABLE IF NOT EXISTS algo_maj (day date, pid int, p numeric, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (day, pid))`);

// picks : lignes publiées { pid, stat, line, side } ; board : tableau recalculé (nbaLines, board: true).
// p : nouvelle probabilité du côté publié, ou null si le joueur est maintenant absent ou incertain (il n'est plus dans le tableau)
export function recalcul(picks, board) {
  return picks.map(({ pid, stat, line, side }) => {
    const l = board.find((e) => e.player_id === pid)?.lines.find((x) => x.stat === stat && x.line === line);
    return { pid, p: l ? (l.side === side ? l.p : 1 - l.p) : null };
  });
}

// Une fois par soirée, au premier passage à partir de 22 h 25 ; seulement les matchs qui commencent dans plus de 20 minutes.
// absences : relève blessures et compositions. Si le relevé des blessures échoue, rien n'est enregistré : l'estimation serait celle de 18 h.
export async function majLignes(day, absences) {
  if (Date.now() < instantParis(day, 22) + 25 * 6e4) return 'prévu à 22 h 30';
  await algoMajTable();
  const [fait] = await sql.query(`SELECT 1 FROM algo_maj WHERE day = $1 LIMIT 1`, [day]);
  if (fait) return 'déjà fait';
  const picks = await sql.query(`SELECT a.pid, a.stat, a.thr::float8 AS line, a.side FROM algo_picks a JOIN games g ON g.id = a.gid
    WHERE a.day = $1 AND a.league = 'nba' AND a.side IS NOT NULL AND g.start_utc > now() + interval '20 minutes'`, [day]);
  if (!picks.length) return 'aucune ligne à vérifier';
  const releve = await absences();
  if (releve?.blessures?.error) return { error: 'blessures non relevées, lignes non vérifiées' };
  const rows = recalcul(picks, await nbaLines(day, { board: true, future: true }));
  await sql.query(`INSERT INTO algo_maj (day, pid, p) SELECT $1, x.pid, x.p FROM unnest($2::int[], $3::numeric[]) AS x(pid, p) ON CONFLICT DO NOTHING`, [day, rows.map((r) => r.pid), rows.map((r) => r.p)]);
  return rows;
}
