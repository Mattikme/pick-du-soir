// Fichiers statiques : styles, script du navigateur, polices, icônes, image d'aperçu. Tout est embarqué dans le code par build.mjs.
// Les styles, le script et les polices portent l'empreinte de leur contenu dans leur adresse : le navigateur les garde un an,
// et une nouvelle version change d'adresse toute seule.
import { createHash } from 'node:crypto';
import CSS from '../assets/app.css';
import JS from '../assets/app.js';
import titres from '../assets/polices/titres.woff2';
import titresEtendu from '../assets/polices/titres-etendu.woff2';
import texte from '../assets/polices/texte.woff2';
import texteEtendu from '../assets/polices/texte-etendu.woff2';
import favicon from '../assets/icones/favicon.ico';
import svg from '../assets/icones/icon.svg';
import apple from '../assets/icones/apple-touch-icon.png';
import icon192 from '../assets/icones/icon-192.png';
import icon512 from '../assets/icones/icon-512.png';
import og from '../assets/icones/og.png';
import partageParis from '../assets/partage/nba-paris.png';
import partageFrancais from '../assets/partage/francais-nba.png';
import partageTtfl from '../assets/partage/ttfl.png';
import partageBlesses from '../assets/partage/blesses.png';

const AN = 'public, max-age=31536000, immutable', JOUR = 'public, max-age=86400';
const FICHIERS = new Map(); // adresse → { corps, type, cache }
const empreinte = (x) => createHash('sha256').update(x).digest('hex').slice(0, 10);
const range = (nom, ext, corps, type) => { const url = `/${nom}.${empreinte(corps)}.${ext}`; FICHIERS.set(url, { corps, type, cache: AN }); return url; };

const POLICES = Object.fromEntries(Object.entries({ titres, 'titres-etendu': titresEtendu, texte, 'texte-etendu': texteEtendu }).map(([k, v]) => [k, range(`polices/${k}`, 'woff2', v, 'font/woff2')]));
export const URL_CSS = range('app', 'css', CSS.replace(/url\(["']?police:([a-z-]+)["']?\)/g, (_, k) => `url(${POLICES[k]})`), 'text/css; charset=utf-8');
export const URL_JS = range('app', 'js', JS, 'text/javascript; charset=utf-8');
export const PRECHARGE = [POLICES.titres, POLICES.texte]; // les deux polices visibles dès l'ouverture
export const LOGO = svg.trim();

const MANIFESTE = JSON.stringify({
  name: 'Pick du Soir', short_name: 'Pick du Soir', description: 'Stats NBA et NHL du soir, lignes de joueurs et résultats publics.', lang: 'fr', start_url: '/?src=appli', display: 'standalone',
  background_color: '#0B0F17', theme_color: '#0B0F17',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
});
for (const [url, corps, type] of [['/favicon.ico', favicon, 'image/x-icon'], ['/icon.svg', svg, 'image/svg+xml'], ['/apple-touch-icon.png', apple, 'image/png'], ['/icon-192.png', icon192, 'image/png'], ['/icon-512.png', icon512, 'image/png'], ['/og.png', og, 'image/png'], ['/partage/nba-paris.png', partageParis, 'image/png'], ['/partage/francais-nba.png', partageFrancais, 'image/png'], ['/partage/ttfl.png', partageTtfl, 'image/png'], ['/partage/blesses.png', partageBlesses, 'image/png'], ['/site.webmanifest', MANIFESTE, 'application/manifest+json']]) FICHIERS.set(url, { corps, type, cache: JOUR });

// Réponse pour une adresse statique, ou null si ce n'en est pas une
export function fichier(path) {
  let f = FICHIERS.get(path);
  if (!f) { // page gardée en mémoire par un navigateur avant une mise à jour : elle demande l'ancienne empreinte, on sert la version actuelle
    const m = path.match(/^\/(app|polices\/[a-z-]+)\.[0-9a-f]{10}\.(css|js|woff2)$/);
    const url = m && [...FICHIERS.keys()].find((u) => u.startsWith(`/${m[1]}.`) && u.endsWith('.' + m[2]));
    if (!url) return null;
    f = { ...FICHIERS.get(url), cache: 'public, max-age=300' };
  }
  return new Response(f.corps, { headers: { 'content-type': f.type, 'cache-control': f.cache } });
}
