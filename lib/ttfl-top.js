// Classement TTFL du soir : moyenne TTFL des 10 derniers matchs joués. Un seul calcul pour le tweet (lib/xfans.js) et pour le site.
// TTFL : jeu gratuit de TrashTalk, un joueur par soir, pas deux fois en 30 jours. Score par match : fantasyScore() de lib/ttfl.js (colonne player_games.ttfl).
// Vérifié sur 55 soirs (27 oct. – 23 déc. 2026) : 10, 15 ou 20 matchs donnent le même résultat (le top 5 marque 42,4 en moyenne).

// day : jour US (AAAA-MM-JJ). after : date ISO, ignore les matchs commencés avant. limit : nombre de joueurs.
// Retour, du meilleur au moins bon : { pid, name, slug, team, opp, opp_team, home, start_utc, gid, doubt, avg, worst, best, vals }
//   opp = surnom (« Bucks »), opp_team = sigle (« MIL »), doubt = joueur incertain, vals = ses 10 derniers scores, du plus ancien au plus récent.
// Écartés : joueurs annoncés absents, et ceux qui ont joué moins de 3 des 5 derniers matchs de leur équipe.
export async function ttflTop(sql, day, { limit = 10, after = null } = {}) {
  return sql.query(
    `WITH pool AS (
       SELECT pl.id, pl.name, pl.slug, t.tricode AS team, o.name AS opp, o.tricode AS opp_team, (g.home_team_id = pl.team_id) AS home, g.id AS gid, g.start_utc,
              (i.player_id IS NOT NULL OR coalesce(l.pct, 100) <= 50) AS doubt
       FROM games g JOIN players pl ON pl.team_id IN (g.home_team_id, g.away_team_id)
       JOIN teams t ON t.id = pl.team_id JOIN teams o ON o.id = CASE WHEN g.home_team_id = pl.team_id THEN g.away_team_id ELSE g.home_team_id END
       LEFT JOIN LATERAL (SELECT player_id, bool_or(status = 'Out') AS out FROM injuries WHERE player_id = pl.id GROUP BY player_id) i ON true
       LEFT JOIN lineups l ON l.slug = pl.slug
       WHERE g.game_date = $1 AND g.game_type IS DISTINCT FROM 'pre' AND ($2::timestamptz IS NULL OR g.start_utc > $2::timestamptz)
         AND i.out IS NOT TRUE AND coalesce(l.pct, 100) > 25
         AND (SELECT count(*) FROM (SELECT g2.id FROM games g2 WHERE g2.status = 3 AND g2.game_date < $1 AND pl.team_id IN (g2.home_team_id, g2.away_team_id) ORDER BY g2.game_date DESC LIMIT 5) tg
              JOIN player_games px ON px.game_id = tg.id AND px.player_id = pl.id AND px.minutes > 0) >= 3),
     last10 AS (
       SELECT p.id, x.ttfl, x.rn FROM pool p JOIN LATERAL (
         SELECT pg.ttfl, row_number() OVER (ORDER BY g.game_date DESC, g.id DESC) AS rn FROM player_games pg JOIN games g ON g.id = pg.game_id
         WHERE pg.player_id = p.id AND pg.minutes > 0 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre' AND g.game_date < $1 ORDER BY g.game_date DESC, g.id DESC LIMIT 10) x ON true)
     SELECT p.id AS pid, p.name, p.slug, p.team, p.opp, p.opp_team, p.home, p.gid, p.start_utc, p.doubt, avg(h.ttfl)::float AS avg, min(h.ttfl) AS worst, max(h.ttfl) AS best, json_agg(h.ttfl ORDER BY h.rn DESC) AS vals
     FROM pool p JOIN last10 h ON h.id = p.id GROUP BY p.id, p.name, p.slug, p.team, p.opp, p.opp_team, p.home, p.gid, p.start_utc, p.doubt HAVING count(*) = 10 ORDER BY avg DESC, p.id LIMIT $3`, [day, after, limit]);
}
