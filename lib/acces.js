// Qui peut lire le site : clé d'administration, robots autorisés, refus des aspirateurs, contrôle JavaScript et limites de débit.
import { ORIGIN } from './format.js';

// ---------- administration ----------
// En-tête x-admin-key (ou Authorization: Bearer), ?key= encore accepté ; comparaison à temps constant
export function isAdmin(request, q) {
  const k = process.env.CRON_SECRET; if (!k) return false;
  const g = request.headers.get('x-admin-key') || (request.headers.get('authorization') || '').replace(/^Bearer /, '') || q.get('key') || '';
  if (g.length !== k.length) return false;
  let r = 0; for (let i = 0; i < k.length; i++) r |= g.charCodeAt(i) ^ k.charCodeAt(i);
  return r === 0;
}

// ---------- robots ----------
// Moteurs de recherche, assistants qui citent leurs sources, aperçus de liens et contrôle du réentraînement.
// Les robots qui aspirent les pages pour entraîner des modèles (GPTBot, ClaudeBot, CCBot…) restent refusés.
const BONS_ROBOTS = /googlebot|google-inspectiontool|google-site-verification|googleother|googleproducer|google-read-aloud|googlemessages|google-safety|google web preview|chrome-lighthouse|storebot-google|mediapartners-google|adsbot-google|bingbot|bingpreview|microsoftpreview|duckduckbot|duckassistbot|applebot|qwantbot|bravebot|seznambot|yandex|petalbot|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claude-searchbot|claude-user|mistralai-user|facebookexternalhit|facebot|meta-externalfetcher|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|cardyb|mastodon|redditbot|pinterestbot|skypeuripreview|snap url preview|pickdusoirverif/i;
const AUTOMATES = /curl|wget|python|requests|scrapy|aiohttp|httpx|go-http|okhttp|java\/|libwww|node-fetch|axios|undici|headless|phantom|selenium|playwright|puppeteer|scraper|crawler|spider|(?<!cu)bot\b/i; // « Cubot » est une marque de téléphones
export const estRobot = (ua) => !ua || BONS_ROBOTS.test(ua) || AUTOMATES.test(ua) || /crawl|slurp|preview|monitor|uptime/i.test(ua);

export const adresseIp = (request) => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();

// Vrai tant que `cle` ne dépasse pas `max` demandes par minute
const passages = new Map();
export function sousLimite(cle, max) {
  const n = Date.now(), a = (passages.get(cle) || []).filter((t) => n - t < 6e4);
  a.push(n); passages.delete(cle); passages.set(cle, a);
  if (passages.size > 5000) for (const [k, v] of passages) if (v[v.length - 1] < n - 6e4) passages.delete(k);
  return a.length <= max;
}

// ---------- contrôle JavaScript ----------
// Un vrai navigateur pose le cookie « visite » en exécutant le script de la page d'attente, puis recharge la page.
// Les aspirateurs qui imitent Chrome sans exécuter de JavaScript n'obtiennent que cette page vide.
async function jeton(jour) { // change chaque jour (UTC), celui de la veille reste valable
  const T = (globalThis.__jetons ||= {}); if (T[jour]) return T[jour];
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pds|${jour}|${process.env.CRON_SECRET || ''}`));
  return (T[jour] = [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join(''));
}
const jour = (t) => new Date(t).toISOString().slice(0, 10);
async function dejaVu(request) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)visite=([0-9a-f]{16})(?:;|$)/); if (!m) return false;
  return m[1] === (await jeton(jour(Date.now()))) || m[1] === (await jeton(jour(Date.now() - 864e5)));
}
async function pageAttente() {
  const t = [...(await jeton(jour(Date.now())))].reverse().join('');
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Pick du Soir</title>
<meta property="og:title" content="Pick du Soir : stats NBA et lignes de joueurs"><meta property="og:description" content="Chaque soir, jusqu'à 4 lignes de joueurs NBA calculées par un modèle statistique, et leur bilan public."><meta property="og:image" content="${ORIGIN}/og.png"><meta name="twitter:card" content="summary_large_image">
<style>html{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0F17;color:#B4BECD;font:16px/1.5 system-ui,sans-serif;text-align:center}p{margin:0;padding:24px;max-width:30em}</style></head>
<body><p id="m" role="status"></p><noscript><p>Pick du Soir a besoin de JavaScript pour s'afficher. Activez-le, puis rechargez la page.</p></noscript>
<script>(function(){var m=document.getElementById('m'),non=function(){m.textContent='Pick du Soir a besoin d\\u2019un cookie technique pour s\\u2019afficher. Autorisez les cookies pour ce site, puis rechargez la page.'};try{if(navigator.webdriver)return;var t='${t}'.split('').reverse().join(''),s=sessionStorage,vu=+s.getItem('essai')||0;document.cookie='visite='+t+';path=/;max-age=172800;samesite=lax'+(location.protocol==='https:'?';secure':'');if(document.cookie.indexOf('visite='+t)<0||Date.now()-vu<1e4){s.removeItem('essai');return non()}s.setItem('essai',Date.now());location.reload()}catch(e){non()}})()</script></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

const texte = (msg, status, h = {}) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...h } });
// Réponse de refus ou d'attente pour une page du site, ou null si le visiteur peut la lire. libre : page lisible sans cookie (pages légales, CSV)
export async function filtre(request, { libre = false } = {}) {
  const ua = request.headers.get('user-agent') || '', ip = adresseIp(request), bon = BONS_ROBOTS.test(ua);
  if (!bon && (!ua || !request.headers.get('accept-language') || AUTOMATES.test(ua))) return texte('Accès refusé', 403);
  if (ip && !sousLimite(`page|${ip}`, bon ? 120 : 60)) return texte('Trop de requêtes : réessayez dans une minute.', 429, { 'retry-after': '60' });
  return bon || libre || (await dejaVu(request)) ? null : pageAttente();
}
