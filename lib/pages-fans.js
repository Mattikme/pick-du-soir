// Pages pour les fans, faites pour être partagées : Français de la nuit, NBA à Paris et à Manchester, TTFL ce soir, blessés du soir.
// Aucune ligne Plus/Moins, aucune cote et aucun mot de pari ici : ces pages parlent de basket, pas d'estimations. Données : lib/fans.js.
import { page, filAriane } from './layout.js';
import { ORIGIN, couleur, dayFR, equipe, esc, fr1, fr1f, hourFR, initiales, jourCourt, leNom, maj, nomStat, parisYmd, plur, scoreDe, shortDay, soirFR, splitName, urlEquipe, urlJoueur, urlMatch } from './format.js';
import { etiquette, ligneMatch, photo, portrait, statut, vide } from './ui.js';
import { usDate } from './ttfl.js';
import { RANG_STATUT } from './injury-fr.js';
import { LIEUX, lieuDe } from './lieux.js';
import { serie } from './pages-classements.js';
import { absentsSoir, europe, fortes, francais, ttflSoir } from './fans.js';
import { AD } from './ads.js';

// ---------- morceaux communs ----------
const enListe = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} et ${a.at(-1)}`);
const nomEquipe = (t) => esc(equipe('nba', t).nom);
const adversaire = (dom, opp) => `${dom ? 'contre' : 'chez'} ${esc(leNom('nba', opp))}`; // « contre les Suns », « chez le Heat »
const joueur = (r, petit = '', rang = 0) => `<a class="lien-ligne" href="${urlJoueur('nba', esc(r.slug))}">${rang ? `<span class="rang-n">${rang}</span>` : ''}${photo('nba', r, 'p40')}<span><b>${esc(r.name)}</b>${petit ? `<small>${petit}</small>` : ''}</span></a>`;
// cols : [titre, valeur, classe] ; premier(r, k) : contenu de la première colonne
const tableau = (tete, rows, cols, premier) => `<table class="table"><thead><tr><th scope="col">${tete}</th>${cols.map(([t, , c]) => `<th scope="col" class="n${c ? ` ${c}` : ''}">${t}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r, k) => `<tr><th scope="row">${premier(r, k)}</th>${cols.map(([, f, c]) => `<td class="n${c ? ` ${c}` : ''}">${f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const faq = (items) => `<section class="bloc"><h2>Questions fréquentes</h2><div class="faq">${items.map(([q, r]) => `<details><summary>${q}</summary><p>${r}</p></details>`).join('')}</div></section>`;
const releveFR = (iso) => (iso ? `Relevé du ${dayFR(parisYmd(iso)).split(' ').slice(1).join(' ')} à ${hourFR(iso)}, heure de Paris.` : '');

// Bandeau d'un joueur : grande photo, nom, chiffres. chiffres : [[valeur, mot], …]
const bandeau = (r, sur, chiffres, suite) => {
  const [prenom, nom] = splitName(r.name), long = Math.max(...nom.split(/[\s-]/).map((x) => x.length), 5);
  return `<section class="bandeau vedette" style="--eq:${couleur('nba', r.team)}"><div class="nom"><p class="sur">${sur}</p><h2 style="--l:${long}"><a href="${urlJoueur('nba', esc(r.slug))}"><span>${esc(prenom)}</span> ${esc(nom)}</a></h2>
<p class="perf">${chiffres.map(([v, mot]) => `<span><b>${v}</b> ${esc(mot)}</span>`).join('')}</p>${suite ? `<p class="suite">${suite}</p>` : ''}</div><div class="cadre-photo"><span class="sans" aria-hidden="true">${esc(initiales(r.name))}</span>${portrait('nba', r)}</div></section>`;
};

// Derniers matchs, du plus ancien au plus récent, face à une moyenne : au-dessus en blanc, en dessous en gris
const pc = (v, max) => `${Math.round((Math.max(0, v) / max) * 1000) / 10}%`;
const barresFace = (vals, adv, moy, mot) => {
  const max = Math.max(...vals, moy) || 1;
  return `<div class="legende" aria-hidden="true"><span class="k1">Moyenne de la saison : ${fr1(moy)}</span></div>
<div class="barres" style="--c:var(--ink);--h:150px" role="img" aria-label="${mot} sur ses ${vals.length} derniers matchs, du plus ancien au plus récent : ${vals.join(', ')}. Moyenne de la saison : ${fr1(moy)}."><div class="zone" style="--l:${pc(moy, max)}">${vals.map((v) => `<i${v > moy ? ' class="y"' : ''} style="--v:${pc(v, max)}"><b>${v}</b></i>`).join('')}<s></s></div>
<div class="axe">${adv.map((a) => `<span>${esc(a)}</span>`).join('')}</div></div>`;
};
const miniFace = (vals, moy) => { const max = Math.max(...vals, moy) || 1; return `<span class="mini" style="--c:var(--ink);--l:${pc(moy, max)}" aria-hidden="true">${vals.map((v) => `<i${v > moy ? ' class="y"' : ''} style="--v:${pc(v, max)}"></i>`).join('')}</span>`; };

// ---------- NBA à Paris et à Manchester ----------
const FIN_EUROPE = '2027-01-17';
const invitation = () => (usDate() > FIN_EUROPE ? '' : `<section class="bloc"><div class="encart"><h3>Spurs – Pelicans à Paris le 14 janvier, à Manchester le 17</h3><p>Heures françaises, chaîne gratuite, chiffres de Victor Wembanyama et des deux équipes.</p><div class="boutons"><a class="btn" href="/nba-paris-manchester">Tout savoir sur ces deux matchs</a></div></div></section>`);

const gagnant = (m) => { const { hs, vs } = scoreDe(m); return hs > vs ? [m.home, hs, vs] : [m.away, vs, hs]; };
const final = (m, tiret = '-') => { const { hs, vs } = scoreDe(m); return `${vs}${tiret}${hs}`; };
function rendezVous(m, { adresse, antenne }) {
  const { ville, salle } = LIEUX[m.gid], jour = parisYmd(m.start_utc), reste = Math.round((Date.parse(jour) - Date.parse(parisYmd(Date.now()))) / 864e5), depuis = Date.now() - new Date(m.start_utc), fini = !!scoreDe(m);
  const decompte = fini || depuis > 0 ? '' : reste === 0 ? 'Aujourd\'hui' : reste === 1 ? 'Demain' : `J-${reste}`;
  const grand = fini ? final(m, ' – ') : hourFR(m.start_utc), sous = fini ? `${nomEquipe(m.away)} – ${nomEquipe(m.home)}, terminé` : depuis > 3 * 36e5 ? 'Score à venir' : depuis > 0 ? 'En cours' : `heure française, antenne dès ${antenne}`;
  return `<article class="carte rdv"><p class="sur">${maj(dayFR(jour))}${decompte ? `<span class="jours-avant">${decompte}</span>` : ''}</p><h2>${esc(ville)}</h2><p class="heure"><b>${grand}</b> ${sous}</p><p class="lieu">${esc(salle)}${adresse ? `, ${adresse}` : ''}</p><p><a class="btn discret" href="${urlMatch(m)}">${fini && m.done ? 'Stats du match' : 'Page du match'}</a></p></article>`;
}

function effectif(t, d, jour) {
  return `<div><h3 class="nom-eq">${etiquette('nba', t)}<a href="${urlEquipe('nba', t)}">${esc(equipe('nba', t).complet)}</a></h3>${tableau('Joueur', d.joueurs[t], [['Pts', (r) => `<span class="fort">${fr1f(r.pts)}</span>`], ['Reb', (r) => fr1f(r.reb)], ['Pas', (r) => fr1f(r.ast)]],
    (r) => { const x = d.statuts.get(r.player_id); return joueur(r, x && usDate() <= jour ? `${statut(x.statut)}` : ''); })}</div>`;
}

async function pageEurope() {
  const d = await europe(), { paris, manchester, wemby: w } = d;
  if (!paris || !manchester) return null;
  const finis = [paris, manchester].filter(scoreDe), prochain = scoreDe(paris) ? manchester : paris, jour = prochain.d;
  const [un, deux] = [paris, manchester].map((m) => scoreDe(m) && gagnant(m)), a = (g) => `${g[1]}-${g[2]}`;
  const bilan = !un ? '' : !deux ? `${maj(leNom('nba', un[0]))} ont gagné ${a(un)} à Paris.` : un[0] === deux[0] ? `${maj(leNom('nba', un[0]))} ont gagné les deux matchs, ${a(un)} à Paris et ${a(deux)} à Manchester.` : `${maj(leNom('nba', un[0]))} ont gagné ${a(un)} à Paris, ${leNom('nba', deux[0])} ${a(deux)} à Manchester.`;
  const chapeau = finis.length === 2 ? `${bilan} ${manchester.done ? 'Retrouvez les stats des deux matchs.' : 'Les stats des joueurs arrivent lundi matin.'}`
    : finis.length ? `${bilan} Deuxième match dimanche à Manchester, gratuit sur Prime Video avec un compte Amazon.`
      : 'Deux matchs de saison régulière en Europe, gratuits sur Prime Video avec un compte Amazon.';
  const blessure = w && d.statuts.get(w.player_id), avant = finis.length < 2;
  const dix = d.matchsWemby.slice(-10), nop = d.matchsWemby.filter((g) => g.opp === 'NOP').reverse(), eq = ['SAS', 'NOP'].map((t) => d.equipes.get(t));
  const issue = (g) => { const [nous, eux] = g.dom ? [g.hs, g.vs] : [g.vs, g.hs]; return `${nous > eux ? 'V' : 'D'} ${nous}-${eux}`; };
  const etatWemby = !w ? '' : blessure ? `${statut(blessure.statut)} ${esc(blessure.raison)}` : avant ? 'Aucune blessure signalée.' : '';

  const blocWemby = !w ? '' : `${bandeau(w, `<a href="${urlEquipe('nba', w.team)}">${esc(equipe('nba', w.team).complet)}</a> · saison ${d.nom}`, [[fr1(w.pts), 'points'], [fr1(w.reb), 'rebonds'], [fr1(w.blk), 'contres']], `Moyennes en ${plur(w.mj, 'match')}.${etatWemby ? ` ${etatWemby}` : ''}`)}
<section class="bloc serre"><div class="deux-col egal"><div><h2>Ses points sur ${dix.length} matchs</h2><div class="carte seule">${barresFace(dix.map((g) => g.pts), dix.map((g) => g.opp), w.pts, 'Points')}</div></div>
<div><h2>Face aux Pelicans cette saison</h2>${nop.length ? tableau('Match', nop, [['Pts', (g) => `<span class="fort">${g.pts}</span>`], ['Reb', (g) => g.reb], ['Pas', (g) => g.ast], ['Ctr', (g) => g.blk], ['Min', (g) => Math.round(g.minutes), 'large']],
    (g) => `<a href="${urlMatch({ d: g.d, home: g.dom ? 'SAS' : 'NOP', away: g.dom ? 'NOP' : 'SAS' })}">${maj(shortDay(g.d))}<small>${g.dom ? 'contre' : 'chez'} les Pelicans · ${issue(g)}</small></a>`) : '<p class="note">Pas encore de match entre eux cette saison.</p>'}</div></div></section>`;

  const lignes = [['Victoires-défaites', (e) => `${e.v}-${e.d}`], ['Place à l\'Ouest', (e) => `${e.rang}${e.rang === 1 ? 'er' : 'e'}`], ['Points marqués par match', (e) => fr1f(e.pour)], ['Points encaissés par match', (e) => fr1f(e.contre)], ['10 derniers matchs', (e) => serie(e.dix)]];
  const blocEquipes = eq.every((e) => e?.dix.length) ? `<div><h2>Les deux équipes en chiffres</h2><table class="table"><thead><tr><th scope="col">Saison</th><th scope="col" class="n">Spurs</th><th scope="col" class="n">Pelicans</th></tr></thead><tbody>${lignes.map(([t, f]) => `<tr><th scope="row">${t}</th>${eq.map((e) => `<td class="n">${f(e)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const blocDuels = d.duels.length ? `<div><h2>Déjà joués cette saison</h2><div class="matchs une-col">${d.duels.map((m) => ligneMatch('nba', m, { fin: shortDay(m.d) })).reverse().join('')}</div></div>` : '';

  const evenement = (m, adresse) => { const { ville, salle, pays } = LIEUX[m.gid], e = (t) => ({ '@type': 'SportsTeam', name: equipe('nba', t).complet, url: ORIGIN + urlEquipe('nba', t) });
    return { '@context': 'https://schema.org', '@type': 'SportsEvent', name: `${equipe('nba', m.away).complet} – ${equipe('nba', m.home).complet}`, sport: 'Basketball', startDate: new Date(m.start_utc).toISOString(), eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      url: ORIGIN + urlMatch(m), location: { '@type': 'Place', name: salle, address: { '@type': 'PostalAddress', ...adresse, addressLocality: ville, addressCountry: pays } }, homeTeam: e(m.home), awayTeam: e(m.away), competitor: [e(m.away), e(m.home)] }; };

  return page({
    title: finis.length === 2 ? 'NBA à Paris et Manchester : scores et stats' : un ? `NBA à Paris : ${leNom('nba', un[0])} gagnent ${a(un)}, suite à Manchester` : 'NBA à Paris : Spurs – Pelicans, heure, chaîne et stats', canonical: '/nba-paris-manchester', nav: 'matchs', image: '/partage/nba-paris.png',
    description: finis.length === 2 ? `Spurs – Pelicans en Europe, janvier 2027. ${bilan} Stats des joueurs et des équipes.`
      : un ? `${bilan} Deuxième Spurs – Pelicans à Manchester le dimanche 17 janvier à 16h30 : où le voir gratuitement, stats de Wembanyama, absents et équipes.`
        : 'Spurs – Pelicans à Paris le 14 janvier 2027 à 20h00, puis à Manchester le 17 à 16h30. Où les voir gratuitement, stats de Wembanyama, absents et équipes.',
    jsonLd: [filAriane([['Matchs NBA', '/matchs-nba-ce-soir'], ['NBA à Paris et à Manchester', '/nba-paris-manchester']]), evenement(paris, { streetAddress: '8 boulevard de Bercy', postalCode: '75012' }), evenement(manchester, {})],
    body: `<section class="haut"><h1>Spurs – Pelicans à Paris et à Manchester</h1><p class="chapeau">${chapeau}</p></section>
<div class="cartes rdvs">${rendezVous(paris, { adresse: 'Paris 12e', antenne: '19h30' })}${rendezVous(manchester, { adresse: '', antenne: '16h15' })}</div>
${blocWemby}
${AD('milieu')}
<section class="bloc"><div class="titre"><h2>Les meilleurs marqueurs</h2><a class="lien" href="/blesses-nba-ce-soir">Tous les absents</a></div><div class="deux-col egal">${effectif('SAS', d, jour)}${effectif('NOP', d, jour)}</div><p class="note suite">Moyennes par match cette saison, à partir de 5 matchs joués.${avant ? ` ${releveFR(d.releve)}` : ''}</p></section>
<section class="bloc"><div class="deux-col egal">${blocEquipes}${blocDuels}</div></section>
${faq([
    ...(avant && un ? [
      ['Quand est le match de Manchester ?', 'Le dimanche 17 janvier 2027 à 16h30, heure française.'],
      ['Sur quelle chaîne le voir ?', 'Sur Prime Video, gratuitement : un compte Amazon suffit, sans abonnement. L\'antenne commence à 16h15.'],
    ] : avant ? [
      ['À quelle heure sont les matchs ?', 'Spurs – Pelicans commence à 20h00 le jeudi 14 janvier 2027 à Paris, et à 16h30 le dimanche 17 janvier à Manchester. Ce sont les heures françaises.'],
      ['Sur quelle chaîne les voir ?', 'Sur Prime Video, gratuitement : un compte Amazon suffit, sans abonnement. L\'antenne commence à 19h30 pour Paris et à 16h15 pour Manchester.'],
    ] : [['Qui a gagné ?', bilan]]),
    ...(avant && w ? [['Victor Wembanyama va-t-il jouer ?', `${blessure ? `Son nom figure sur la liste des blessés : ${esc(blessure.raison.charAt(0).toLowerCase() + blessure.raison.slice(1))}` : 'Il ne figure pas sur la liste des blessés.'} ${releveFR(d.releve)} La décision est connue le jour du match.`]] : []),
    ['Ces matchs comptent-ils pour le classement ?', `Oui. Ce sont deux matchs de saison régulière. Les Spurs ${un ? 'recevaient' : 'reçoivent'} à Paris, les Pelicans ${un && avant ? 'reçoivent ' : ''}à Manchester.`],
  ])}
<p class="note suite">Programme : <a href="https://pr.nba.com/pelicans-spurs-paris-manchester/" rel="noopener">communiqué de la NBA</a>. Diffusion : <a href="https://www.eurohoops.net/en/nba-news/2045939/prime-video-to-broadcast-nba-paris-and-manchester-games-for-free-across-europe/" rel="noopener">Eurohoops</a>.</p>`,
  });
}

// ---------- Français de la nuit ----------
async function pageFrancais() {
  const d = await francais(), { joueurs, joues, sans, repos, nuit, nom, matchs } = d, une = joues[0];
  if (!joueurs.length) return page({ title: 'Français en NBA cette nuit : stats et résultats', description: 'Les stats des Français en NBA, chaque matin.', canonical: '/francais-nba', nav: 'joueurs', body: `<section class="haut"><h1>Les Français en NBA cette nuit</h1></section><div class="bloc">${vide('Pas encore de match', 'Les stats arrivent après les premiers matchs de la saison.')}</div>` });
  const resultat = (r) => `${r.pour > r.contre ? 'V' : 'D'} ${r.pour}-${r.contre} ${r.dom ? `contre ${esc(leNom('nba', r.opp))}` : `à ${esc(lieuDe(r.m))}`}`;
  const perf = (r) => fortes(r).map(([k, v]) => `${v} ${nomStat(k, v)}`);
  const debut = matchs.at(-1)?.start_utc, classes = joueurs.filter((j) => j.saison).sort((a, b) => b.saison.pts - a.saison.pts), meilleur = classes[0];
  const prochains = joueurs.filter((j) => j.prochain && j.blessure?.statut !== 'absent').sort((a, b) => new Date(a.prochain.start_utc) - new Date(b.prochain.start_utc) || (b.saison?.pts || 0) - (a.saison?.pts || 0));
  const absents = [...sans, ...repos], raison = (j) => (j.blessure?.raison ? esc(j.blessure.raison) : repos.includes(j) ? 'Son équipe ne jouait pas.' : 'N\'est pas entré en jeu.');
  const blocNuit = une ? `${bandeau(une, `Le match de la nuit · <a href="${urlEquipe('nba', une.team)}">${esc(equipe('nba', une.team).complet)}</a>`, fortes(une).map(([k, v]) => [v, nomStat(k, v)]), `${une.pour > une.contre ? 'Victoire' : 'Défaite'} ${une.pour}-${une.contre} ${une.dom ? `contre ${esc(leNom('nba', une.opp))}` : `à ${esc(lieuDe(une.m))}`}`)}
<section class="bloc serre"><h2>Leurs stats de la nuit</h2>${tableau('Joueur', joues, [['Pts', (r) => `<span class="fort">${r.pts}</span>`], ['Reb', (r) => r.reb], ['Pas', (r) => r.ast], ['Int', (r) => r.stl, 'large'], ['Ctr', (r) => r.blk, 'large'], ['3 pts', (r) => r.tpm, 'large'], ['Min', (r) => Math.round(r.minutes), 'large'], ['Sa moyenne', (r) => (r.saison ? `${fr1f(r.saison.pts)} pts` : '–'), 'large']], (r) => joueur(r, `${esc(r.team)} · ${resultat(r)}`))}
<p class="note suite">Classés par total de points, rebonds, passes, interceptions et contres.</p></section>` : '';

  return page({
    title: 'Français en NBA cette nuit : stats et résultats', canonical: '/francais-nba', nav: 'joueurs', image: '/partage/francais-nba.png', jsonLd: filAriane([['Joueurs NBA', '/joueurs'], ['Français en NBA', '/francais-nba']]),
    description: `${une ? `${une.name} : ${enListe(perf(une))}. ` : ''}Les stats de tous les Français en NBA, leurs absences et leurs prochains matchs en heure française.`,
    body: `<section class="haut">${nuit ? `<p class="sur">${maj(soirFR(nuit, debut))}</p>` : ''}<h1>Les Français en NBA cette nuit</h1><p class="chapeau">${d.derniere !== nuit ? 'Aucun Français n\'est entré en jeu la nuit dernière : voici leur dernière soirée. ' : ''}${plur(joues.length, 'Français a joué', 'Français ont joué')} sur ${joueurs.length}. Mis à jour chaque matin, après les matchs.</p></section>
${blocNuit}
${AD('milieu')}
<div class="bloc deux-col egal"><section class="bloc"><h2>Leur prochain match</h2>${tableau('Joueur', prochains, [['Heure', (j) => `<span class="fort">${hourFR(j.prochain.start_utc)}</span><small>${jourCourt(j.prochain.start_utc)}</small>`]], (j) => joueur(j, `${adversaire(j.prochain.home === j.team, j.prochain.home === j.team ? j.prochain.away : j.prochain.home)}${j.blessure ? ` ${statut(j.blessure.statut)}` : ''}`))}</section>
<section class="bloc"><h2>Ils n'ont pas joué</h2>${absents.length ? `<ul class="absents">${absents.map((j) => `<li><a href="${urlJoueur('nba', esc(j.slug))}">${esc(j.name)}</a> ${j.blessure ? statut(j.blessure.statut) : ''}<small>${raison(j)}</small></li>`).join('')}</ul>` : '<p class="note">Tous les Français sont entrés en jeu.</p>'}</section></div>
<section class="bloc"><h2>Leur saison ${nom}</h2>${tableau('Joueur', classes, [['Pts', (j) => `<span class="fort">${fr1f(j.saison.pts)}</span>`], ['Reb', (j) => fr1f(j.saison.reb)], ['Pas', (j) => fr1f(j.saison.ast)], ['Int', (j) => fr1f(j.saison.stl), 'large'], ['Ctr', (j) => fr1f(j.saison.blk), 'large'], ['3 pts', (j) => fr1f(j.saison.tpm), 'large'], ['Min', (j) => fr1f(j.saison.min), 'large'], ['Matchs', (j) => j.saison.mj, 'large']], (j) => joueur(j, `${nomEquipe(j.team)}<span class="court"> · ${plur(j.saison.mj, 'match')}</span>`))}
<p class="note suite">Moyennes par match en saison régulière.</p></section>
${invitation()}
${faq([
    ['Combien de Français jouent en NBA cette saison ?', `${joueurs.length} Français figurent sur une feuille de match de la saison ${nom} : ${enListe(joueurs.map((j) => esc(j.name)))}.`],
    ...(meilleur ? [['Quel Français marque le plus ?', `${esc(meilleur.name)}, avec ${fr1(meilleur.saison.pts)} points par match en ${plur(meilleur.saison.mj, 'match')}.`]] : []),
    ['Quand la page est-elle mise à jour ?', 'Chaque matin, quand les feuilles de match de la nuit sont enregistrées. Les absences sont relevées plusieurs fois par jour.'],
  ])}`,
  });
}

// ---------- TTFL ce soir ----------
async function pageTtfl() {
  const d = await ttflSoir(), { day, soir, commences, top, scores, nuit } = d, ceSoir = day === d.today;
  const cols = [['10 matchs', (r) => miniFace(r.vals, r.avg), 'large'], ['Pire', (r) => String(r.worst).replace('-', '−')], ['Max', (r) => r.best], ['Moy.', (r) => `<span class="fort">${fr1f(r.avg)}</span>`]];
  const ligne = (rang) => (r, k) => joueur(r, `${adversaire(r.home, r.opp_team)} · ${hourFR(r.start_utc)}${r.statut ? ` ${statut(r.statut)}` : ''}`, rang ? k + 1 : 0);
  const premier = soir.length ? hourFR(soir[0].start_utc) : '';
  const chapeau = !day ? 'Pas de match NBA dans les jours qui viennent.'
    : `Les meilleures moyennes TTFL sur 10 matchs, sans les joueurs annoncés absents. ${commences ? `${plur(commences, 'match a déjà commencé', 'matchs ont déjà commencé')} : la liste garde les suivants.` : `Premier match à ${premier}, heure de Paris.`}`;
  return page({
    title: 'TTFL ce soir : les joueurs les plus réguliers', canonical: '/ttfl-ce-soir', nav: 'soir', image: '/partage/ttfl.png', jsonLd: filAriane([['TTFL ce soir', '/ttfl-ce-soir']]),
    description: 'Qui choisir en TTFL ce soir ? Moyenne, pire et meilleur score de chaque joueur sur ses 10 derniers matchs, absents retirés. Mis à jour chaque jour.',
    body: `<section class="haut">${day ? `<p class="sur">${ceSoir ? '' : 'Prochaine soirée : '}${ceSoir ? maj(dayFR(day)) : dayFR(day)} · ${plur(soir.length, 'match')}</p>` : ''}<h1>TTFL ce soir : qui choisir ?</h1><p class="chapeau">${chapeau}</p><p class="note suite">Page non officielle, sans lien avec TrashTalk.</p></section>
${top.length ? `<section class="bloc serre">${tableau('Joueur', top, cols, ligne(true))}<p class="note suite">Pire, Max et Moy. : son plus petit score TTFL, son plus grand et sa moyenne sur ses 10 derniers matchs. Un joueur qui ne joue pas rapporte 0 : vérifiez <a href="/blesses-nba-ce-soir">les absents du soir</a> avant de valider.</p></section>` : `<div class="bloc">${vide('Pas de liste ce soir', 'Elle revient dès que des matchs sont programmés.')}</div>`}
${AD('milieu')}
<div class="bloc deux-col egal">${d.francais.length ? `<section class="bloc"><h2>Les Français ${ceSoir ? 'ce soir' : 'en jeu'}</h2>${tableau('Joueur', d.francais, cols.slice(1), ligne(false))}</section>` : ''}
${scores.length ? `<section class="bloc"><h2>Les meilleurs scores de la dernière nuit</h2>${tableau('Joueur', scores, [['TTFL', (r) => `<span class="fort">${r.ttfl}</span>`]], (r) => joueur(r, `${plur(r.pts, 'point')}, ${plur(r.reb, 'rebond')}, ${plur(r.ast, 'passe')}`))}<p class="note suite">Matchs du ${dayFR(nuit)}, date américaine.</p></section>` : ''}</div>
${faq([
    ['Qu\'est-ce que la TTFL ?', 'La TrashTalk Fantasy League est un jeu gratuit créé par <a href="https://trashtalk.co" rel="noopener">TrashTalk</a>. Chaque soir de match, vous choisissez un joueur NBA : ses stats du soir deviennent vos points.'],
    ['Comment se calcule un score TTFL ?', 'On additionne points, rebonds, passes, interceptions, contres, tirs réussis, tirs à 3 points réussis et lancers francs réussis. On retire les ballons perdus et chaque tir, tir à 3 points ou lancer franc raté.'],
    ['Peut-on reprendre le même joueur ?', 'Pas tout de suite. Un joueur choisi n\'est plus disponible pendant 30 jours. Garder les meilleurs pour un soir favorable fait partie du jeu.'],
    ['Jusqu\'à quelle heure choisir ?', 'L\'heure limite est affichée dans le jeu. Par prudence, choisissez avant le premier match de la soirée.'],
    ['Le premier de la liste est-il toujours le bon choix ?', 'Non. Sur 43 soirées, du 9 novembre au 23 décembre 2026, les cinq premiers de cette liste ont marqué 41 points TTFL en moyenne, contre 16 pour l\'ensemble des joueurs. Le meilleur score du soir venait de ces cinq-là 20 fois sur 43.'],
  ])}`,
  });
}

// ---------- blessés du soir ----------
async function pageBlesses() {
  const d = await absentsSoir(), { day, ceSoir, ms, par } = d;
  const de = (t) => [...(par.get(t) || [])].sort((a, b) => RANG_STATUT[a.statut] - RANG_STATUT[b.statut] || (b.moy?.pts || 0) - (a.moy?.pts || 0));
  const tous = [...d.jouent].flatMap(de), n = (k) => tous.filter((x) => x.statut === k).length;
  const comptes = [[n('absent'), 'absent'], [n('confirmer'), 'à confirmer', 'à confirmer'], [n('doute'), 'incertain'], [n('probable'), 'probable']].filter(([x]) => x).map(([x, un, plus]) => plur(x, un, plus));
  const forts = tous.filter((x) => ['absent', 'confirmer'].includes(x.statut) && x.moy).sort((a, b) => b.moy.pts - a.moy.pts).slice(0, 6), quand = ceSoir ? 'de ce soir' : `du ${day ? dayFR(day) : ''}`;
  const points = (x, tag) => (x.moy?.pts >= 0.5 ? `<${tag} class="apport"><b>${fr1(x.moy.pts)}</b> pts</${tag}>` : '');
  const liste = (t) => { const r = de(t); return `<div><h3 class="nom-eq">${etiquette('nba', t)}<a href="${urlEquipe('nba', t)}">${nomEquipe(t)}</a></h3>${r.length ? `<ul class="absents chiffres-a">${r.map((x) => `<li><span><a href="${urlJoueur('nba', esc(x.slug))}">${esc(x.name)}</a> ${statut(x.statut)}${x.motif ? `<small>${esc(x.motif)}</small>` : ''}</span>${points(x, 'span')}</li>`).join('')}</ul>` : '<p class="note">Personne n\'est annoncé absent.</p>'}</div>`; };
  const id = (m) => `${m.away}-${m.home}`.toLowerCase(), autres = [...par.keys()].filter((t) => !d.jouent.has(t)).sort((a, b) => equipe('nba', a).nom.localeCompare(equipe('nba', b).nom));
  return page({
    title: 'Blessés NBA ce soir : absents et incertains', canonical: '/blesses-nba-ce-soir', nav: 'matchs', image: '/partage/blesses.png', jsonLd: filAriane([['Matchs NBA', '/matchs-nba-ce-soir'], ['Blessés du soir', '/blesses-nba-ce-soir']]),
    description: `${day ? `${plur(tous.length, 'joueur')} NBA absents ou incertains le ${dayFR(day)}` : 'Joueurs NBA absents ou incertains'}, match par match : la blessure en français et ce que chaque joueur apporte à son équipe.`,
    body: `<section class="haut">${day ? `<p class="sur">${ceSoir ? maj(dayFR(day)) : `Prochaine soirée : ${dayFR(day)}`} · ${plur(ms.length, 'match')}</p>` : ''}<h1>Blessés NBA ce soir : absents et incertains</h1><p class="chapeau">${!day ? 'Pas de match NBA dans les jours qui viennent.' : comptes.length ? `${maj(enListe(comptes))} dans les matchs ${quand}.` : `Aucun absent annoncé dans les matchs ${quand}.`} ${releveFR(d.releve)}</p></section>
${ms.length > 3 ? `<section class="bloc serre"><nav class="onglets" aria-label="Aller à un match">${ms.map((m) => `<a href="#${id(m)}">${esc(m.away)} – ${esc(m.home)}</a>`).join('')}</nav></section>` : ''}
${forts.length > 2 ? `<section class="bloc${ms.length > 3 ? ' serre' : ''}"><h2>Les absences qui comptent le plus</h2><div class="rangees deux">${forts.map((x) => `<a class="rangee" href="${urlJoueur('nba', esc(x.slug))}">${photo('nba', x, 'p40')}<span class="qui"><b>${esc(x.name)}</b><small>${esc([equipe('nba', x.team).nom, x.motif].filter(Boolean).join(' · '))}${x.statut === 'confirmer' ? ` ${statut('confirmer')}` : ''}</small></span><span class="taux"><b>${fr1(x.moy.pts)}</b><small>pts</small></span></a>`).join('')}</div><p class="note suite">Points : moyenne par match cette saison.</p></section>` : ''}
${AD('milieu')}
${ms.map((m) => `<section class="bloc" id="${id(m)}"><div class="titre"><h2>${nomEquipe(m.away)} – ${nomEquipe(m.home)}</h2><a class="lien" href="${urlMatch(m)}">${hourFR(m.start_utc)}, page du match</a></div><div class="deux-col egal">${liste(m.away)}${liste(m.home)}</div></section>`).join('\n')}
${autres.length ? `<section class="bloc"><h2>Équipes au repos</h2><details class="pli"><summary>Voir les absents des ${autres.length}${ms.length ? ' autres' : ''} équipes</summary><div class="deux-col egal repos">${autres.map(liste).join('')}</div></details></section>` : ''}
${faq([
    ['Que veut dire « À confirmer » ?', 'Le joueur a manqué le match précédent, mais rien n\'est encore annoncé pour celui-ci.'],
    ['Un joueur « Incertain » va-t-il jouer ?', 'On ne le sait pas encore. Son équipe décide souvent dans les heures qui précèdent le match, parfois après l\'échauffement.'],
    ['D\'où vient cette liste ?', 'Des relevés de blessures publiés en ligne, traduits et résumés en français. L\'heure du dernier relevé est en haut de la page. Un statut peut changer jusqu\'au coup d\'envoi.'],
  ])}`,
  });
}

// Accueil : les autres rendez-vous du site, en une rangée
export function liensFans() {
  const liens = [['/francais-nba', 'Français de la nuit', 'Leurs stats, chaque matin'], ['/blesses-nba-ce-soir', 'Blessés du soir', 'Absents, match par match'], ['/ttfl-ce-soir', 'TTFL ce soir', 'Les joueurs les plus réguliers'],
    usDate() > FIN_EUROPE ? ['/classement', 'Classement NBA', 'Est, Ouest, 10 derniers matchs'] : ['/nba-paris-manchester', 'NBA à Paris', 'Spurs – Pelicans, 14 et 17 janvier']];
  return `<section class="bloc"><h2>À suivre sur le site</h2><ul class="liens larges quatre">${liens.map(([u, t, d]) => `<li><a href="${u}">${t}<small>${d}</small></a></li>`).join('')}</ul></section>`;
}

// Adresses servies par lib/web.js
export const FANS = { '/francais-nba': pageFrancais, '/nba-paris-manchester': pageEurope, '/ttfl-ce-soir': pageTtfl, '/blesses-nba-ce-soir': pageBlesses };
