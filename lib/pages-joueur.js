// Fiche joueur, NBA (/joueur/nom) et NHL (/nhl/joueur/nom) : ligne du soir, moyennes de la saison, 10 derniers matchs par statistique, paliers et feuille match par match.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS, ladder } from './trends.js';
import { NHL_STATS, nhlLadder } from './nhl.js';
import { injuryFR } from './injury-fr.js';
import { MODELS, headLine, nightBoard, refLine } from './lignes.js';
import { pourquoi } from './pourquoi.js';
import { bilan } from './bilan.js';
import { icone, page, filAriane } from './layout.js';
import { ORIGIN, addDays, couleur, dayFR, equipe, esc, fr1, fr1f, initiales, leNom, maj, nomStat, quand, shortDay, splitName, TITRE_STAT, urlEquipe, urlJoueur, urlMatch } from './format.js';
import { absence, barres, etat, forme, motEtat, plur, portrait, raisons, sens, taux } from './ui.js';
import { dixDerniers, lignesSoir, matchList } from './soir.js';
import { moyennes, rangDe, saison } from './saison.js';
import { aUneCarte } from './cartes.js';
import { AD } from './ads.js';

const POSTE = { PG: 'Meneur', SG: 'Arrière', SF: 'Ailier', PF: 'Ailier fort', C: 'Pivot', G: 'Arrière', F: 'Ailier', 'G-F': 'Arrière-ailier', 'F-G': 'Ailier-arrière', 'F-C': 'Intérieur', 'C-F': 'Intérieur' };
const POSTE_NHL = { C: 'Centre', L: 'Ailier gauche', R: 'Ailier droit', D: 'Défenseur', G: 'Gardien' };
const NHL_VAL = { g: (x) => x.goals, a: (x) => x.assists, p: (x) => x.points, sog: (x) => x.sog };
const ONGLETS = { nba: ['pts', 'reb', 'ast', 'tpm', 'pra', 'pr', 'pa', 'ra', 'stl', 'blk'], nhl: ['p', 'g', 'a', 'sog'] };
const mn = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pc = (x) => (x == null ? '–' : `${Math.round(x * 100)}<i> %</i>`);
const moyenne = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : 0);

// ---------- données ----------
async function charge(lg, slug) {
  const nhl = lg === 'nhl', today = usDate();
  const [p] = await sql.query(nhl
    ? `SELECT id AS player_id, name, slug, team, position FROM nhl_players WHERE slug = $1 ORDER BY on_roster DESC, last_game_date DESC NULLS LAST LIMIT 1`
    : `SELECT p.id AS player_id, p.name, p.slug, p.position, p.team_id, t.tricode AS team FROM players p LEFT JOIN teams t ON t.id = p.team_id WHERE p.slug = $1 ORDER BY p.last_game_date DESC NULLS LAST LIMIT 1`, [slug]);
  if (!p) return null;
  const suite = p.team ? (await matchList(lg, today, addDays(today, 21))).filter((m) => !m.done && [m.home, m.away].includes(p.team)) : [], prochain = suite[0] || null;
  const opp = prochain ? (prochain.home === p.team ? prochain.away : prochain.home) : null;
  const [matchs, [blessure], tous] = await Promise.all([
    // 20 derniers matchs, plus les précédents contre le prochain adversaire ; rn = 1 pour le plus récent
    sql.query(nhl
      ? `SELECT * FROM (SELECT pg.game_date::text AS d, pg.opp, pg.home, pg.toi, pg.goals, pg.assists, pg.points, pg.sog, g.home_score AS hs, g.away_score AS vs, row_number() OVER (ORDER BY pg.game_date DESC, pg.game_id DESC) AS rn
          FROM nhl_player_games pg JOIN nhl_games g ON g.id = pg.game_id WHERE pg.player_id = $1 AND pg.game_type IN (2, 3) AND pg.toi > 0) x WHERE rn <= 20 OR opp = $2 ORDER BY rn`
      : `SELECT * FROM (SELECT pg.game_date::text AS d, o.tricode AS opp, h.tricode AS dom, a.tricode AS ext, (g.home_team_id = pg.team_id) AS home, pg.minutes, pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk, pg.fgm, pg.fga, pg.ttfl, g.home_score AS hs, g.away_score AS vs, row_number() OVER (ORDER BY pg.game_date DESC, pg.game_id DESC) AS rn
          FROM player_games pg JOIN games g ON g.id = pg.game_id JOIN teams h ON h.id = g.home_team_id JOIN teams a ON a.id = g.away_team_id LEFT JOIN teams o ON o.id = pg.opp_team_id
          WHERE pg.player_id = $1 AND pg.minutes > 0 AND pg.game_type IN ('reg', 'cup', 'playin', 'po')) x WHERE rn <= 20 OR opp = $2 ORDER BY rn`, [p.player_id, opp || '']),
    sql.query(`SELECT status, detail FROM ${nhl ? 'nhl_injuries' : 'injuries'} WHERE player_id = $1 LIMIT 1`, [p.player_id]).catch(() => []),
    moyennes(lg),
  ]);
  for (const g of matchs) { g.rn = +g.rn; g.opp_team_id = g.opp; }
  const stats = tous.find((r) => r.player_id === p.player_id) || null;
  const coequipiers = tous.filter((r) => r.team === p.team && r.player_id !== p.player_id && r.mj >= 5).sort((a, b) => (nhl ? b.p - a.p : b.pts - a.pts)).slice(0, 6);
  return { p, prochain, opp, matchs, blessure, stats, coequipiers, today };
}

// Lignes NBA de la prochaine soirée : { une, publiee, autres } ou null
async function sesLignes(p, m, today) {
  if (!m || m.d > addDays(today, 1)) return null;
  const [soir, tableau] = await Promise.all([lignesSoir(m.d).catch(() => null), nightBoard('nba', m.d).catch(() => [])]);
  const e = tableau.find((r) => r.player_id === p.player_id), pub = soir?.statut === 'publiees' ? soir.une.find((r) => r.player_id === p.player_id) : null;
  if (!e && !pub) return null;
  const infos = e ? (({ lines, best, ...x }) => x)(e) : {}, une = pub || { ...infos, ...headLine(e) };
  if (!une.adv) await dixDerniers('nba', [une], m.d).catch(() => {});
  return { une, publiee: !!pub, autres: (e?.lines || []).filter((l) => l.stat !== une.stat) };
}

// ---------- blocs ----------
const infoMatch = (lg, p, m, today) => `${m.home === p.team ? 'Reçoit' : 'Joue chez'} ${esc(leNom(lg, m.home === p.team ? m.away : m.home))} ${quand(m.d, m.start_utc, today)}`;

function bandeau(lg, { p, prochain, blessure, today }) {
  const [prenom, nom] = splitName(p.name), poste = (lg === 'nhl' ? POSTE_NHL : POSTE)[p.position], long = Math.max(...nom.split(/[\s-]/).map((x) => x.length), 5);
  const inj = blessure?.status || '', badge = /Reserve|IR/.test(inj) ? absence('Out') : absence(inj), info = blessure?.detail ? injuryFR(blessure.detail, blessure.status) : '';
  const ou = [p.team ? `<a href="${urlEquipe(lg, p.team)}">${esc(equipe(lg, p.team).complet)}</a>` : 'Sans équipe', poste].filter(Boolean).join(' · ');
  return `<section class="bandeau" style="--eq:${couleur(lg, p.team)}"><div class="nom"><p class="sur">${ou}</p><h1 style="--l:${long}"><span>${esc(prenom)}</span> ${esc(nom)}</h1>
<p class="suite">${prochain ? infoMatch(lg, p, prochain, today) : 'Pas de match programmé'}</p>${badge ? `<p class="suite">${badge}${info ? ` ${esc(info)}` : ''}</p>` : ''}</div><div class="cadre-photo"><span class="sans" aria-hidden="true">${esc(initiales(p.name))}</span>${portrait(lg, p)}</div></section>`;
}

function blocLigne(l, m) {
  const { une, publiee, autres } = l, url = urlMatch(m);
  return `<section class="bloc serre"><div class="deux-col"><div><div class="titre"><h2>Sa ligne du soir</h2></div><article class="carte seule"><header class="carte-tete">${sens(une)}${taux(une.p)}</header>
<div>${barres(une, { hauteur: 140 })}</div>${forme(une)}${raisons(pourquoi(une, MODELS.nba))}</article>
<p class="note suite">${publiee ? 'Ligne publiée et enregistrée : elle compte dans le <a href="/fiabilite">bilan public</a>.' : 'Ligne calculée, hors bilan.'} <a href="${url}">Toutes les lignes du match</a></p></div>
${autres.length ? `<div><div class="titre"><h2>Ses autres lignes</h2></div><table class="table"><thead><tr><th scope="col">Ligne</th><th scope="col" class="n large">Projection</th><th scope="col" class="n">Forme</th><th scope="col" class="n">Estimé</th></tr></thead><tbody>${autres.map((x) => `<tr><th scope="row">${sens(x, 'span')}</th><td class="n large">${fr1(x.proj)}</td><td class="n">${x.l10}/${x.n10}</td><td class="n">${Math.round(x.p * 100)} %</td></tr>`).join('')}</tbody></table>
<p class="note suite">Forme : ses 10 derniers matchs du côté annoncé. Autour de 50 %, le modèle ne penche d'aucun côté.</p></div>` : ''}</div></section>`;
}

async function blocMoyennes(lg, s, nom) {
  if (!s) return '';
  const rang = async (k) => { const r = await rangDe(lg, k, s.player_id); return r && r <= 50 ? `${r}${r === 1 ? 'er' : 'e'} de la ligue` : ''; };
  const cell = (t, v, note = '') => `<div><dt>${t}</dt><dd>${v}${note ? `<small>${note}</small>` : ''}</dd></div>`;
  const cells = lg === 'nhl'
    ? [cell('Points', s.p, await rang('p')), cell('Buts', s.g, await rang('g')), cell('Passes', s.a, await rang('a')), cell('Tirs par match', fr1f(s.sog)), cell('Temps de jeu', mn(s.toi)), cell('Matchs', s.mj)]
    : [cell('Points', fr1f(s.pts), await rang('pts')), cell('Rebonds', fr1f(s.reb), await rang('reb')), cell('Passes', fr1f(s.ast), await rang('ast')), cell('Paniers à 3 points', fr1f(s.tpm), await rang('tpm')), cell('Interceptions', fr1f(s.stl)), cell('Contres', fr1f(s.blk)),
      cell('Réussite aux tirs', pc(s.tirs)), cell('Réussite à 3 points', pc(s.trois)), cell('Minutes', fr1f(s.min)), cell('Score TTFL', fr1f(s.ttfl))];
  return `<section class="bloc"><div class="titre"><h2>${lg === 'nhl' ? 'Sa saison' : 'Ses moyennes'} ${nom}</h2><p class="lien-t">${plur(s.mj, 'match')} de saison régulière</p></div><dl class="chiffres ${lg === 'nhl' ? 'c6' : 'c5'}">${cells.join('')}</dl></section>`;
}

// Un panneau par statistique : 10 derniers matchs face à un seuil, moyennes et paliers. Le seuil est celui de la ligne du soir, sinon celui qui coupe ses matchs récents en deux.
function panneaux(lg, { p, matchs, opp }, lignes, choisi, partage) {
  const nhl = lg === 'nhl', val = nhl ? NHL_VAL : Object.fromEntries(Object.entries(STATS).map(([k, s]) => [k, s.val])), rec = matchs.filter((g) => g.rn <= 20), dix = rec.slice(0, 10).reverse();
  if (dix.length < 3) return '';
  const cle = (h, n) => (n ? `<span class="case" style="--q:${Math.round(h / n * 100)}%">${h}/${n}</span>` : '–');
  const contenu = (k) => {
    const v = dix.map(val[k]), du = lignes && [lignes.une, ...lignes.autres].find((l) => l.stat === k), moy = moyenne(v);
    const line = du ? du.line : nhl ? Math.max(0.5, Math.floor(moy) + 0.5) : rec.length >= 5 ? refLine(rec.map(val[k]).reverse()) : Math.max(0.5, Math.floor(moy) + 0.5);
    const r = { side: 'plus', line, stat: k, vals: v, adv: dix.map((g) => g.opp), l10: v.filter((x) => x > line).length, n10: v.length };
    const lad = nhl ? (k === 'sog' ? [1, 2, 3, 4, 5] : NHL_STATS[k].ladder) : STATS[k].ladder;
    const echelle = nhl ? (k === 'sog' ? lad.map((t) => { const f = (a) => [a.filter((x) => x >= t).length, a.length], tous = rec.map(val.sog), [l5, n5] = f(tous.slice(0, 5)), [l10, n10] = f(tous.slice(0, 10)), [l20, n20] = f(tous); const [h2h, nh2h] = f(matchs.filter((g) => opp && g.opp === opp).slice(0, 6).map(val.sog)); return { threshold: t, l5, n5, l10, n10, l20, n20, h2h, nh2h }; }) : nhlLadder(matchs, k, opp)) : ladder(matchs.map((g) => ({ ...g, opp_team_id: g.opp === opp ? 1 : 0 })), k, opp ? 1 : 0);
    // paliers utiles : on retire ceux qu'il atteint toujours ou jamais, sauf un de chaque côté
    const util = echelle.filter((x, i) => !(echelle[i + 1] && echelle[i + 1].l20 === echelle[i + 1].n20) && !(echelle[i - 1] && echelle[i - 1].l20 === 0)), h2h = util.some((x) => x.nh2h);
    return `<div class="deux-col"><div><div class="carte seule">${barres(r, { hauteur: 140 })}${forme(r)}</div><p class="note suite">Moyenne sur ces ${v.length} matchs : ${fr1(moy)} ${esc(nomStat(k, moy))}.</p></div>
<div><table class="table"><thead><tr><th scope="col">Au moins</th><th scope="col" class="n">5 derniers</th><th scope="col" class="n">10</th><th scope="col" class="n">20</th>${h2h ? `<th scope="col" class="n">Contre ${esc(opp)}</th>` : ''}</tr></thead><tbody>${util.map((x) => `<tr><th scope="row">${x.threshold} ${esc(nomStat(k, x.threshold))}</th><td class="n">${cle(x.l5, x.n5)}</td><td class="n">${cle(x.l10, x.n10)}</td><td class="n">${cle(x.l20, x.n20)}</td>${h2h ? `<td class="n">${cle(x.h2h, x.nh2h)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
  };
  const cles = ONGLETS[lg], actif = cles.includes(choisi) ? choisi : cles[0];
  return `<section class="bloc"><div class="titre"><h2>Ses ${dix.length} derniers matchs</h2></div>
<div class="onglets" role="tablist" aria-label="Statistique">${cles.map((k) => `<button type="button" role="tab" id="t-${k}" aria-controls="p-${k}" aria-selected="${k === actif}"${k === actif ? '' : ' tabindex="-1"'}>${TITRE_STAT[k]}</button>`).join('')}</div>
${cles.map((k) => `<div role="tabpanel" id="p-${k}" aria-labelledby="t-${k}"${k === actif ? '' : ' hidden'}>${contenu(k)}</div>`).join('')}
${partage ? `<p class="partage"><a class="btn discret" href="/carte/${lg}/${esc(p.slug)}.png" download="${esc(p.slug)}.png">${icone('telecharger')}Sa série du soir en image</a></p>` : ''}</section>`;
}

function feuille(lg, p, matchs) {
  const rec = matchs.filter((g) => g.rn <= 20), nhl = lg === 'nhl';
  if (!rec.length) return '';
  const issue = (g) => { if (g.hs == null) return ''; const us = g.home ? g.hs : g.vs, them = g.home ? g.vs : g.hs; return ` · ${us > them ? 'V' : 'D'} ${us}-${them}`; };
  const nomMatch = (g) => { const t = `${g.home ? '' : 'à '}${esc(g.opp)}`; return nhl ? t : `<a href="${urlMatch({ d: g.d, home: g.dom, away: g.ext })}">${t}</a>`; };
  const cols = nhl ? [['Pts', (g) => `<b>${g.points}</b>`], ['Buts', (g) => g.goals], ['Pas', (g) => g.assists], ['Tirs', (g) => g.sog], ['Temps', (g) => mn(g.toi)]]
    : [['Pts', (g) => `<b>${g.pts}</b>`], ['Reb', (g) => g.reb], ['Pas', (g) => g.ast], ['3 pts', (g) => g.tpm], ['Int', (g) => g.stl, 'large'], ['Ctr', (g) => g.blk, 'large'], ['Tirs', (g) => `${g.fgm}/${g.fga}`, 'large'], ['TTFL', (g) => g.ttfl ?? '–', 'large'], ['Min', (g) => Math.round(g.minutes)]];
  return `<section class="bloc"><h2>Match par match</h2><table class="table"><thead><tr><th scope="col">Match</th>${cols.map(([t, , c]) => `<th scope="col" class="n${c ? ' ' + c : ''}">${t}</th>`).join('')}</tr></thead>
<tbody>${rec.map((g) => `<tr><th scope="row">${nomMatch(g)}<small>${shortDay(g.d)}${issue(g)}</small></th>${cols.map(([, f, c]) => `<td class="n${c ? ' ' + c : ''}">${f(g)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
}

async function blocBilan(p) {
  const rows = (await bilan().catch(() => null))?.rows.filter((r) => r.pid === p.player_id && r.etat !== 'at') || [];
  if (!rows.length) return '';
  const j = rows.filter((r) => r.etat !== 'na'), ok = j.filter((r) => r.etat === 'ok').length;
  return `<section class="bloc"><div class="titre"><h2>Ses lignes dans le bilan</h2><p class="lien-t">${j.length ? `${plur(ok, 'réussie')} sur ${j.length}` : ''}</p></div><ul class="soiree liste">${rows.slice(0, 8).map((r) => `<li>${etat(r.etat)}<b>${maj(dayFR(r.day))}</b>${sens(r, 'span')}<span class="val${r.val == null ? ' mot' : ''}">${r.val ?? motEtat(r.etat)}</span></li>`).join('')}</ul></section>`;
}

// ---------- page ----------
export async function fiche(lg, slug, stat) {
  const d = await charge(lg, slug);
  if (!d) return null;
  const { p, prochain, stats: s, matchs, coequipiers, today } = d, nhl = lg === 'nhl', { nom: annee } = await saison(lg), url = urlJoueur(lg, p.slug), eq = p.team ? equipe(lg, p.team).complet : '';
  const lignes = nhl ? null : await sesLignes(p, prochain, today), dernier = matchs[0]?.d;
  const ancien = dernier && !s ? `<p class="note suite">Pas de match cette saison. Les chiffres ci-dessous s'arrêtent au ${dayFR(dernier)} ${dernier.slice(0, 4)}.</p>` : !dernier ? '<p class="note suite">Pas encore de match enregistré pour ce joueur.</p>' : '';
  const description = !s ? `${p.name}${eq ? ` (${eq})` : ''} : derniers matchs, forme et prochain match.`
    : nhl ? `${p.name} (${eq}) : ${plur(s.g, 'but')}, ${plur(s.a, 'passe')} et ${plur(s.p, 'point')} en ${plur(s.mj, 'match')} cette saison. Derniers matchs, forme, prochain match.`
      : `${p.name} (${eq}) : ${fr1(s.pts)} points, ${fr1(s.reb)} rebonds et ${fr1(s.ast)} passes par match cette saison. Derniers matchs, forme, prochain match.`;
  const body = `${bandeau(lg, d)}${ancien}
${lignes ? blocLigne(lignes, prochain) : ''}
${await blocMoyennes(lg, s, annee)}
${panneaux(lg, d, lignes, stat, prochain && (await aUneCarte(lg, p.slug).catch(() => false)))}
${AD('milieu')}
${feuille(lg, p, matchs)}
${nhl ? '' : await blocBilan(p)}
${coequipiers.length ? `<section class="bloc"><div class="titre"><h2>Ses coéquipiers</h2><a class="lien" href="${urlEquipe(lg, p.team)}">Tout l'effectif</a></div><ul class="liens larges">${coequipiers.map((c) => `<li><a href="${urlJoueur(lg, esc(c.slug))}">${esc(c.name)}<small>${nhl ? plur(c.p, 'point') : `${fr1f(c.pts)} points par match`}</small></a></li>`).join('')}</ul></section>` : ''}`;
  return page({
    title: `${p.name} : stats ${nhl ? 'NHL' : annee} et derniers matchs`, description, canonical: url, nav: 'joueurs', ligue: lg, noindex: !matchs.length, body,
    jsonLd: [filAriane([[`Joueurs ${lg.toUpperCase()}`, nhl ? '/joueurs?sport=nhl' : '/joueurs'], ...(p.team ? [[eq, urlEquipe(lg, p.team)]] : []), [p.name, url]]),
      { '@context': 'https://schema.org', '@type': 'Person', name: p.name, url: ORIGIN + url, jobTitle: nhl ? 'Joueur de hockey sur glace' : 'Joueur de basket', ...(p.team ? { memberOf: { '@type': 'SportsTeam', name: eq, sport: nhl ? 'Hockey sur glace' : 'Basketball', url: ORIGIN + urlEquipe(lg, p.team) } } : {}) }],
  });
}
