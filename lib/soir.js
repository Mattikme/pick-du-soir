// Données d'une soirée : prochains matchs, lignes publiées (ou provisoires), 10 derniers matchs des joueurs, bilan des équipes, joueurs en forme.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS } from './trends.js';
import { nightBoard, chooseNight } from './lignes.js';
import { algoTables } from './algo.js';
import { memo } from './memo.js';
import { addDays, instantParis } from './format.js';

// Matchs d'une ligue entre deux dates (américaines) : { gid, d, home, away, start_utc, done, hs, vs }
export async function matchList(lg, from, to) {
  return lg === 'nhl'
    ? sql.query(`SELECT id::text AS gid, game_date::text AS d, home, away, start_utc, state IN ('FINAL', 'OFF') AS done, home_score AS hs, away_score AS vs FROM nhl_games WHERE game_date BETWEEN $1 AND $2 AND game_type IN (2, 3) ORDER BY start_utc`, [from, to])
    : sql.query(`SELECT g.id::text AS gid, g.game_date::text AS d, h.tricode AS home, a.tricode AS away, g.start_utc, g.status = 3 AS done, g.home_score AS hs, g.away_score AS vs FROM games g JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id
                 WHERE g.game_date BETWEEN $1 AND $2 AND g.game_type IS DISTINCT FROM 'pre' ORDER BY g.start_utc, g.id`, [from, to]);
}

// Prochaine soirée de matchs : { day, today, ceSoir, ms }. day vaut null hors saison (rien dans les 12 jours).
export const soiree = memo(2, async (lg) => {
  const today = usDate(), ms = await matchList(lg, today, addDays(today, 12)), day = ms.find((m) => !m.done)?.d || null;
  return { today, day, ceSoir: day === today, ms: ms.filter((m) => m.d === day), suite: ms.filter((m) => day && m.d > day) };
});

// Bilan de chaque équipe cette saison : Map « BOS » → « 22-8 »
export const bilans = memo(10, async (lg) => {
  const rows = await sql.query(lg === 'nhl'
    ? `SELECT t, count(*) FILTER (WHERE v)::int AS w, count(*) FILTER (WHERE NOT v)::int AS l FROM (SELECT season, home AS t, home_score > away_score AS v FROM nhl_games WHERE game_type = 2 AND state IN ('FINAL', 'OFF') UNION ALL SELECT season, away, away_score > home_score FROM nhl_games WHERE game_type = 2 AND state IN ('FINAL', 'OFF')) x
       WHERE season = (SELECT max(season) FROM nhl_games WHERE game_type = 2 AND state IN ('FINAL', 'OFF')) GROUP BY t`
    : `SELECT tm.tricode AS t, count(*) FILTER (WHERE v)::int AS w, count(*) FILTER (WHERE NOT v)::int AS l FROM (SELECT season, home_team_id AS id, home_score > away_score AS v FROM games WHERE game_type = 'reg' AND status = 3 UNION ALL SELECT season, away_team_id, away_score > home_score FROM games WHERE game_type = 'reg' AND status = 3) x
       JOIN teams tm ON tm.id = x.id WHERE x.season = (SELECT max(season) FROM games WHERE game_type = 'reg' AND status = 3) GROUP BY tm.tricode`);
  return new Map(rows.map((r) => [r.t, `${r.w}-${r.l}`]));
});

// 10 derniers matchs avant `day` pour chaque ligne (joueur + stat), du plus ancien au plus récent. Complète r.vals, r.adv, r.l10 et r.n10.
const COL_NHL = { g: 'goals', a: 'assists', p: 'points', sog: 'sog' };
export async function dixDerniers(lg, rows, day) {
  const ids = [...new Set(rows.map((r) => r.player_id))];
  if (!ids.length) return rows;
  const games = await sql.query(lg === 'nhl'
    ? `SELECT * FROM (SELECT player_id, opp, goals, assists, points, sog, row_number() OVER (PARTITION BY player_id ORDER BY game_date DESC, game_id DESC) AS rn FROM nhl_player_games WHERE player_id = ANY($1) AND game_type IN (2, 3) AND toi > 0 AND game_date < $2) x WHERE rn <= 10 ORDER BY player_id, rn DESC`
    : `SELECT x.*, o.tricode AS opp FROM (SELECT pg.player_id, pg.opp_team_id, pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk, row_number() OVER (PARTITION BY pg.player_id ORDER BY g.game_date DESC, g.id DESC) AS rn FROM player_games pg JOIN games g ON g.id = pg.game_id
       WHERE pg.player_id = ANY($1) AND pg.minutes > 0 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre' AND g.game_date < $2) x LEFT JOIN teams o ON o.id = x.opp_team_id WHERE x.rn <= 10 ORDER BY x.player_id, x.rn DESC`, [ids, day]);
  const par = Map.groupBy(games, (g) => g.player_id);
  for (const r of rows) {
    const gs = par.get(r.player_id) || [], val = lg === 'nhl' ? (g) => +g[COL_NHL[r.stat]] || 0 : STATS[r.stat].val;
    r.vals = gs.map(val); r.adv = gs.map((g) => g.opp);
    if (r.side) { r.n10 = r.vals.length; r.l10 = r.vals.filter((v) => (r.side === 'moins' ? v < r.line : v > r.line)).length; }
  }
  return rows;
}

const tables = memo(1440, algoTables);
// Lignes publiées vers 18 h pour une soirée NBA : les seules comptées dans le bilan
async function publiees(day) {
  await tables();
  return sql.query(`SELECT a.rank, a.pid AS player_id, a.gid AS game_id, a.name, a.stat, a.thr::float8 AS line, a.side, a.p::float8 AS p, pl.slug, t.tricode AS team, o.tricode AS opp, g.home_team_id = pl.team_id AS home, g.start_utc,
      (SELECT i.status FROM injuries i WHERE i.player_id = a.pid LIMIT 1) AS inj
    FROM algo_picks a JOIN players pl ON pl.id = a.pid JOIN games g ON g.id = a.gid JOIN teams t ON t.id = pl.team_id JOIN teams o ON o.id = CASE WHEN g.home_team_id = pl.team_id THEN g.away_team_id ELSE g.home_team_id END
    WHERE a.day = $1 AND a.league = 'nba' AND a.side IS NOT NULL ORDER BY a.rank`, [day]);
}

// Lignes d'une soirée NBA : { statut, une (4 au plus, en cartes), autres (12 au plus, hors bilan) }
// statut : 'publiees' (enregistrées, comptées), 'provisoires' (avant 18 h 30), 'aucune' (soirée sans publication)
export const lignesSoir = memo(2, async (day) => {
  if (!day) return { statut: 'aucune', une: [], autres: [] };
  const [pub, board] = await Promise.all([publiees(day), nightBoard('nba', day)]);
  const plat = board.map(({ lines, best, ...e }) => ({ e, lines, best })), cands = plat.filter((x) => x.best).map((x) => ({ ...x.e, ...x.best }));
  const h18 = instantParis(day, 18), now = Date.now();
  let statut = 'publiees', une;
  if (pub.length) {
    une = pub.map((r) => { const l = plat.find((x) => x.e.player_id === r.player_id)?.lines.find((x) => x.stat === r.stat && x.line === r.line); return { ...l, ...r }; });
  } else { // même choix que la publication : 4 lignes au plus, une par stat, matchs qui commencent après 18 h 20, et rien à moins de 3
    statut = now < h18 + 30 * 6e4 ? 'provisoires' : 'aucune';
    une = chooseNight(cands.filter((r) => r.start_utc && new Date(r.start_utc).getTime() > Math.max(now, h18) + 20 * 6e4), 4, 1);
    if (une.length < 3 || statut === 'aucune') une = [];
  }
  une = await dixDerniers('nba', une, day);
  const pris = new Set(une.map((r) => r.player_id));
  return { statut, une, autres: chooseNight(cands.filter((r) => !pris.has(r.player_id)), 12, 4) };
});

// Joueurs en forme : ceux qui tiennent un palier depuis 10 matchs, pour les stats demandées. { player_id, name, slug, team, opp, home, start_utc, stat, threshold, l10, n10, streak, inj }
export const enForme = memo(5, async (lg, day, stats, parStat = 6) => {
  if (!day) return [];
  const rows = await sql.query(lg === 'nhl'
    ? `SELECT tr.*, pl.name, pl.slug, pl.team, CASE WHEN g.home = pl.team THEN g.away ELSE g.home END AS opp, g.home = pl.team AS home, g.start_utc, (SELECT i.status FROM nhl_injuries i WHERE i.player_id = tr.player_id LIMIT 1) AS inj
       FROM nhl_trends tr JOIN nhl_players pl ON pl.id = tr.player_id JOIN nhl_games g ON g.id = tr.game_id WHERE tr.day = $1 AND tr.stat = ANY($2) AND tr.n10 >= 10 AND tr.l10 >= 7`
    : `SELECT tr.*, pl.name, pl.slug, t.tricode AS team, o.tricode AS opp, g.home_team_id = pl.team_id AS home, g.start_utc, (SELECT i.status FROM injuries i WHERE i.player_id = tr.player_id LIMIT 1) AS inj
       FROM trends tr JOIN players pl ON pl.id = tr.player_id JOIN games g ON g.id = tr.game_id JOIN teams t ON t.id = pl.team_id JOIN teams o ON o.id = tr.opp_team_id WHERE tr.day = $1 AND tr.stat = ANY($2) AND tr.n10 >= 10 AND tr.l10 >= 7`, [day, stats]);
  const out = stats.flatMap((s) => rows.filter((r) => r.stat === s && !/Out|Reserve|IR/.test(r.inj || '')).sort((a, b) => b.l10 - a.l10 || b.streak - a.streak || b.score - a.score || b.threshold - a.threshold).slice(0, parStat));
  await dixDerniers(lg, out, day);
  return out;
});
