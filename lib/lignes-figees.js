// Lignes figées avant le match : chaque passage des tâches planifiées (matin, soir) enregistre la ligne mise en avant de chaque joueur
// des matchs pas encore commencés. Une fois le match terminé, sa page compare ces lignes-là au résultat, jamais un recalcul.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { nightBoard, headLine } from './lignes.js';

const TABLE = `CREATE TABLE IF NOT EXISTS match_lines (league text NOT NULL, game_id text NOT NULL, player_id text NOT NULL, data jsonb NOT NULL, saved_at timestamptz DEFAULT now(), PRIMARY KEY (league, game_id, player_id))`;
export async function saveLines(lg, day = usDate()) {
  await sql.query(TABLE);
  const now = Date.now(), all = await nightBoard(lg, day);
  const rows = all.filter((r) => r.start_utc && new Date(r.start_utc).getTime() > now).map((r) => ({ r, l: headLine(r) })).filter((x) => x.l)
    .map(({ r, l }) => [String(r.game_id), String(r.player_id), JSON.stringify({ name: r.name, slug: r.slug, team: r.team, opp: r.opp, home: r.home, start_utc: r.start_utc, player_id: r.player_id, game_id: r.game_id, l })]);
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    await sql.query(`INSERT INTO match_lines (league, game_id, player_id, data) SELECT $1, x.g, x.p, x.d::jsonb FROM unnest($2::text[], $3::text[], $4::text[]) AS x(g, p, d)
      ON CONFLICT (league, game_id, player_id) DO UPDATE SET data = EXCLUDED.data, saved_at = now()`, [lg, part.map((x) => x[0]), part.map((x) => x[1]), part.map((x) => x[2])]);
  }
  // un joueur retiré depuis (blessure annoncée) : sa ligne figée disparaît, tant que le match n'a pas commencé
  const games = [...new Set(all.filter((r) => r.start_utc && new Date(r.start_utc).getTime() > now).map((r) => String(r.game_id)))];
  if (games.length) await sql.query(`DELETE FROM match_lines WHERE league = $1 AND game_id = ANY($2) AND NOT (player_id = ANY($3))`, [lg, games, rows.map((x) => x[1])]);
  return { day, saved: rows.length };
}
// Lignes figées d'un match : { name, slug, team, opp, home, start_utc, player_id, game_id, …ligne }
export async function lignesFigees(lg, gid) {
  try { return (await sql.query(`SELECT data FROM match_lines WHERE league = $1 AND game_id = $2`, [lg, gid])).map(({ data: { l, ...r } }) => ({ ...r, ...l })); } catch { return []; }
}
