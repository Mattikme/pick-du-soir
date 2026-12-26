// Page « Lignes du soir » (/algo) : les lignes publiées en cartes, les autres lignes calculées en tableau, puis le modèle expliqué.
// etude/reentrainement.sh vérifie que cette page contient « plus ou moins » après chaque publication : garder ces mots dans le titre.
import { page, filAriane } from './layout.js';
import { esc, dayFR, fr1f, heureSoir, maj, plur, TITRE_STAT, urlJoueur } from './format.js';
import { soiree, lignesSoir } from './soir.js';
import { bilans } from './saison.js';
import { bilan } from './bilan.js';
import { pourquoi } from './pourquoi.js';
import { nightBoard, MODELS } from './lignes.js';
import { absence, affiche, carteLigne, filtres, ligneMatch, MAJEURS, majTexte, mini, photo, sens, vide } from './ui.js';
import { AD } from './ads.js';

const M = MODELS.nba;
const pct = (x) => `${Math.round(x * 100)} %`;
// Toutes lignes confondues, part des bons côtés pendant le test (moyenne des tranches, pondérée par leur taille)
const justesse = M.calib.reduce((t, c) => t + c.n * c.reel, 0) / M.calib.reduce((t, c) => t + c.n, 0);
// Même test avec une règle simple : le côté de sa moyenne sur 40 matchs, 4 lignes par soir (mesuré le 25/12/2026 sur 155 soirs)
const REGLE_SIMPLE = 0.58;

// Ligne de tableau ; prix : HTML de la meilleure cote (lib/cotes.js) ou ''
const rang = (r, prix = '') => `<tr data-f="${r.stat}"><th scope="row"><a class="lien-ligne" href="${urlJoueur('nba', esc(r.slug))}">${photo('nba', r, 'p40')}<span><b>${esc(r.name)}</b><small>${affiche(r)} · ${heureSoir(r.start_utc)}</small><span class="court">${sens(r, 'span')}${prix}</span></span></a></th>
<td class="large">${sens(r, 'span')}${prix}</td><td class="n large">${fr1f(r.proj)}</td><td class="n large"><span class="forme-t">${mini(r)}${r.l10}/${r.n10}</span></td><td class="n"><span class="fort">${Math.round(r.p * 100)} %</span></td></tr>`;

// Résultat de la vérification de 22 h 30 (lib/maj.js) ; rien tant qu'elle n'a pas eu lieu
const verifiees = (une) => {
  const v = une.filter((r) => r.maj_at), n = v.filter((r) => absence(r.inj) || majTexte(r)).length;
  return !v.length ? '' : ` Vérifiées vers 22 h 30${v.length < une.length ? ', sauf celles des matchs déjà commencés,' : ''} avec les dernières absences connues : ${n ? `${plur(n, 'ligne')} à relire. Le bilan garde les lignes d'origine` : 'rien de notable'}.`;
};

export const LEXIQUE = [
  ['Le seuil', 'La valeur, toujours en ,5, qui coupe à peu près en deux les derniers matchs du joueur. Avec un demi-point, il n\'y a jamais d\'égalité.'],
  ['Plus ou Moins', 'Le côté jugé le plus probable. « Plus de 26,5 points » est réussi à partir de 27 points.'],
  ['Le pourcentage estimé', 'La chance de réussite selon le modèle. À 64 %, une ligne reste manquée plus d\'une fois sur trois.'],
  ['La projection', 'La valeur où Plus et Moins seraient à peu près à égalité, selon le modèle.'],
];

// cote : fonction (ligne) → HTML de la meilleure cote, fournie par lib/cotes.js quand elle est branchée
export async function algoPage({ cote = () => '' } = {}) {
  const s = await soiree('nba');
  const [l, b, bil, board] = await Promise.all([lignesSoir(s.day), bilan().catch(() => null), bilans('nba').catch(() => null), nightBoard('nba', s.day).catch(() => [])]);
  const joueurs = (gid) => board.filter((r) => String(r.game_id) === gid).length;
  const etat = { publiees: 'lignes publiées', provisoires: 'lignes provisoires', aucune: 'pas de ligne publiée' }[l.statut];
  const avis = l.statut === 'provisoires' ? `<p class="note">Lignes provisoires : elles peuvent changer jusqu'à la publication, ${s.ceSoir ? 'vers 18 h' : 'le jour même vers 18 h'}, heure de Paris.</p>` : l.statut === 'publiees' ? '<p class="note">Enregistrées avant les matchs. Elles comptent dans le <a href="/fiabilite">bilan public</a>.' + verifiees(l.une) + '</p>' : '';
  const cotees = l.une.some((r) => cote(r)) ? '<p class="note">Cotes relevées une seule fois, pour information : la plus haute chez des opérateurs agréés en France, quand l\'un d\'eux propose exactement cette ligne. Elles ont pu changer depuis, et ne sont pas un conseil de pari.</p>' : '';
  const stats = [...new Set(l.autres.map((r) => r.stat))].sort((a, z) => Object.keys(TITRE_STAT).indexOf(a) - Object.keys(TITRE_STAT).indexOf(z));
  const plusNettes = l.une.length && l.autres.some((r) => r.p > Math.min(...l.une.map((x) => x.p)));
  const body = `<section class="haut"><p class="sur">${!s.day ? 'NBA' : `${s.ceSoir ? maj(dayFR(s.day)) : `Prochaine soirée : ${dayFR(s.day)}`} · ${etat}`}</p><h1>Plus ou moins NBA ce soir</h1>
<p class="chapeau">Jusqu'à 4 lignes de joueurs sont publiées vers 18 h et comptent dans le bilan. Les autres lignes calculées restent visibles, hors bilan.</p>${MAJEURS}</section>
<section class="bloc serre">${l.une.length ? `<div class="cartes">${l.une.map((r) => carteLigne(r, { titre: 'h2', cote: cote(r), pourquoi: pourquoi(r, M) })).join('')}</div>${avis}${cotees}`
    : !s.day ? vide('Pas de match NBA prévu', 'Le programme réapparaît dès que le calendrier propose des matchs.', '<a class="btn" href="/fiabilite">Voir les résultats</a>')
      : l.statut === 'provisoires' ? vide('Les lignes arrivent', 'Elles sont publiées vers 18 h, heure de Paris, quand les absences sont connues.')
        : vide('Pas de ligne publiée ce soir', 'Moins de 3 lignes remplissent les critères du modèle. C\'est rare, et c\'est voulu : mieux vaut ne rien publier.')}</section>
${l.autres.length ? `<section class="bloc"><div class="titre"><h2>Les autres lignes calculées</h2></div><p class="note">Mêmes calculs, mais hors bilan : une seule ligne par joueur, de la plus nette à la moins nette.${plusNettes ? ' Certaines dépassent les lignes publiées : celles-ci portent toutes sur des statistiques différentes, avec au moins deux « Plus » si possible, et jamais sur un match qui commence avant 18 h 20.' : ''}</p>
${stats.length > 1 ? filtres('#lignes', [['*', 'Toutes'], ...stats.map((k) => [k, TITRE_STAT[k]])]) : ''}
<table class="table"><thead><tr><th scope="col">Joueur</th><th scope="col" class="large">Ligne</th><th scope="col" class="n large">Projection</th><th scope="col" class="n large">10 derniers matchs</th><th scope="col" class="n">Estimé</th></tr></thead><tbody id="lignes">${l.autres.map((r) => rang(r, cote(r))).join('')}</tbody></table></section>` : ''}
${AD('milieu')}
${s.ms.length ? `<section class="bloc"><div class="titre"><h2>Tous les joueurs, match par match</h2></div><div class="matchs">${s.ms.map((m) => ligneMatch('nba', m, { bilans: bil, fin: joueurs(m.gid) ? plur(joueurs(m.gid), 'joueur') : '' })).join('')}</div></section>` : ''}
<section class="bloc"><h2>Comment lire une ligne</h2><dl class="lexique">${LEXIQUE.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl></section>
<section class="bloc deux-col egal" id="modele"><div class="prose"><h2>Comment le modèle calcule</h2>
<p>Le modèle estime si un joueur finira au-dessus ou en dessous de son seuil. Il s'appuie sur :</p>
<ul><li><span>ses moyennes sur 10, 20 et 40 matchs et son dernier match, comparés au seuil ;</span></li><li><span>sa réussite face à ce seuil sur 5 et 20 matchs ;</span></li><li><span>ses minutes récentes ;</span></li><li><span>ce que l'adversaire concède sur ses 15 derniers matchs ;</span></li><li><span>les coéquipiers absents : la part des points, rebonds ou passes de l'équipe qui manque ce soir, comparée à ses 12 derniers matchs.</span></li></ul>
<p>Le lieu du match et les matchs deux soirs de suite sont pris en compte, mais ne changent presque rien.</p>
<p>Il a appris sur la saison 2025-26 et le début de 2026-27, et réapprend chaque semaine. Les joueurs blessés ou incertains sont écartés, comme ceux qui jouent peu.</p>
<p>Une ligne est retenue entre ${pct(M.loPlus)} et ${pct(M.hi)}. Au-delà, les cas sont trop rares en test pour bien vérifier l'estimation.</p></div>
<div><div class="prose"><h2>Ce qu'il vaut, et ses limites</h2></div>
<dl class="chiffres deux">${b?.n >= 20 ? `<div><dt>En vrai, depuis le ${dayFR(b.depuis).split(' ').slice(1).join(' ')}</dt><dd>${pct(b.taux).replace(' %', '<i> %</i>')}<small>${b.ok} sur ${b.n}</small></dd></div>` : ''}<div><dt>En test, 4 lignes par soir</dt><dd>${pct(M.top4).replace(' %', '<i> %</i>')}<small>sur ${M.oos_days} soirs</small></dd></div><div><dt>Règle simple, même test</dt><dd>${pct(REGLE_SIMPLE).replace(' %', '<i> %</i>')}<small>le côté de sa moyenne</small></dd></div><div><dt>Toutes les lignes, en test</dt><dd>${pct(justesse).replace(' %', '<i> %</i>')}<small>sans choisir</small></dd></div></dl>
<div class="prose"><ul><li><span>Pendant le test, chaque mois a été prédit avec un modèle formé sur les mois précédents.</span></li><li><span>En test, il connaissait tous les absents. En vrai, les lignes sont publiées vers 18 h puis vérifiées vers 22 h 30 : un forfait annoncé plus tard lui échappe.</span></li><li><span>Il ignore un changement de rôle ou le scénario du match.</span></li></ul>
<p><a href="/fiabilite">Tous les résultats, ratés compris</a></p></div></div></section>`;
  return page({
    title: 'Plus ou moins NBA ce soir : les lignes de joueurs',
    description: 'Points, rebonds, passes, 3 points : une ligne par joueur NBA, le côté jugé le plus probable par notre modèle et le bilan public.',
    canonical: '/algo', nav: 'lignes', body, jsonLd: filAriane([['Lignes NBA du soir', '/algo']]),
  });
}
