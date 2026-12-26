// Page d'un match NBA (/match/AAAA-MM-JJ/ext-dom) et programme des soirées (/matchs-nba-ce-soir).
// Avant le match : lignes des joueurs, absents et comparaison des équipes. Après : feuille de match, puis chaque ligne face au résultat.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS } from './trends.js';
import { nightBoard, headLine, won, MODELS } from './lignes.js';
import { lignesFigees } from './lignes-figees.js';
import { absentsDe } from './injury-fr.js';
import { pourquoi } from './pourquoi.js';
import { page, filAriane } from './layout.js';
import { addDays, conference, dateValide, dayFR, equipe, esc, fr1f, hourFR, maj, parisYmd, plur, quand, scoreDe, soirFR, urlEquipe, urlJoueur, urlMatch } from './format.js';
import { carteLigne, etat, etiquette, ligneMatch, motEtat, sens, statut, vide } from './ui.js';
import { dixDerniers, lignesSoir, matchList, soiree } from './soir.js';
import { bilans, blessures, equipes } from './saison.js';
import { LIEUX, lieuDe } from './lieux.js';
import { serie } from './pages-classements.js';
import { AD } from './ads.js';

const nomDe = (t) => equipe('nba', t).nom;
const titreEquipe = (t) => `<h3 class="nom-eq">${etiquette('nba', t)}<a href="${urlEquipe('nba', t)}">${esc(equipe('nba', t).complet)}</a></h3>`;
const nomJoueur = (r) => `<a href="${urlJoueur('nba', esc(r.slug))}">${esc(r.name)}</a>`;

// ---------- en-tête ----------
function affiche(m, eq, h1) {
  const score = scoreDe(m), depuis = Date.now() - new Date(m.start_utc);
  const cote = (t) => { const e = eq.get(t); return `<a href="${urlEquipe('nba', t)}">${etiquette('nba', t)}<b>${esc(nomDe(t))}</b>${e ? `<small>${e.v}-${e.d}<br>${e.rang}${e.rang === 1 ? 'er' : 'e'} à l'${conference('nba', t)}</small>` : ''}</a>`; };
  const pts = (a, b) => `<span${a < b ? ' class="perd"' : ''}>${a}</span>`;
  const centre = score ? `${pts(score.vs, score.hs)} – ${pts(score.hs, score.vs)}<small>Terminé</small>` : `${hourFR(m.start_utc)}<small>${depuis > 3 * 36e5 ? 'Score à venir' : depuis > 0 ? 'En cours' : `à ${esc(lieuDe(m))}`}</small>`;
  return `<section class="haut"><h1 class="sur">${h1}</h1><div class="affiche">${cote(m.away)}<p class="centre">${centre}</p>${cote(m.home)}</div></section>`;
}

// ---------- avant le match ----------
// Une ligne par joueur : la ligne publiée s'il y en a une, sinon la plus nette (ou celle des points)
async function lignesDuMatch(m, today) {
  if (m.d > addDays(today, 1)) return null;
  const [board, soir] = await Promise.all([nightBoard('nba', m.d).catch(() => []), lignesSoir(m.d).catch(() => null)]);
  const pub = new Map((soir?.statut === 'publiees' ? soir.une : []).filter((r) => String(r.game_id) === m.gid).map((r) => [r.player_id, { ...r, publiee: true, forte: true }]));
  const autres = board.filter((e) => String(e.game_id) === m.gid && !pub.has(e.player_id)).map(({ lines, best, ...e }) => ({ ...e, ...headLine({ lines, best }), forte: !!best }));
  const rows = [...pub.values(), ...autres].sort((a, b) => !!b.publiee - !!a.publiee || b.forte - a.forte || b.p - a.p);
  await dixDerniers('nba', [m.away, m.home].map((t) => rows.find((r) => r.team === t)).filter((r) => r?.forte && !r.adv), m.d);
  return rows;
}
function colonneLignes(t, lignes) {
  const rows = lignes.filter((r) => r.team === t), une = rows[0]?.forte ? rows[0] : null, suite = une ? rows.slice(1) : rows;
  if (!rows.length) return `<div>${titreEquipe(t)}<p class="note">Aucune ligne pour cette équipe : pas assez de matchs récents, ou joueurs incertains.</p></div>`;
  const pub = (r) => (r.publiee ? ' <span class="etiq">Publiée</span>' : '');
  return `<div>${titreEquipe(t)}${une ? carteLigne(une, { titre: 'h4', meta: une.publiee ? '<span class="etiq">Ligne publiée</span>' : 'Ligne la plus nette de l\'équipe', pourquoi: pourquoi(une, MODELS.nba) }) : ''}
${suite.length ? `<table class="table"><thead><tr><th scope="col">Joueur</th><th scope="col" class="large">Ligne</th><th scope="col" class="n">Forme</th><th scope="col" class="n">Estimé</th></tr></thead><tbody>${suite.map((r) => `<tr><th scope="row">${nomJoueur(r)}${pub(r)}<span class="court">${sens(r, 'span')}</span></th><td class="large">${sens(r, 'span')}</td><td class="n">${r.l10}/${r.n10}</td><td class="n">${Math.round(r.p * 100)} %</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
}
function absents(m, bl) {
  const liste = (t) => { const r = absentsDe(bl, t, m.d);
    return `${titreEquipe(t)}${r.length ? `<ul class="absents">${r.map((x) => `<li>${nomJoueur(x)} ${statut(x.statut)}${x.raison ? `<small>${esc(x.raison)}</small>` : ''}</li>`).join('')}</ul>` : '<p class="note">Personne n\'est annoncé absent.</p>'}`; };
  return `<section class="bloc"><h2>Absents et incertains</h2>${liste(m.away)}${liste(m.home)}</section>`;
}
function comparaison(m, eq) {
  const a = eq.get(m.away), h = eq.get(m.home);
  if (!a?.dix.length || !h?.dix.length) return '';
  const rang = (titre, f) => `<tr><th scope="row">${titre}</th><td class="n">${f(a, 1)}</td><td class="n">${f(h, 0)}</td></tr>`;
  return `<section class="bloc"><h2>Les équipes en chiffres</h2><table class="table"><thead><tr><th scope="col">Saison</th><th scope="col" class="n">${esc(nomDe(m.away))}</th><th scope="col" class="n">${esc(nomDe(m.home))}</th></tr></thead><tbody>
${rang('Victoires-défaites', (e) => `${e.v}-${e.d}`)}${LIEUX[m.gid] ? '' : rang('À l\'extérieur / à domicile', (e, ext) => (ext ? e.ext : e.dom).join('-'))}${rang('Points marqués', (e) => fr1f(e.pour))}${rang('Points encaissés', (e) => fr1f(e.contre))}${rang('10 derniers matchs', (e) => serie(e.dix))}</tbody></table></section>`;
}

// ---------- après le match ----------
// Colonnes : [titre, valeur d'un joueur, faut-il un total ?]. La ligne « Total » additionne les mêmes valeurs pour toute l'équipe.
const COLS = [['Min', (g) => Math.round(g.minutes)], ['Pts', (g) => `<b>${g.pts}</b>`, 1], ['Reb', (g) => g.reb, 1], ['Pas', (g) => g.ast, 1], ['3 pts', (g) => `${g.tpm}/${g.tpa}`, 1], ['Int', (g) => g.stl, 1], ['Ctr', (g) => g.blk, 1], ['Tirs', (g) => `${g.fgm}/${g.fga}`, 1], ['LF', (g) => `${g.ftm}/${g.fta}`, 1], ['Bp', (g) => g.tov, 1], ['TTFL', (g) => g.ttfl ?? '–']];
function feuille(t, rows) {
  const total = Object.fromEntries(['pts', 'reb', 'ast', 'tpm', 'tpa', 'stl', 'blk', 'fgm', 'fga', 'ftm', 'fta', 'tov'].map((k) => [k, rows.reduce((s, g) => s + Number(g[k] || 0), 0)]));
  return `<div class="feuille">${titreEquipe(t)}<div class="glisse" tabindex="0" role="region" aria-label="Stats des joueurs : ${esc(nomDe(t))}"><table class="table"><thead><tr><th scope="col">Joueur</th>${COLS.map(([c]) => `<th scope="col" class="n">${c}</th>`).join('')}</tr></thead>
<tbody>${rows.map((g) => `<tr><th scope="row">${nomJoueur(g)}</th>${COLS.map(([, f]) => `<td class="n">${f(g)}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">Total</th>${COLS.map(([, f, somme]) => `<td class="n">${somme ? f(total) : ''}</td>`).join('')}</tr></tfoot></table></div></div>`;
}
function lignesJouees(m, figees, stats) {
  const par = new Map(stats.map((g) => [String(g.player_id), g]));
  const rows = figees.map((r) => { const g = par.get(String(r.player_id)); if (!g || !(+g.minutes > 0)) return { ...r, etat: 'na', val: null }; const val = STATS[r.stat].val(g); return { ...r, val, etat: won(r.side, val, r.line) ? 'ok' : 'ko' }; });
  const jouees = rows.filter((r) => r.etat !== 'na'), ok = jouees.filter((r) => r.etat === 'ok').length;
  if (!jouees.length) return '';
  const liste = (t) => `<div>${titreEquipe(t)}<ul class="soiree liste">${rows.filter((r) => r.team === t).sort((a, b) => (a.etat === 'na') - (b.etat === 'na') || b.p - a.p).map((r) => `<li>${etat(r.etat)}<b>${nomJoueur(r)}</b>${sens(r, 'span')}<span class="val${r.val == null ? ' mot' : ''}">${r.val ?? motEtat(r.etat)}</span></li>`).join('')}</ul></div>`;
  return `<section class="bloc"><div class="titre"><h2>Les lignes face au résultat</h2></div><p class="note">Une ligne par joueur, calculée avant le match : ${plur(ok, 'réussie')} sur ${jouees.length}. Seules les lignes publiées le soir comptent dans le <a href="/fiabilite">bilan</a>.</p><div class="deux-col egal">${liste(m.away)}${liste(m.home)}</div></section>`;
}

// ---------- page d'un match ----------
export async function matchPage(jour, ext, dom) {
  if (!dateValide(jour)) return null;
  const today = usDate(), soir = await matchList('nba', jour, jour), m = soir.find((x) => x.away.toLowerCase() === ext && x.home.toLowerCase() === dom);
  if (!m) return null;
  const { rows, nom: annee } = await equipes('nba'), eq = new Map(rows.map((e) => [e.t, e])), bil = await bilans('nba');
  const [A, H] = [nomDe(m.away), nomDe(m.home)], url = urlMatch(m), date = dayFR(m.d).split(' ').slice(1).join(' ') + (m.d < `${annee.slice(0, 4)}-09` ? ` ${m.d.slice(0, 4)}` : ''); // l'année, pour un match d'une saison passée
  const fini = m.done && m.hs != null, stats = fini ? await sql.query(`SELECT pg.player_id, p.name, p.slug, t.tricode AS team, pg.minutes, pg.pts, pg.reb, pg.ast, pg.stl, pg.blk, pg.tov, pg.fgm, pg.fga, pg.tpm, pg.tpa, pg.ftm, pg.fta, pg.ttfl
    FROM player_games pg JOIN players p ON p.id = pg.player_id JOIN teams t ON t.id = pg.team_id WHERE pg.game_id::text = $1 AND pg.minutes > 0 ORDER BY pg.minutes DESC`, [m.gid]) : [];
  const autres = soir.filter((x) => x !== m), blocAutres = autres.length ? `<section class="bloc"><div class="titre"><h2>Les autres matchs de la soirée</h2><a class="lien" href="/matchs-nba-ce-soir">Programme</a></div><div class="matchs">${autres.map((x) => ligneMatch('nba', x, { bilans: bil })).join('')}</div></section>` : '';
  const ici = LIEUX[m.gid] ? ` à ${LIEUX[m.gid].ville}` : '', commun = { canonical: url, nav: 'matchs', jsonLd: filAriane([['Matchs NBA', '/matchs-nba-ce-soir'], [`${A} – ${H}`, url]]) };

  if (fini) {
    const figees = stats.length ? await lignesFigees('nba', m.gid) : [], par = (t) => stats.filter((g) => g.team === t);
    return page({
      ...commun, title: `${A} – ${H}${ici}, ${date} : score et stats`, noindex: !stats.length,
      description: `${A} ${m.vs}, ${H} ${m.hs}${ici} : la feuille de match du ${date}, avec points, rebonds, passes et tirs de chaque joueur.`,
      body: `${affiche(m, eq, `${esc(A)} – ${esc(H)}, ${dayFR(m.d)} ${m.d.slice(0, 4)} : ${m.vs}-${m.hs} et stats`)}
${stats.length ? `<section class="bloc"><h2>La feuille de match</h2><p class="note court">Faites glisser chaque tableau pour voir toutes les colonnes.</p>${feuille(m.away, par(m.away))}${feuille(m.home, par(m.home))}</section>` : `<div class="bloc">${vide('Feuille de match en attente', 'Les stats des joueurs arrivent le lendemain matin du match.')}</div>`}
${AD('milieu')}
${figees.length ? lignesJouees(m, figees, stats) : ''}
${blocAutres}`,
    });
  }
  const [lignes, bl, duels] = await Promise.all([
    lignesDuMatch(m, today), blessures('nba').catch(() => new Map()),
    sql.query(`SELECT g.game_date::text AS d, h.tricode AS home, a.tricode AS away, g.start_utc, true AS done, g.home_score AS hs, g.away_score AS vs FROM games g JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id
      WHERE g.season = $1 AND g.game_type = 'reg' AND g.status = 3 AND g.home_score IS NOT NULL AND g.game_date < $2 AND h.tricode = ANY($3) AND a.tricode = ANY($3) ORDER BY g.start_utc DESC`, [annee, m.d, [m.away, m.home]]).catch(() => []),
  ]);
  // Match qui vient de finir : le score est connu (m.direct), la feuille de match arrive le lendemain
  const s = scoreDe(m), passe = m.start_utc && new Date(m.start_utc) < Date.now(), titreLignes = passe ? 'Les lignes des joueurs' : 'Les lignes de ce match';
  const attente = passe ? `<p class="note suite milieu">${s ? 'Les stats des joueurs' : 'Le score et la feuille de match'} arrivent le matin qui suit la rencontre.</p>` : '';
  const blocLignes = attente + (lignes?.length ? `<section class="bloc"><div class="titre"><h2>${titreLignes}</h2><a class="lien" href="/algo">Toutes les lignes</a></div>
<p class="note">Une ligne par joueur. Forme : ses 10 derniers matchs du côté annoncé. Estimé : la probabilité calculée par <a href="/algo#modele">le modèle</a>, 50 % voulant dire qu'il ne penche pas.</p><div class="deux-col egal">${colonneLignes(m.away, lignes)}${colonneLignes(m.home, lignes)}</div></section>`
    : passe ? '' : `<div class="bloc">${vide('Les lignes arrivent la veille', 'Elles sont calculées à partir des derniers matchs de chaque joueur, puis mises à jour quand les absences sont connues.', '<a class="btn" href="/algo">Voir les lignes du soir</a>')}</div>`);
  return page({
    ...commun, title: `${A} – ${H}${ici}, ${date} : ${s ? 'score' : 'heure'} et stats`,
    description: s ? `${A} ${s.vs}, ${H} ${s.hs}${ici} : le score final, les lignes des joueurs et les deux équipes en chiffres.` : `${A} – ${H} se joue${ici} ${quand(m.d, m.start_utc, null)}, heure française. Lignes des joueurs, absents, et les deux équipes en chiffres.`,
    body: `${affiche(m, eq, `${esc(A)} – ${esc(H)}${ici}, ${soirFR(m.d, m.start_utc)} : ${s ? `${s.vs}-${s.hs}` : 'heure'} et stats`)}
${LIEUX[m.gid]?.pays !== 'US' && ici ? '<p class="note suite">Chaîne, horaires et stats des deux équipes : <a href="/nba-paris-manchester">les matchs de Paris et de Manchester</a>.</p>' : ''}
${blocLignes}
${AD('milieu')}
<div class="bloc deux-col egal">${comparaison(m, eq)}${absents(m, bl)}</div>
${duels.length ? `<section class="bloc"><h2>Déjà joués cette saison</h2><div class="matchs">${duels.map((x) => ligneMatch('nba', x, { fin: maj(dayFR(x.d)).split(' ').slice(1).join(' ') })).join('')}</div></section>` : ''}
${blocAutres}`,
  });
}

// ---------- programme ----------
export async function programme() {
  const { today, day, ceSoir, ms, suite } = await soiree('nba'), bil = await bilans('nba').catch(() => null);
  const passes = await matchList('nba', addDays(today, -4), addDays(day || today, -1)), hier = passes.at(-1)?.d, joues = passes.filter((m) => m.d === hier);
  const board = day && day <= addDays(today, 1) ? await nightBoard('nba', day).catch(() => []) : [], n = (gid) => board.filter((r) => String(r.game_id) === gid).length;
  const suivants = [...new Set(suite.map((m) => m.d))].slice(0, 4), bloc = (titre, liste, fin) => `<section class="bloc"><h2>${titre}</h2><div class="matchs">${liste.map((m) => ligneMatch('nba', m, { bilans: bil, fin: fin?.(m) || '' })).join('')}</div></section>`;
  let phrase = 'Pas de match NBA dans les jours qui viennent.', desc = 'Le programme des matchs NBA en heure française, avec les stats des joueurs de chaque match.';
  if (ms.length) {
    const [a, b] = [ms[0].start_utc, ms.at(-1).start_utc], nuit = parisYmd(b) !== day, h = ms.length === 1 || hourFR(a) === hourFR(b) ? `à ${hourFR(a)}` : `de ${hourFR(a)} à ${hourFR(b)}`;
    const texte = `${plur(ms.length, 'match')} NBA ${nuit ? `dans la ${soirFR(day, b)}` : `le ${dayFR(day)}`}, ${h}, heure française.`;
    phrase = texte; desc = `${texte} Programme et stats des joueurs.`;
  }
  return page({
    title: 'Matchs NBA ce soir : programme et heure française', description: desc, canonical: '/matchs-nba-ce-soir', nav: 'matchs', jsonLd: filAriane([['Matchs NBA ce soir', '/matchs-nba-ce-soir']]),
    body: `<section class="haut"><h1>Matchs NBA ce soir : programme en heure française</h1><p class="chapeau">${phrase} Voir aussi <a href="/blesses-nba-ce-soir">les blessés du soir</a> et <a href="/classement">le classement</a>.</p></section>
${ms.length ? bloc(ceSoir ? 'Ce soir' : maj(dayFR(day)), ms, (m) => (n(m.gid) ? plur(n(m.gid), 'joueur') : '')) : `<div class="bloc">${vide('Rien au programme', 'Le programme réapparaît dès que le calendrier propose des matchs.')}</div>`}
${AD('milieu')}
${suivants.map((d) => bloc(maj(dayFR(d)), suite.filter((m) => m.d === d))).join('')}
${joues.length ? bloc(`Résultats du ${dayFR(hier)}`, joues) : ''}
<p class="note suite">Une soirée porte la date américaine : un match à 1h00 le samedi en France fait partie de la soirée du vendredi. Les horaires peuvent changer.</p>`,
  });
}
