// Visuel « 5 séries du soir » NHL, pour les réseaux sociaux (même rendu que la NBA, voir lib/site.js). Les pages NHL du site sont dans lib/pages-nhl.js.
import { sql } from './jobs.js';
import { hourFR } from './format.js';
import { visualPage, pickCategories, serieLine } from './site.js';
import { NHL_TEAMS, nhlLine } from './nhl.js';

const ntc = (t) => (NHL_TEAMS[t] ? [NHL_TEAMS[t][2], NHL_TEAMS[t][3]] : ['#3A4170', '#8B93B5']);

async function nextDay() {
  const [d] = await sql.query(`SELECT (SELECT max(day) FROM nhl_trends)::text AS day`);
  return d?.day;
}
async function trendRows(day, stat, limit) {
  return sql.query(
    `SELECT tr.*, pl.name, pl.slug, pl.position, pl.number, pl.team, (g.home = pl.team) AS home, g.start_utc, g.game_type, i.status AS inj
     FROM nhl_trends tr JOIN nhl_players pl ON pl.id = tr.player_id JOIN nhl_games g ON g.id = tr.game_id
     LEFT JOIN nhl_injuries i ON i.player_id = tr.player_id
     WHERE tr.day = $1 AND ($2 = 'all' OR ($2 = 'streak' AND tr.streak >= 3) OR tr.stat = $2)
     ORDER BY ${stat === 'streak' ? 'tr.streak DESC, ' : ''}(tr.l10::float / NULLIF(tr.n10, 0)) DESC NULLS LAST, tr.score DESC, tr.threshold DESC LIMIT ${stat === 'streak' ? 300 : limit}`, [day, stat]).then((rows) => {
      if (stat !== 'streak') return rows;
      const seen = new Set(); const out = rows.filter((r) => !seen.has(r.player_id) && seen.add(r.player_id)).slice(0, limit);
      out.forEach((r, i) => { r.rank = i + 1; }); return out;
    });
}

// Visuel « 5 séries du soir » NHL : même rendu que la NBA, numéro de maillot à la place de la silhouette
export async function nhlVisualSource() {
  const day = await nextDay();
  let rows = day ? (await trendRows(day, 'all', 80)).filter((r) => !r.inj) : [];
  // Filtre « joue vraiment » : 12 min de temps de glace en moyenne et 4 matchs joués sur les 5 derniers
  if (rows.length) {
    const ok = await sql.query(`SELECT pid FROM (SELECT pg.player_id AS pid, pg.toi AS sec,
      row_number() OVER (PARTITION BY pg.player_id ORDER BY gg.start_utc DESC) AS rn FROM nhl_player_games pg JOIN nhl_games gg ON gg.id = pg.game_id
      WHERE pg.player_id = ANY($1) AND gg.start_utc < now() AND pg.toi IS NOT NULL) x WHERE rn <= 5 GROUP BY pid HAVING count(*) FILTER (WHERE sec > 0) >= 4 AND avg(sec) >= 720`, [[...new Set(rows.map((r) => r.player_id))]]);
    const set = new Set(ok.map((r) => r.pid));
    rows = rows.filter((r) => set.has(r.player_id));
  }
  const cats = [
    { label: 'BUTS', test: (r) => r.stat === 'g' },
    { label: 'PASSES', test: (r) => r.stat === 'a' },
    { label: 'POINTS', test: (r) => r.stat === 'p' },
    { label: 'SÉRIE', prio: 4, test: () => true, sort: (a, b) => (b.streak || 0) - (a.streak || 0) },
    { label: 'SPÉCIAL', prio: 3, test: (r) => r.threshold >= 2, sort: (a, b) => b.threshold - a.threshold },
  ];
  const top = pickCategories(rows, cats).map((r) => {
    const [c1, c2] = ntc(r.team);
    const ph1 = `https://assets.nhle.com/mugs/nhl/latest/${r.player_id}.png`, art = `<img class="vart" style="opacity:1;height:112%;bottom:0" alt="" src="${ph1}">`;
    return { name: r.name, cat: r.cat, c1, c2, art, league: 'nhl', photo: ph1, photo2: `https://assets.nhle.com/mugs/nhl/20252026/${r.team}/${r.player_id}.png`, line: serieLine(r, nhlLine(r.stat, r.threshold)), meta: `${r.team} ${r.home ? 'vs' : '@'} ${r.opp} · ${hourFR(r.start_utc)}`, l10: r.l10, n10: r.n10, start: r.start_utc, pid: r.player_id, stat: r.stat, thr: r.threshold, gid: r.game_id };
  });
  const cards = rows.map((r) => { const [c1, c2] = ntc(r.team); return { name: r.name, slug: r.slug, c1, c2, league: 'nhl', photo: `https://assets.nhle.com/mugs/nhl/latest/${r.player_id}.png`, photo2: `https://assets.nhle.com/mugs/nhl/20252026/${r.team}/${r.player_id}.png`, team: r.team, opp: r.opp, home: r.home, hour: hourFR(r.start_utc), start: r.start_utc, stat: r.stat, thr: r.threshold, line: nhlLine(r.stat, r.threshold), l10: r.l10, n10: r.n10, l5: r.l5, n5: r.n5, l20: r.l20, n20: r.n20, streak: r.streak || 0, avg: r.avg10 != null ? +r.avg10 : null, score: r.score, pid: r.player_id, gid: r.game_id }; });
  return { day, top, cards, kicker: 'NHL · Ce soir', league: 'NHL', emoji: '🏒', tags: '#NHL #NHLPicks #TeamParieur', base: '/nhl/visuel', file: 'nhl' };
}
export const nhlVisual = (origin, q) => visualPage(origin, q, nhlVisualSource);