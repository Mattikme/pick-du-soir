// Pages d'information : à propos, nouveautés, boîte à idées, mentions légales, confidentialité, page introuvable et page de panne.
// Les textes « éditeur » et « hébergeur » se complètent sans toucher au code : table site_config, clés editeur et hebergeur.
import { page, filAriane } from './layout.js';
import { esc } from './format.js';
import { etat } from './ui.js';
import { siteConfig, adsOn } from './ads.js';
import { cotesOn } from './cotes.js';

const X = '<a href="https://x.com/PickDuSoir" rel="noopener">@PickDuSoir sur X</a>';
const haut = (sur, titre, chapeau = '') => `<section class="haut etroit">${sur ? `<p class="sur">${sur}</p>` : ''}<h1>${titre}</h1>${chapeau ? `<p class="chapeau">${chapeau}</p>` : ''}</section>`;

// ---------- à propos ----------
export const aPropos = async () => page({
  title: 'À propos : la méthode et les données | Pick du Soir', description: 'Qui fait Pick du Soir, d\'où viennent les données, comment les lignes sont calculées et vérifiées, et ce que le site n\'est pas.', canonical: '/a-propos',
  jsonLd: filAriane([['À propos', '/a-propos']]),
  body: `${haut('', 'À propos', 'Pick du Soir est un site gratuit, tenu par une seule personne : Matthieu, passionné de NBA et de NHL, en France. L\'idée : annoncer quelques estimations avant les matchs, puis les vérifier en public.')}
<div class="prose etroit"><h2>Ce que vous trouverez</h2>
<ul><li><span><b>NBA.</b> <a href="/algo">Les lignes du soir</a>, <a href="/fiabilite">leur bilan</a>, <a href="/matchs-nba-ce-soir">le programme</a> et une page par match.</span></li><li><span><b>NBA et NHL.</b> La forme des joueurs, les classements, une fiche par joueur et par équipe.</span></li></ul>
<h2>Comment les lignes sont faites</h2><p>Un modèle statistique compare les derniers matchs d'un joueur à un seuil et choisit un côté, Plus ou Moins, avec une probabilité. Jusqu'à 4 lignes sont publiées vers 18 h. <a href="/algo#modele">Le modèle en détail</a></p>
<h2>Comment elles sont vérifiées</h2><p>Chaque ligne publiée est enregistrée avant le match, puis comparée à la feuille de match officielle. Rien n'est retiré : les lignes manquées restent affichées, et tout l'historique se télécharge.</p>
${await cotesOn() ? '<h2>Pourquoi des cotes</h2><p>Un taux de réussite ne dit pas tout : plus une ligne paraît sûre, plus sa cote est basse. Le site relève donc la meilleure cote des lignes publiées, quand un opérateur agréé en France propose exactement la même. Sinon, il l\'estime après le match à partir des vraies cotes du même joueur, et l\'indique. Il en tire une <a href="/fiabilite#simulation">simulation sans argent réel</a>. Il ne touche rien sur les paris et ne renvoie vers aucun opérateur.</p>\n' : ''}<h2>D'où viennent les données</h2><p>Des feuilles de match officielles de la NBA et de la NHL, relevées chaque matin. Les blessures et les compositions probables viennent de sources publiques.</p>
<h2>Ce que le site n'est pas</h2><p>Ni un site de paris, ni un service de conseil. Il n'encaisse aucune mise et n'est lié à aucun opérateur de jeux.</p>
<h2>Contact</h2><p>Une idée, une erreur ? Écrivez à ${X} ou utilisez la page <a href="/idees">Proposer une idée</a>.</p></div>`,
});

// ---------- nouveautés ----------
const NOUVEAUTES = [
  ['Janvier 2027', 'Une cote estimée quand personne ne propose la ligne', 'Près d\'une ligne sur deux restait sans cote et manquait à la simulation. Sa cote est maintenant estimée après le match, à partir des vraies cotes du même joueur chez des opérateurs agréés en France, et signalée comme telle. Le solde fictif en sort plus bas : −6,0 au lieu de −3,6 au 1er janvier.'],
  ['Décembre 2026', 'Lignes vérifiées à 22 h 30', 'Les lignes publiées vers 18 h sont recalculées avec les dernières absences connues. Si l\'estimation bouge, c\'est écrit sous la ligne. Le bilan garde la ligne d\'origine.'],
  ['Décembre 2026', 'Deuxième version du modèle', 'Il tient compte des coéquipiers absents et suit mieux la forme récente. En test sur 156 soirées, sans connaître les forfaits du jour, ses estimations sont plus justes que celles de la première version environ 2 soirs sur 3.'],
  ['Décembre 2026', 'La meilleure cote des lignes publiées', 'Relevée après la publication, quand un opérateur agréé en France propose exactement la même ligne. Les résultats en tirent une simulation sans argent réel.'],
  ['Décembre 2026', 'Nouvelle présentation du site', 'Pages plus claires et plus rapides, menu en bas de l\'écran sur téléphone, résultats soir par soir avec graphiques, raisons de chaque estimation, stats de saison sur les fiches, feuilles de match complètes.'],
  ['30 novembre 2026', 'Le bilan en page d\'accueil', 'Le total des lignes réussies s\'affiche dès l\'arrivée sur le site.'],
  ['16 novembre 2026', 'Un modèle qui réapprend chaque semaine', 'Il est contrôlé avant chaque publication. Les lignes sont réservées à la NBA ; les pages NHL gardent la forme des joueurs.'],
  ['14 novembre 2026', 'Premières lignes du soir', 'Elles remplacent les anciennes séries et le Défi du soir. Pages de match, d\'équipe et programme en heure française.'],
  ['26 octobre 2026', 'Joueurs absents écartés', 'Les compositions probables servent à retirer les joueurs absents.'],
  ['25 octobre 2026', 'Classements NBA et NHL', 'Victoires, défaites et forme sur 10 matchs.'],
];
export const nouveautes = () => page({
  title: 'Nouveautés du site | Pick du Soir', description: 'Les changements du site Pick du Soir, du plus récent au plus ancien, et les idées à l\'étude.', canonical: '/roadmap', jsonLd: filAriane([['Nouveautés', '/roadmap']]),
  body: `${haut('', 'Nouveautés', 'Les changements du site, du plus récent au plus ancien.')}
<div class="prose etroit">${NOUVEAUTES.map(([d, t, x]) => `<section class="nouveaute"><p class="date">${d}</p><h2>${esc(t)}</h2><p>${esc(x)}</p></section>`).join('')}
<h2>À l'étude, sans date</h2><ul><li><span>Comparer deux joueurs.</span></li><li><span>Être prévenu quand les lignes sont publiées.</span></li><li><span>D'autres sports, selon vos demandes.</span></li></ul>
<p><a class="btn" href="/idees">Proposer une idée</a></p></div>`,
});

// ---------- boîte à idées ----------
const MESSAGES = {
  ok: ['ok', 'Merci, votre idée est enregistrée.'],
  longueur: ['ko', 'Votre idée n\'est pas partie. Elle doit compter entre 10 et 500 caractères.'],
  limite: ['at', 'Vous avez déjà envoyé 3 idées en une heure. Celle-ci n\'est pas enregistrée : réessayez plus tard.'],
};
export function idees(etatEnvoi) {
  const m = MESSAGES[etatEnvoi];
  return page({
    title: 'Proposer une idée | Pick du Soir', description: 'Une statistique, un filtre ou une page vous manque ? Proposez une idée pour améliorer Pick du Soir.', canonical: '/idees', noindex: !!m,
    body: `${haut('', 'Proposer une idée', 'Une statistique, un filtre ou une page vous manque ? Dites-le en quelques lignes.')}
${m ? `<div class="message" role="status">${etat(m[0], false)}<p>${m[1]}</p></div>` : ''}
<form class="formulaire" method="post" action="/idees"><label for="idee">Votre idée <span>10 à 500 caractères</span><textarea id="idee" name="idea" minlength="10" maxlength="500" required></textarea></label>
<label for="contact">Votre contact <span>Facultatif : compte X ou courriel, pour une réponse</span><input id="contact" name="contact" maxlength="120" autocomplete="email"></label>
<input class="piege" name="site" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn" type="submit">Envoyer</button>
<p class="note">Votre message et votre contact sont conservés 12 mois au plus. Votre adresse IP est gardée un jour, pour limiter les abus. <a href="/confidentialite">Confidentialité</a></p></form>`,
  });
}

// ---------- pages légales ----------
const EDITEUR = 'Matthieu, particulier résidant en France (éditeur non professionnel). Contact : @PickDuSoir sur X, ou la page « Proposer une idée ».';
const HEBERGEUR = 'Databricks, Inc. (service Neon), One Sansome Street, Suite 2900, San Francisco, CA 94104, États-Unis, téléphone +1 866 330 0121. Les serveurs sont situés dans l\'Union européenne (Francfort, Allemagne). Nom de domaine : OVH SAS, 2 rue Kellermann, 59100 Roubaix, France.';

export async function mentions() {
  const cfg = await siteConfig();
  return page({
    title: 'Mentions légales | Pick du Soir', description: 'Éditeur, hébergeur et conditions d\'utilisation du site Pick du Soir.', canonical: '/mentions-legales',
    body: `${haut('', 'Mentions légales')}<div class="prose etroit">
<h2>Éditeur du site</h2><p>${esc(cfg.editeur || EDITEUR)}</p><p>Directeur de la publication : Matthieu.</p>
<h2>Hébergement</h2><p>${esc(cfg.hebergeur || HEBERGEUR)}</p>
<h2>Nature du site</h2><p>Pick du Soir publie des statistiques sportives (NBA, NHL) à titre informatif. Le site ne propose aucun pari, n'encaisse aucune mise et n'est lié à aucun opérateur de jeux. Les pourcentages et projections sont des estimations calculées à partir de matchs passés : ils ne garantissent aucun résultat et ne constituent pas un conseil de pari.${await cotesOn() ? ' Les cotes affichées sont celles d\'opérateurs agréés en France, relevées une seule fois et pour information : elles ont pu changer depuis. Une cote marquée « estimée » est un calcul du site à partir de ces cotes : aucun opérateur ne l\'a proposée.' : ''}</p>
<p>Les jeux d'argent sont interdits aux moins de 18 ans. Ils comportent des risques : endettement, isolement, dépendance. Pour être aidé : joueurs-info-service.fr, 09 74 75 13 13 (appel non surtaxé).</p>
<h2>Propriété intellectuelle</h2><p>Les noms et photos des joueurs, et les noms des équipes et des ligues, appartiennent à leurs propriétaires respectifs ; ils servent à identifier les joueurs. Pick du Soir est un site indépendant, sans lien avec la NBA, la NHL ni leurs équipes. Pour demander le retrait d'un contenu, écrivez-nous : il sera retiré rapidement.</p>
<h2>Responsabilité</h2><p>Les statistiques viennent des feuilles de match officielles et sont mises à jour automatiquement. Malgré le soin apporté, une erreur ou un retard reste possible. Chacun reste seul responsable de l'usage qu'il fait de ces informations.</p>
<p><a href="/confidentialite">Confidentialité et cookies</a></p></div>`,
  });
}

export async function confidentialite() {
  const ads = await adsOn();
  return page({
    title: 'Confidentialité et cookies | Pick du Soir', description: 'Quelles données Pick du Soir utilise, pourquoi, combien de temps, et comment refuser la mesure d\'audience.', canonical: '/confidentialite',
    body: `${haut('', 'Confidentialité et cookies', 'Le site se consulte sans compte et sans courriel. Aucune donnée n\'est vendue.')}<div class="prose etroit">
<h2 id="mesure">Mesure d'audience</h2><p>Pour savoir quelles pages sont lues, le site enregistre la page vue, le site d'où vous venez, la source inscrite dans un lien partagé (par exemple « x »), le type de navigateur et une empreinte de votre adresse IP. L'adresse elle-même n'est pas enregistrée, et l'empreinte change chaque jour : elle ne permet pas de vous suivre d'un jour à l'autre, ni d'un site à l'autre. Ces lignes sont effacées au bout de 13 mois. Aucun cookie n'est déposé pour cela.</p>
<p><button class="btn discret" type="button" data-mesure hidden>Ne plus compter mes visites</button></p><p data-mesure-etat role="status"></p>
<h2 id="cookies">Cookie technique</h2><p>Un seul cookie est déposé, « visite » : il vérifie que la page est ouverte par un vrai navigateur et non par un programme qui aspire le site. Il dure 48 heures et ne contient aucune information sur vous. Il est indispensable au fonctionnement du site, il ne demande donc pas d'accord.</p>
<h2>Photos des joueurs</h2><p>Les photos sont chargées depuis les serveurs de la NBA (cdn.nba.com) et de la NHL (assets.nhle.com), qui reçoivent donc votre adresse IP, comme pour toute image affichée par un navigateur.</p>
<h2>Boîte à idées</h2><p>Quand vous envoyez une idée, le site garde votre message et le contact que vous choisissez de laisser, 12 mois au plus. Votre adresse IP est gardée un jour, uniquement pour limiter les abus.</p>
<h2>Défi du soir</h2><p>Ce jeu est arrêté depuis le 14 novembre 2026. Les profils créés pour y jouer (pseudo, pronostics, cartes) ne sont plus utilisés ; vous pouvez demander leur suppression à tout moment.</p>
<h2 id="publicite">Publicité</h2>${ads
    ? `<p>Le site affiche des annonces Google AdSense. Avec votre accord, Google et ses partenaires peuvent déposer des cookies pour personnaliser les annonces et en mesurer l'audience ; sans accord, les annonces ne sont pas personnalisées. Votre choix vous est demandé à la première visite et reste modifiable à tout moment.</p>
<p><button class="btn discret" type="button" onclick="(window.googlefc=window.googlefc||{}).callbackQueue=googlefc.callbackQueue||[];googlefc.callbackQueue.push(function(){googlefc.showRevocationMessage()})">Modifier mes choix de cookies</button></p>
<p>En savoir plus : <a href="https://policies.google.com/technologies/partner-sites?hl=fr" rel="noopener">comment Google utilise les données des sites partenaires</a>.</p>`
    : '<p>Le site n\'affiche pas de publicité et ne dépose aucun cookie publicitaire. Si cela change, votre accord sera demandé avant tout dépôt, et cette page sera mise à jour.</p>'}
<h2>Vos droits</h2><p>Vous pouvez demander l'accès, la rectification ou la suppression des données vous concernant en écrivant à ${X} ou via la page <a href="/idees">Proposer une idée</a>. Vous pouvez aussi saisir la CNIL (<a href="https://www.cnil.fr" rel="noopener">cnil.fr</a>).</p>
<p><a href="/mentions-legales">Mentions légales</a></p></div>`,
  });
}

// ---------- erreurs ----------
const boutons = '<div class="boutons"><a class="btn" href="/">Retour à l\'accueil</a><a class="btn discret" href="/joueurs">Voir les joueurs</a></div>';
export const introuvable = () => page({ title: 'Page introuvable | Pick du Soir', noindex: true, body: `${haut('Erreur 404', 'Page introuvable', 'Cette adresse n\'existe pas ou a changé.')}${boutons}` });
export const panne = () => page({ title: 'Erreur | Pick du Soir', noindex: true, body: `${haut('Erreur 503', 'Le site rencontre une erreur', 'Elle ne vient pas de vous. Rechargez la page dans quelques minutes.')}${boutons}` });
