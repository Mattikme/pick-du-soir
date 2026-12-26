// Gabarit commun à toutes les pages : en-tête, menus, recherche, pied de page, balises de partage et de référencement.
import { esc, ORIGIN } from './format.js';
import { URL_CSS, URL_JS, PRECHARGE, LOGO } from './assets.js';
import { AD } from './ads.js';

// ---------- icônes (trait de 1,75 px, 24 × 24) ----------
const TRACES = {
  soir: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z"/>',
  lignes: '<path d="M3 12h18M7 12V6M12 12v7M17 12V8"/>',
  matchs: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  joueurs: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4-6 8-6s7 1.5 8 6"/>',
  resultats: '<path d="M4 19V5M4 19h16M7 15l4-4 3 2 5-6"/>',
  classement: '<path d="M4 20v-7h5v7M9 20V6h6v14M15 20v-10h5v10M3 20h18"/>',
  loupe: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  croix: '<path d="M6 6l12 12M18 6L6 18"/>',
  telecharger: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
};
export const icone = (k) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${TRACES[k]}</svg>`;

// ---------- menus ----------
// clé, texte, adresse. En mobile, la barre du bas montre les cinq premiers.
const MENUS = {
  nba: [['soir', 'Ce soir', '/'], ['lignes', 'Lignes', '/algo'], ['matchs', 'Matchs', '/matchs-nba-ce-soir'], ['joueurs', 'Joueurs', '/joueurs'], ['resultats', 'Résultats', '/fiabilite'], ['classement', 'Classement', '/classement']],
  nhl: [['soir', 'Ce soir', '/nhl'], ['joueurs', 'Joueurs', '/joueurs?sport=nhl'], ['classement', 'Classement', '/classement?l=nhl']],
};
// Pied de page : pour ajouter une page, ajouter une ligne ici
export const PIED = [
  ['NBA', [['/', 'Ce soir'], ['/algo', 'Lignes du soir'], ['/matchs-nba-ce-soir', 'Matchs et horaires'], ['/blesses-nba-ce-soir', 'Blessés du soir'], ['/francais-nba', 'Français de la nuit'], ['/ttfl-ce-soir', 'TTFL ce soir'], ['/nba-paris-manchester', 'NBA à Paris'], ['/joueurs', 'Stats des joueurs'], ['/classement', 'Classement'], ['/fiabilite', 'Résultats']]],
  ['NHL', [['/nhl', 'Ce soir'], ['/joueurs?sport=nhl', 'Stats des joueurs'], ['/classement?l=nhl', 'Classement']]],
  ['Le site', [['/a-propos', 'À propos'], ['/roadmap', 'Nouveautés'], ['/idees', 'Proposer une idée'], ['https://x.com/PickDuSoir', 'Compte X'], ['/mentions-legales', 'Mentions légales'], ['/confidentialite', 'Confidentialité']]],
];

export const champRecherche = (id) => `<div><div class="cherche">${icone('loupe')}<label class="cache" for="${id}">Chercher un joueur</label><input id="${id}" type="search" name="q" placeholder="Chercher un joueur" autocomplete="off" spellcheck="false" enterkeyhint="search"></div><div class="trouve" aria-live="polite"></div></div>`;
const marque = `<a class="logo" href="/">${LOGO.replace('<svg ', '<svg aria-hidden="true" ')}Pick du Soir</a>`;

const entete = (nav, ligue) => {
  const lien = ([k, t, href]) => `<a href="${href}"${k === nav ? ' aria-current="page"' : ''}>${t}</a>`;
  return `<header class="entete"><div class="cadre">${marque}<nav class="menu" aria-label="Menu principal">${MENUS[ligue].map(lien).join('')}</nav>
<nav class="ligue" aria-label="Ligue"><a href="/"${ligue === 'nba' ? ' aria-current="true"' : ''}>NBA</a><a href="/nhl"${ligue === 'nhl' ? ' aria-current="true"' : ''}>NHL</a></nav>
<a class="loupe" href="/joueurs" data-recherche aria-label="Chercher un joueur">${icone('loupe')}</a></div></header>`;
};
const barre = (nav, ligue) => `<nav class="barre" aria-label="Menu">${MENUS[ligue].slice(0, 5).map(([k, t, href]) => `<a href="${href}"${k === nav ? ' aria-current="page"' : ''}>${icone(k)}${t}</a>`).join('')}</nav>`;
const pied = () => `<footer class="pied"><div class="cadre"><div class="colonnes"><div class="marque">${marque}<p>Stats et estimations sur les joueurs NBA et NHL, calculées chaque jour à partir des feuilles de match de NBA.com et NHL.com.</p></div>
${PIED.map(([titre, liens]) => `<nav aria-label="${titre}"><h2>${titre}</h2><ul>${liens.map(([href, t]) => `<li><a href="${href}"${href.startsWith('http') ? ' rel="noopener"' : ''}>${t}</a></li>`).join('')}</ul></nav>`).join('')}</div>
<div class="avis"><p>Pick du Soir publie des statistiques, pas des conseils de pari. Le site ne propose aucun pari et n'est lié à aucun opérateur de jeux, ni à la NBA, à la NHL ou à leurs équipes.</p>
<p>Les jeux d'argent sont interdits aux moins de 18 ans. Ils comportent des risques : endettement, isolement, dépendance. Pour être aidé : <a href="https://www.joueurs-info-service.fr" rel="noopener">joueurs-info-service.fr</a>, <a href="tel:0974751313">09 74 75 13 13</a> (appel non surtaxé).</p></div></div></footer>`;

// Source des chiffres, au bas de chaque page de stats (demandée par les conditions d'utilisation de NBA.com)
const SOURCES = { nba: ['NBA.com', 'https://www.nba.com/stats'], nhl: ['NHL.com', 'https://www.nhl.com/stats'] };
const source = (ligue) => `<p class="source">Statistiques : <a href="${SOURCES[ligue][1]}" rel="noopener">${SOURCES[ligue][0]}</a></p>`;

// Fil d'Ariane pour les moteurs de recherche : [[nom, adresse], …], sans l'accueil
export const filAriane = (etapes) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: etapes.map(([name, url], k) => ({ '@type': 'ListItem', position: k + 1, name, item: ORIGIN + url })) });

// Espaces insécables françaises (« 64 % », « plus ou moins ? », « 18 h », « ce soir ») dans le texte des pages, sans toucher aux balises, styles et scripts
const typo = (html) => html.split(/(<(?:style|script|textarea)\b[\s\S]*?<\/(?:style|script|textarea)>|<[^>]+>)/).map((s, k) => (k % 2 ? s : s.replace(/ ([?!:;%»€])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (?=h\b)/g, '$1\u00a0').replace(/\b(ce|du) soir\b/g, '$1\u00a0soir').replace(/\b3 points/g, '3\u00a0points'))).join('');

// title : 55 caractères environ ; description : 155 environ ; canonical : adresse de la page (« /algo ») ; nav : clé du menu ;
// ligue : nba ou nhl ; jsonLd : un objet ou une liste ; image : aperçu de partage 1200 × 630 ; noindex : page hors moteurs
export function page({ title, description = '', canonical, body, nav = '', ligue = 'nba', jsonLd = null, image = '/og.png', noindex = false }) {
  const url = canonical ? (canonical.startsWith('http') ? canonical : ORIGIN + canonical) : null;
  const ld = [jsonLd].flat().filter(Boolean).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('');
  const photos = ligue === 'nhl' ? 'https://assets.nhle.com' : 'https://cdn.nba.com';
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}${url && !noindex ? `<link rel="canonical" href="${esc(url)}">` : ''}
<meta property="og:title" content="${esc(title)}">${description ? `<meta property="og:description" content="${esc(description)}">` : ''}<meta property="og:type" content="website"><meta property="og:site_name" content="Pick du Soir"><meta property="og:locale" content="fr_FR">${url ? `<meta property="og:url" content="${esc(url)}">` : ''}<meta property="og:image" content="${esc(image.startsWith('http') ? image : ORIGIN + image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@PickDuSoir">
<meta name="google-site-verification" content="x6lRJ8aaqzgtqy3nTJFK8rxPwiUmxUb0ONiXjDtpr40"><meta name="theme-color" content="#0B0F17">
${PRECHARGE.map((p) => `<link rel="preload" href="${p}" as="font" type="font/woff2" crossorigin>`).join('')}<link rel="stylesheet" href="${URL_CSS}"><link rel="preconnect" href="${photos}">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<script src="${URL_JS}" defer></script>${ld}</head>
<body><a class="evite" href="#contenu">Aller au contenu</a>
${entete(nav, ligue)}
<main class="cadre" id="contenu">${AD('haut')}${typo(body + (nav ? source(ligue) : ''))}</main>
${typo(pied())}
${barre(nav, ligue)}
<dialog class="recherche" aria-label="Chercher un joueur"><form action="/joueurs"><div class="rang">${champRecherche('q-menu')}<button class="ferme" type="button" aria-label="Fermer">${icone('croix')}</button></div></form></dialog>
</body></html>`;
}
