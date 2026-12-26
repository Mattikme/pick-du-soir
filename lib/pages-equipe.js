// Page d'une équipe, NBA (/equipe/celtics) et NHL (/nhl/equipe/kraken) : bilan, derniers résultats, prochains matchs et stats de l'effectif.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { page, filAriane } from './layout.js';
import { EQUIPES, ORIGIN, conference, couleur, dayFR, equipe, esc, fr1f, hourFR, leNom, maj, minSec, ordinal, parisYmd, phase, plur, rendezVous, scoreDe, slugEquipe, urlEquipe, urlJoueur, urlMatch } from './format.js';
import { absence, vide } from './ui.js';
import { blessures, equipes, moyennes, saison } from './saison.js';
import { scoresDuSoir } from './direct.js';
import { serie } from './pages-classements.js';
import { AD } from './ads.js';

// Matchs de l'équipe cette saison, du premier au dernier : { d, home, away, start_utc, done, hs, vs }. Avant la reprise, `cle` est encore la saison passée : les matchs à venir s'y ajoutent.
const matchsDe = (lg, t, cle, today) => sql.query(lg === 'nhl'
  ? `SELECT game_date::text AS d, home, away, start_utc, state IN ('FINAL', 'OFF') AS done, home_score AS hs, away_score AS vs FROM nhl_games WHERE (season = $2 OR game_date >= $3) AND game_type IN (2, 3) AND $1 IN (home, away) ORDER BY start_utc`
  : `SELECT g.id::text AS gid, g.game_date::text AS d, h.tricode AS home, a.tricode AS away, g.start_utc, g.status = 3 AS done, g.home_score AS hs, g.away_score AS vs FROM games g JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id
     WHERE (g.season = $2 OR g.game_date >= $3) AND g.game_type IS DISTINCT FROM 'pre' AND $1 IN (h.tricode, a.tricode) ORDER BY g.start_utc`, [t, cle, today]);

function rangee(lg, t, m) {
  const chez = m.home === t, adv = chez ? m.away : m.home, p = phase(m), s = scoreDe(m), fini = !!s, [nous, eux] = s ? (chez ? [s.hs, s.vs] : [s.vs, s.hs]) : [], gagne = nous > eux;
  const quoi = `<span><b>${chez ? 'Contre' : 'Chez'} ${esc(leNom(lg, adv))}</b><small>${maj(dayFR(fini ? m.d : parisYmd(m.start_utc)))}</small></span>`;
  const dedans = `<span class="vd${fini && gagne ? ' v' : ''}"${fini ? '' : ` title="${chez ? 'Domicile' : 'Extérieur'}"`}>${fini ? (gagne ? 'V' : 'D') : chez ? 'Dom' : 'Ext'}</span>${quoi}<span class="res${{ encours: ' mot', attente: ' mot' }[p] || ''}">${{ fini: `${nous}-${eux}`, avenir: hourFR(m.start_utc), encours: 'En cours', attente: 'Score à venir' }[p]}</span>`;
  return lg === 'nba' ? `<a class="rang-l" href="${urlMatch(m)}">${dedans}</a>` : `<div class="rang-l">${dedans}</div>`;
}

function effectif(lg, rows, bl) {
  const cols = lg === 'nhl'
    ? [['Matchs', (r) => r.mj, 'large'], ['Pts', (r) => `<b>${r.p}</b>`], ['Buts', (r) => r.g], ['Pas', (r) => r.a], ['Tirs / match', (r) => fr1f(r.sog), 'large'], ['Temps', (r) => minSec(r.toi), 'large']]
    : [['Matchs', (r) => r.mj, 'large'], ['Min', (r) => fr1f(r.min), 'large'], ['Pts', (r) => `<b>${fr1f(r.pts)}</b>`], ['Reb', (r) => fr1f(r.reb)], ['Pas', (r) => fr1f(r.ast)], ['3 pts', (r) => fr1f(r.tpm), 'large'], ['Int', (r) => fr1f(r.stl), 'large'], ['Ctr', (r) => fr1f(r.blk), 'large'], ['TTFL', (r) => fr1f(r.ttfl), 'large']];
  return `<table class="table"><thead><tr><th scope="col">Joueur</th>${cols.map(([c, , l]) => `<th scope="col" class="n${l ? ' ' + l : ''}">${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><th scope="row"><a href="${urlJoueur(lg, esc(r.slug))}">${esc(r.name)}</a> ${absence(bl.get(r.player_id)?.status)}<small class="court">${plur(r.mj, 'match', 'matchs')}</small></th>${cols.map(([, f, l]) => `<td class="n${l ? ' ' + l : ''}">${f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export async function equipePage(lg, slug) {
  const t = EQUIPES[lg]().find((x) => slugEquipe(lg, x) === slug);
  if (!t) return null;
  const nhl = lg === 'nhl', L = lg.toUpperCase(), { complet, nom } = equipe(lg, t), { cle, nom: annee } = await saison(lg), url = urlEquipe(lg, t), today = usDate();
  const [{ rows }, tous, bl, ms] = await Promise.all([equipes(lg), moyennes(lg), blessures(lg).catch(() => new Map()), matchsDe(lg, t, cle, today).then((r) => (nhl ? r : scoresDuSoir(r)))]);
  const e = rows.find((x) => x.t === t), suite = ms.filter((m) => !m.done && m.d >= today), aVenir = suite.filter((m) => phase(m) === 'avenir'), joues = [...ms.filter((m) => phase(m) === 'fini'), ...suite.filter((m) => !aVenir.includes(m) && phase(m) !== 'fini')], joueurs = tous.filter((r) => r.team === t).sort((a, b) => (nhl ? b.p - a.p || b.sog - a.sog : b.pts - a.pts));
  const n = e.v + e.d, rang = n ? `${ordinal(e.rang)} de la conférence ${conference(lg, t)}` : `Conférence ${conference(lg, t)}`, prochain = suite[0];
  const chiffres = n ? `<section class="bloc serre"><dl class="chiffres c6">${[['Victoires-défaites', `${e.v}-${e.d}`], ['Domicile', e.dom.join('-')], ['Extérieur', e.ext.join('-')], [nhl ? 'Buts marqués' : 'Points marqués', fr1f(e.pour), 'par match'], [nhl ? 'Buts encaissés' : 'Points encaissés', fr1f(e.contre), 'par match'], [`${e.dix.length} derniers`, `${e.dix.filter((x) => x === 'v').length}-${e.dix.filter((x) => x === 'd').length}`, serie(e.dix)]].map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? `<small${note.includes('<') ? ' class="sous"' : ''}>${note}</small>` : ''}</dd></div>`).join('')}</dl></section>` : '';
  return page({
    title: `${complet} : effectif, stats et matchs ${annee}`, canonical: url, nav: 'classement', ligue: lg,
    description: `${complet} : ${n ? `${plur(e.v, 'victoire')}, ${plur(e.d, 'défaite')} en ${annee}. ` : ''}Stats de chaque joueur, derniers résultats et prochains matchs en heure française.`,
    jsonLd: [filAriane([[`Classement ${L}`, nhl ? '/classement?l=nhl' : '/classement'], [complet, url]]), { '@context': 'https://schema.org', '@type': 'SportsTeam', name: complet, sport: nhl ? 'Hockey sur glace' : 'Basketball', url: ORIGIN + url, memberOf: { '@type': 'SportsOrganization', name: L } }],
    body: `<section class="bandeau equipe" data-sigle="${esc(t)}" style="--eq:${couleur(lg, t)}"><div class="nom"><p class="sur"><a href="${nhl ? '/classement?l=nhl' : '/classement'}">${rang}</a></p><h1 style="--l:${Math.max(...complet.split(' ').map((x) => x.length))}">${esc(complet)}<span>Effectif et stats ${annee}</span></h1>
<p class="suite">${prochain ? esc(rendezVous(lg, t, prochain, today)) : 'Pas de match programmé'}</p></div></section>
${chiffres}
<div class="bloc deux-col egal">${joues.length ? `<section class="bloc"><h2>Derniers résultats</h2><div>${joues.slice(-6).reverse().map((m) => rangee(lg, t, m)).join('')}</div></section>` : ''}
${aVenir.length ? `<section class="bloc"><h2>Prochains matchs</h2><div>${aVenir.slice(0, 6).map((m) => rangee(lg, t, m)).join('')}</div></section>` : ''}</div>
${AD('milieu')}
<section class="bloc"><h2>L'effectif</h2>${joueurs.length ? `<p class="note">${nhl ? 'Totaux de la saison régulière, gardiens non compris.' : 'Moyennes par match en saison régulière.'} Un joueur transféré garde ses chiffres de toute la saison.</p>${effectif(lg, joueurs, bl)}` : vide(`Pas encore de stats pour ${esc(leNom(lg, t))}`, 'Elles apparaissent dès les premiers matchs de la saison.')}</section>`,
  });
}
