// Plan du site pour les moteurs de recherche (/sitemap.xml) : pages fixes, joueurs de la saison, équipes et matchs.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { ORIGIN, EQUIPES, addDays, esc, urlEquipe, urlJoueur, urlMatch } from './format.js';
import { matchList } from './soir.js';
import { saison } from './saison.js';
import { memo } from './memo.js';

export const planDuSite = memo(30, async () => {
  const auj = usDate(), [nba, nhl] = await Promise.all([saison('nba'), saison('nhl')]);
  // lastmod : date du dernier match du joueur, pour que les moteurs relisent d'abord ce qui bouge
  const [j, h, ms] = await Promise.all([
    sql.query(`SELECT p.slug, max(g.game_date)::text AS d FROM players p JOIN player_games pg ON pg.player_id = p.id JOIN games g ON g.id = pg.game_id WHERE pg.minutes > 0 AND g.season = $1 AND g.game_type IN ('reg', 'cup', 'playin', 'po') GROUP BY p.slug ORDER BY p.slug`, [nba.cle]),
    sql.query(`SELECT p.slug, max(g.game_date)::text AS d FROM nhl_players p JOIN nhl_player_games pg ON pg.player_id = p.id JOIN nhl_games g ON g.id = pg.game_id WHERE p.on_roster AND p.position <> 'G' AND pg.toi > 0 AND g.season = $1 AND g.game_type IN (2, 3) GROUP BY p.slug ORDER BY p.slug`, [nhl.cle]).catch(() => []),
    matchList('nba', addDays(auj, -45), addDays(auj, 7)).catch(() => []),
  ]);
  const urls = [
    ...['/', '/algo', '/matchs-nba-ce-soir', '/francais-nba', '/ttfl-ce-soir', '/blesses-nba-ce-soir', '/nba-paris-manchester', '/fiabilite', '/joueurs', '/joueurs?stat=reb', '/joueurs?stat=ast', '/joueurs?stat=tpm', '/joueurs?stat=blk', '/joueurs?stat=stl', '/classement', '/nhl', '/joueurs?sport=nhl', '/classement?l=nhl'].map((u) => [u, auj]),
    ['/a-propos'], ['/roadmap'], ...EQUIPES.nba().map((t) => [urlEquipe('nba', t), auj]), ...EQUIPES.nhl().map((t) => [urlEquipe('nhl', t), auj]),
    ...ms.map((m) => [urlMatch(m), m.done ? addDays(m.d, 1) : null]), ...j.map((r) => [urlJoueur('nba', r.slug), r.d]), ...h.map((r) => [urlJoueur('nhl', r.slug), r.d]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(([u, d]) => `<url><loc>${esc(ORIGIN + u)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('')}</urlset>`;
});
