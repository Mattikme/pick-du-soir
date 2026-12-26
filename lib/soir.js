// Données d'une soirée : prochains matchs, lignes publiées (ou provisoires), 10 derniers matchs des joueurs, joueurs les plus réguliers.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS } from './trends.js';
import { nightBoard, chooseNight } from './lignes.js';
import { algoTables } from './algo.js';
import { algoMajTable } from './maj.js';
import { memo } from './memo.js';
import { scoresDuSoir } from './direct.js';
import { addDays, instantParis } from './format.js';

// Matchs d'une ligue entre deux dates (américaines) : { gid, d, home, away, start_utc, done, hs, vs }, et direct pour un match NBA qui vient de finir (lib/direct.js)
export async function matchList(lg, from, to) {
  return lg === 'nhl'
    ? sql.query(`SELECT id::text AS gid, game_date::text AS d, home, away, start_utc, state IN ('FINAL', 'OFF') AS done, home_score AS hs, away_score AS vs FROM nhl_games WHERE game_date BETWEEN $1 AND $2 AND game_type IN (2, 3) ORDER BY start_utc`, [from, to])
    : scoresDuSoir(await sql.query(`SELECT g.id::text AS gid, g.game_date::text AS d, h.tricode AS home, a.tricode AS away, g.start_utc, g.status = 3 AS done, g.home_score AS hs, g.away_score AS vs FROM games g JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id
                 WHERE g.game_date BETWEEN $1 AND $2 AND g.game_type IS DISTINCT FROM 'pre' ORDER BY g.start_utc, g.id`, [from, to]));
}

// Prochaine soirée de matchs : { day, today, ceSoir, ms }. day vaut null hors saison (rien dans les 12 jours).
export const soiree = memo(2, async (lg) => {
  const today = usDate(), ms = await matchList(lg, today, addDays(today, 12)), day = ms.find((m) => !m.done)?.d || null;
  return { today, day, ceSoir: day === today, ms: ms.filter((m) => m.d === day), suite: ms.filter((m) => day && m.d > day) };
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

const tables = memo(1440, () => Promise.all([algoTables(), algoMajTable()]));
// Lignes publiées vers 18 h pour une soirée NBA : les seules comptées dans le bilan
async function publiees(day) {
  await tables();
  return sql.query(`SELECT a.rank, a.pid AS player_id, a.gid AS game_id, a.name, a.stat, a.thr::float8 AS line, a.side, a.p::float8 AS p, pl.slug, t.tricode AS team, o.tricode AS opp, g.home_team_id = pl.team_id AS home, g.start_utc,
      (SELECT i.status FROM injuries i WHERE i.player_id = a.pid LIMIT 1) AS inj, m.p::float8 AS maj_p, m.at AS maj_at
    FROM algo_picks a LEFT JOIN algo_maj m ON m.day = a.day AND m.pid = a.pid JOIN players pl ON pl.id = a.pid JOIN games g ON g.id = a.gid JOIN teams t ON t.id = pl.team_id JOIN teams o ON o.id = CASE WHEN g.home_team_id = pl.team_id THEN g.away_team_id ELSE g.home_team_id END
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

// Joueurs les plus réguliers d'une soirée, absents exclus, pour chaque stat demandée : { player_id, name, slug, team, opp, home, start_utc, stat, threshold, vals, l10, n10 }
// NBA : le plus haut palier atteint dans au moins 8 de leurs 10 derniers matchs. NHL : le nombre de matchs avec au moins un but, une passe ou un point.
export const reguliers = memo(5, async (lg, day, stats, parStat = 6) => {
  if (!day) return [];
  const total = (v) => v.reduce((t, x) => t + x, 0), compte = (e, stat, vals, seuil) => ({ ...e, stat, threshold: seuil, vals, l10: vals.filter((v) => v >= seuil).length, n10: vals.length, total: total(vals) });
  if (lg === 'nba') {
    const board = await nightBoard('nba', day);
    return stats.flatMap((stat) => board.map(({ lines, best, ...e }) => [e, lines.find((l) => l.stat === stat)?.vals]).filter(([, v]) => v?.length === 10)
      .map(([e, v]) => compte(e, stat, v, [...v].sort((a, b) => b - a)[7])).sort((a, b) => b.threshold - a.threshold || b.l10 - a.l10 || b.total - a.total).slice(0, parStat));
  }
  const rows = await sql.query(`SELECT p.id AS player_id, p.name, p.slug, p.team, CASE WHEN g.home = p.team THEN g.away ELSE g.home END AS opp, g.home = p.team AS home, g.start_utc, x.g, x.a, x.p
    FROM nhl_games g JOIN nhl_players p ON p.team IN (g.home, g.away) AND p.on_roster AND p.position <> 'G'
    CROSS JOIN LATERAL (SELECT json_agg(goals ORDER BY rn DESC) AS g, json_agg(assists ORDER BY rn DESC) AS a, json_agg(points ORDER BY rn DESC) AS p FROM (
      SELECT goals, assists, points, row_number() OVER (ORDER BY game_date DESC, game_id DESC) AS rn FROM nhl_player_games WHERE player_id = p.id AND game_type IN (2, 3) AND toi > 0 AND game_date < $1 ORDER BY rn LIMIT 10) d) x
    WHERE g.game_date = $1 AND g.game_type IN (2, 3) AND NOT EXISTS (SELECT 1 FROM nhl_injuries i WHERE i.player_id = p.id)`, [day]);
  return stats.flatMap((stat) => rows.filter((r) => r[stat]?.length === 10).map(({ g, a, p, ...e }) => compte(e, stat, { g, a, p }[stat], 1)).sort((x, y) => y.l10 - x.l10 || y.total - x.total).slice(0, parStat));
});
