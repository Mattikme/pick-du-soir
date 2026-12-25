// Recherche de joueur ou d'équipe (NBA et NHL), sans accents ni ponctuation : « deaaron », « jokic », « celtics ».
import { sql } from './jobs.js';
import { EQUIPES, equipe, urlEquipe, urlJoueur } from './format.js';

const simple = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export async function recherche(texte) {
  const q = simple(String(texte || '').slice(0, 40));
  if (q.length < 2) return [];
  const equipes = ['nba', 'nhl'].flatMap((lg) => EQUIPES[lg]().filter((t) => simple(equipe(lg, t).complet).includes(q) || t.toLowerCase() === q).map((t) => ({ name: equipe(lg, t).complet, team: 'Équipe', sport: lg, url: urlEquipe(lg, t) })));
  // Les joueurs qui marquent le plus ces deux derniers mois passent devant leurs homonymes
  const [nba, nhl] = await Promise.all([
    sql.query(`SELECT p.name, p.slug, t.tricode AS team, (SELECT sum(pg.pts) FROM player_games pg WHERE pg.player_id = p.id AND pg.game_date > current_date - 60) AS n
      FROM players p LEFT JOIN teams t ON t.id = p.team_id WHERE p.last_game_date >= current_date - 400 AND replace(p.slug, '-', '') LIKE $1 ORDER BY n DESC NULLS LAST, p.name LIMIT 6`, [`%${q}%`]),
    sql.query(`SELECT DISTINCT ON (slug) name, slug, team, (SELECT sum(pg.points) FROM nhl_player_games pg WHERE pg.player_id = p.id AND pg.game_date > current_date - 60) AS n
      FROM nhl_players p WHERE replace(slug, '-', '') LIKE $1 ORDER BY slug, on_roster DESC, last_game_date DESC NULLS LAST LIMIT 40`, [`%${q}%`]),
  ]);
  const joueurs = [...nba.map((r) => ['nba', r]), ...nhl.sort((a, b) => (b.n || 0) - (a.n || 0)).slice(0, 6).map((r) => ['nhl', r])].map(([lg, r]) => ({ name: r.name, team: r.team, sport: lg, url: urlJoueur(lg, r.slug) }));
  return [...equipes.slice(0, 3), ...joueurs].slice(0, 8);
}
