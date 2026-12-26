// Pages « Joueurs » (stats de la saison, NBA et NHL) et « Classement » (victoires, défaites et forme de chaque équipe).
import { page, filAriane, champRecherche } from './layout.js';
import { EQUIPES, conference, equipe, esc, fr1f, plur, urlEquipe, urlJoueur } from './format.js';
import { etiquette, onglets, photo, vide } from './ui.js';
import { saison, classesPar, equipes as tableauEquipes } from './saison.js';

// ---------- joueurs ----------
// clé : [nom de colonne, titre au milieu d'une phrase, titre de page]
const NBA = { pts: ['Pts', 'points', 'marqueurs'], reb: ['Reb', 'rebonds', 'rebondeurs'], ast: ['Pas', 'passes', 'passeurs'], tpm: ['3 pts', 'paniers à 3 points', 'tireurs à 3 points'], blk: ['Ctr', 'contres', 'contreurs'], stl: ['Int', 'interceptions', 'intercepteurs'] };
const NHL = { p: ['Pts', 'points', 'pointeurs'], g: ['Buts', 'buts', 'buteurs'], a: ['Pas', 'passes', 'passeurs'] };
const TITRES = { pts: 'Points', reb: 'Rebonds', ast: 'Passes', tpm: '3 points', blk: 'Contres', stl: 'Interceptions', p: 'Points', g: 'Buts', a: 'Passes' };

const adresse = (lg, stat) => { const defaut = stat === (lg === 'nhl' ? 'p' : 'pts'); return lg === 'nhl' ? `/joueurs?sport=nhl${defaut ? '' : `&stat=${stat}`}` : `/joueurs${defaut ? '' : `?stat=${stat}`}`; };

export async function joueurs(lg, demande) {
  const nhl = lg === 'nhl', S = nhl ? NHL : NBA, stat = Object.hasOwn(S, demande || '') ? demande : nhl ? 'p' : 'pts', L = lg.toUpperCase();
  const { nom } = await saison(lg), rows = (await classesPar(lg, stat)).slice(0, 100);
  const [, mot, meilleurs] = S[stat], v = (r, k) => (nhl ? r[k] : fr1f(r[k])), defaut = stat === (nhl ? 'p' : 'pts');
  // Sur téléphone : la stat du classement et deux autres ; le tableau complet à partir de 720 px
  const visibles = new Set([stat, ...(nhl ? ['g', 'a', 'p'] : ['pts', 'reb', 'ast']).filter((k) => k !== stat).slice(0, 2)]);
  const cols = Object.entries(S), cl = (k) => `n${visibles.has(k) ? '' : ' large'}`;
  const table = `<table class="table"><thead><tr><th scope="col">Joueur</th><th scope="col" class="n large">Matchs</th>${nhl ? '' : '<th scope="col" class="n large">Min</th>'}${cols.map(([k, [t, long]]) => `<th scope="col" class="${cl(k)}"${k === stat ? ' aria-sort="descending"' : ''}>${k === stat ? `<span title="${long}">${t}</span>` : `<a href="${esc(adresse(lg, k))}" title="Classer par ${long}">${t}</a>`}</th>`).join('')}${nhl ? '<th scope="col" class="n large">Tirs / match</th>' : ''}</tr></thead>
<tbody>${rows.map((r) => `<tr><th scope="row"><a class="lien-ligne" href="${urlJoueur(lg, esc(r.slug))}"><span class="rang-n">${r.rang}</span>${photo(lg, r, 'p40')}<span><b>${esc(r.name)}</b><small>${esc(r.team || 'Sans équipe')}<span class="court"> · ${r.mj} matchs</span></small></span></a></th><td class="n large">${r.mj}</td>${nhl ? '' : `<td class="n large">${fr1f(r.min)}</td>`}${cols.map(([k]) => `<td class="${cl(k)}">${k === stat ? `<span class="fort">${v(r, k)}</span>` : v(r, k)}</td>`).join('')}${nhl ? `<td class="n large">${fr1f(r.sog)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  const equipes = ['Est', 'Ouest'].map((c) => `<div><h3>${c}</h3><ul class="liens">${EQUIPES[lg]().filter((t) => conference(lg, t) === c).sort((a, b) => equipe(lg, a).complet.localeCompare(equipe(lg, b).complet)).map((t) => `<li><a href="${urlEquipe(lg, t)}">${esc(equipe(lg, t).complet)}</a></li>`).join('')}</ul></div>`).join('');
  const titre = defaut ? (nhl ? `Stats NHL ${nom} : les meilleurs pointeurs` : `Meilleurs marqueurs NBA ${nom} et stats des joueurs`) : `Meilleurs ${meilleurs} ${L} ${nom}`;
  return page({
    title: titre, canonical: adresse(lg, stat), nav: 'joueurs', ligue: lg,
    description: nhl ? (defaut ? `Classement des joueurs NHL ${nom} : buts, passes et points, total de la saison régulière. Mis à jour chaque matin.` : `Les 100 meilleurs ${meilleurs} NHL de la saison ${nom} : total de ${mot} en saison régulière, avec les autres stats de chaque joueur. Mis à jour chaque matin.`) : defaut ? `Classement des joueurs NBA ${nom} : points, rebonds, passes, contres, interceptions et 3 points par match. Mis à jour chaque matin.` : `Les 100 meilleurs ${meilleurs} NBA de la saison ${nom} : ${mot} par match, avec les autres stats de chaque joueur. Mis à jour chaque matin.`,
    jsonLd: filAriane([[`Joueurs ${L}`, adresse(lg, nhl ? 'p' : 'pts')], ...(defaut ? [] : [[`Meilleurs ${meilleurs}`, adresse(lg, stat)]])]),
    body: `<section class="haut"><h1>${defaut ? `Stats des joueurs ${L} ${nom}` : `Meilleurs ${meilleurs} ${L} ${nom}`}</h1><p class="chapeau">${nhl ? `Les 100 premiers en ${mot}, total de la saison régulière.` : `Les 100 premiers en ${mot} par match, en saison régulière, à partir de 5 matchs joués.`}</p></section>
<section class="bloc serre">${champRecherche('q-joueurs')}</section>
<section class="bloc serre">${onglets('Classer par', cols.map(([k]) => [adresse(lg, k), TITRES[k], k === stat]))}${rows.length ? table : vide('Pas encore de stats', 'Le classement apparaît après les premiers matchs de la saison.')}</section>
<section class="bloc"><h2>Tous les effectifs</h2><div class="deux-col egal effectifs">${equipes}</div></section>`,
  });
}

// ---------- classement ----------
export const serie = (dix) => `<span class="serie-m" role="img" aria-label="${plur(dix.filter((x) => x === 'v').length, 'victoire')} sur les ${dix.length} derniers matchs">${dix.map((x) => `<i${x === 'd' ? ' class="d"' : ''}></i>`).join('')}</span>`;
const signe = (x) => `${x > 0.04 ? '+' : x < -0.04 ? '−' : ''}${fr1f(Math.abs(x))}`;

export async function classement(lg) {
  const L = lg.toUpperCase(), { nom, rows, joue } = await tableauEquipes(lg), nhl = lg === 'nhl';
  // NBA : les 6 premiers vont en playoffs, puis viennent le play-in et les équipes hors course
  const paliers = nhl ? [[0, 16, '']] : [[0, 6, ''], [6, 10, 'Play-in : places 7 à 10'], [10, 15, 'Hors playoffs : places 11 à 15']];
  const conf = (c) => { const r = rows.filter((x) => conference(lg, x.t) === c), tete = r[0];
    const rang = (e) => `<tr><th scope="row"><a class="lien-ligne" href="${urlEquipe(lg, e.t)}"><span class="rang-n">${e.rang}</span>${etiquette(lg, e.t)}<b><span class="large">${esc(equipe(lg, e.t).complet)}</span><span class="court">${esc(equipe(lg, e.t).nom)}</span></b></a></th><td class="n fort-t">${e.v}</td><td class="n fort-t">${e.d}</td><td class="n large">${fr1f(e.taux * 100)} %</td>${nhl ? '' : `<td class="n">${e !== tete ? fr1f((tete.v - e.v + e.d - tete.d) / 2).replace(',0', '') : '–'}</td>`}<td class="n large">${e.dom.join('-')}</td><td class="n large">${e.ext.join('-')}</td><td class="n large">${signe(e.diff)}</td><td class="n">${serie(e.dix)}</td></tr>`;
    return `<section class="bloc"><h2>Conférence ${c}</h2><table class="table classement"><thead><tr><th scope="col">Équipe</th><th scope="col" class="n">V</th><th scope="col" class="n">D</th><th scope="col" class="n large">% de victoires</th>${nhl ? '' : '<th scope="col" class="n">Écart</th>'}<th scope="col" class="n large">Domicile</th><th scope="col" class="n large">Extérieur</th><th scope="col" class="n large">${nhl ? 'Buts' : 'Points'} +/−</th><th scope="col" class="n">Forme</th></tr></thead>
${paliers.map(([de, fin, titre]) => `<tbody>${titre ? `<tr class="palier"><th scope="rowgroup" colspan="9">${titre}</th></tr>` : ''}${r.slice(de, fin).map(rang).join('')}</tbody>`).join('')}</table></section>`; };
  return page({
    title: nhl ? `Classement NHL ${nom} : victoires, défaites et forme` : `Classement NBA ${nom} : conférences Est et Ouest`, canonical: nhl ? '/classement?l=nhl' : '/classement', nav: 'classement', ligue: lg,
    description: `Classement ${L} ${nom} par conférence : victoires, défaites, domicile, extérieur et forme sur les 10 derniers matchs. Mis à jour chaque matin.`, jsonLd: filAriane([[`Classement ${L}`, nhl ? '/classement?l=nhl' : '/classement']]),
    body: `<section class="haut"><h1>Classement ${L} ${nom}</h1><p class="chapeau">${nhl ? 'Trié par pourcentage de victoires. Le classement officiel de la NHL compte en plus un point par défaite en prolongation.' : 'Saison régulière. Écart : nombre de victoires de retard sur le premier. En cas d\'égalité, l\'ordre officiel peut différer.'}</p></section>
${joue ? conf('Est') + conf('Ouest') + `<p class="note suite">Forme : les derniers matchs, du plus ancien au plus récent, victoires en plein.${nhl ? '' : ' Les 6 premiers de chaque conférence vont directement en playoffs ; le play-in donne les 2 dernières places.'}</p>` : vide('Pas encore de classement', 'Il apparaît après les premiers matchs de la saison.')}`,
  });
}
