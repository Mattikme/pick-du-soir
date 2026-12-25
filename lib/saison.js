// Chiffres de la saison en cours, gardés en mémoire : saison, moyennes de tous les joueurs, bilan de toutes les équipes.
// Une seule lecture de la base sert aux fiches, aux effectifs et aux classements.
import { sql } from './jobs.js';
import { memo } from './memo.js';
import { EQUIPES } from './format.js';

// Saison régulière en cours : { cle (valeur en base), nom (« 2026-27 ») }
export const saison = memo(60, async (lg) => {
  const [r] = await sql.query(lg === 'nhl' ? `SELECT max(season) AS s FROM nhl_games WHERE game_type = 2 AND state IN ('FINAL', 'OFF')` : `SELECT max(season) AS s FROM games WHERE game_type = 'reg' AND status = 3`);
  const s = r?.s == null ? null : String(r.s);
  return { cle: r?.s ?? null, nom: !s ? '' : lg === 'nhl' ? `${s.slice(0, 4)}-${s.slice(6)}` : s };
});

// Tous les joueurs qui ont joué cette saison. NBA : moyennes par match ; NHL : totaux (g, a, p), tirs et temps de jeu (secondes) par match
export const moyennes = memo(10, async (lg) => {
  const { cle } = await saison(lg);
  if (!cle) return [];
  return lg === 'nhl'
    ? sql.query(`SELECT p.id AS player_id, p.name, p.slug, p.team, p.position, count(*)::int AS mj, sum(pg.goals)::int AS g, sum(pg.assists)::int AS a, sum(pg.points)::int AS p, avg(pg.sog)::float8 AS sog, avg(pg.toi)::float8 AS toi, max(pg.game_date)::text AS dernier
        FROM nhl_player_games pg JOIN nhl_games g ON g.id = pg.game_id JOIN nhl_players p ON p.id = pg.player_id WHERE g.season = $1 AND pg.game_type = 2 AND pg.toi > 0 AND p.position <> 'G' GROUP BY p.id`, [cle])
    : sql.query(`SELECT p.id AS player_id, p.name, p.slug, t.tricode AS team, p.position, count(*)::int AS mj, avg(pg.minutes)::float8 AS min, avg(pg.pts)::float8 AS pts, avg(pg.reb)::float8 AS reb, avg(pg.ast)::float8 AS ast, avg(pg.stl)::float8 AS stl, avg(pg.blk)::float8 AS blk,
          avg(pg.tpm)::float8 AS tpm, avg(pg.ttfl)::float8 AS ttfl, sum(pg.fgm)::float8 / nullif(sum(pg.fga), 0) AS tirs, sum(pg.tpm)::float8 / nullif(sum(pg.tpa), 0) AS trois, sum(pg.ftm)::float8 / nullif(sum(pg.fta), 0) AS lf, max(pg.game_date)::text AS dernier
        FROM player_games pg JOIN games g ON g.id = pg.game_id JOIN players p ON p.id = pg.player_id LEFT JOIN teams t ON t.id = p.team_id WHERE g.season = $1 AND pg.game_type = 'reg' AND pg.minutes > 0 GROUP BY p.id, t.tricode`, [cle]);
});
// Joueurs classés pour une stat : 5 matchs au moins en NBA
export const classesPar = async (lg, stat) => (await moyennes(lg)).filter((r) => lg === 'nhl' || r.mj >= 5).sort((a, b) => b[stat] - a[stat] || (lg === 'nhl' ? b.p - a.p || a.mj - b.mj : b.pts - a.pts));
export const rangDe = async (lg, stat, pid) => { const k = (await classesPar(lg, stat)).findIndex((r) => r.player_id === pid); return k < 0 ? null : k + 1; };

// Toutes les équipes : { t, v, d, taux, dom: [v, d], ext: [v, d], diff (écart moyen), dix: ['v', 'd', …] du plus ancien au plus récent }, de la meilleure à la moins bonne
export const equipes = memo(10, async (lg) => {
  const { cle, nom } = await saison(lg), eq = new Map(EQUIPES[lg]().map((t) => [t, { t, v: 0, d: 0, dom: [0, 0], ext: [0, 0], ecart: 0, suite: [] }]));
  const ms = !cle ? [] : await sql.query(lg === 'nhl'
    ? `SELECT home, away, home_score AS hs, away_score AS vs FROM nhl_games WHERE season = $1 AND game_type = 2 AND state IN ('FINAL', 'OFF') AND home_score IS NOT NULL ORDER BY start_utc`
    : `SELECT h.tricode AS home, a.tricode AS away, g.home_score AS hs, g.away_score AS vs FROM games g JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id WHERE g.season = $1 AND g.game_type = 'reg' AND g.status = 3 AND g.home_score IS NOT NULL ORDER BY g.start_utc`, [cle]);
  for (const m of ms) for (const [t, pour, contre, lieu] of [[m.home, m.hs, m.vs, 'dom'], [m.away, m.vs, m.hs, 'ext']]) {
    const e = eq.get(t); if (!e) continue;
    const gagne = pour > contre;
    e[gagne ? 'v' : 'd']++; e[lieu][gagne ? 0 : 1]++; e.ecart += pour - contre; e.suite.push(gagne ? 'v' : 'd');
  }
  const rows = [...eq.values()].map((e) => { const n = e.v + e.d; return { ...e, taux: n ? e.v / n : 0, diff: n ? e.ecart / n : 0, dix: e.suite.slice(-10) }; }).sort((a, b) => b.taux - a.taux || b.v - a.v || b.diff - a.diff);
  return { nom, rows, joue: ms.length > 0 };
});
// Map « BOS » → « 22-8 »
export const bilans = async (lg) => new Map((await equipes(lg)).rows.map((e) => [e.t, `${e.v}-${e.d}`]));
