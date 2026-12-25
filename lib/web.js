// Le site public : adresses, redirections, cache, en-têtes de sécurité, mesure d'audience et boîte à idées.
// functions/index.js garde les tâches planifiées et les publications sur X, puis confie toutes les autres demandes à web().
import { sql } from './jobs.js';
import { fichier } from './assets.js';
import { withAds, adsTxt, adsOn } from './ads.js';
import { ORIGIN, dateValide } from './format.js';
import { adresseIp, estRobot, filtre, sousLimite } from './acces.js';
import { recherche } from './recherche.js';
import { accueil } from './pages-accueil.js';
import { algoPage } from './pages-lignes.js';
import { resultats, historiqueCsv } from './pages-resultats.js';
import { fiche } from './pages-joueur.js';
import { joueurs, classement } from './pages-classements.js';
import { matchPage, programme } from './pages-match.js';
import { equipePage } from './pages-equipe.js';
import { nhl } from './pages-nhl.js';
import { aPropos, nouveautes, idees, mentions, confidentialite, introuvable, panne } from './pages-infos.js';
import { planDuSite } from './plan.js';

// ---------- pages ----------
// Adresses fixes. q : paramètres de l'adresse (seuls ceux de PARAMS comptent)
const PAGES = {
  '/': accueil, '/algo': () => algoPage(), '/fiabilite': () => resultats(), '/matchs-nba-ce-soir': programme, '/nhl': nhl,
  '/joueurs': (q) => joueurs(q.get('sport') === 'nhl' ? 'nhl' : 'nba', q.get('stat')), '/classement': (q) => classement(q.get('l') === 'nhl' ? 'nhl' : 'nba'),
  '/a-propos': aPropos, '/roadmap': nouveautes, '/mentions-legales': mentions, '/confidentialite': confidentialite,
};
const MOTIFS = [
  [/^\/joueur\/([a-z0-9-]{2,60})$/, ([, slug], q) => fiche('nba', slug, q.get('stat'))],
  [/^\/nhl\/joueur\/([a-z0-9-]{2,60})$/, ([, slug], q) => fiche('nhl', slug, q.get('stat'))],
  [/^\/equipe\/([a-z0-9-]{2,30})$/, ([, slug]) => equipePage('nba', slug)],
  [/^\/nhl\/equipe\/([a-z0-9-]{2,30})$/, ([, slug]) => equipePage('nhl', slug)],
  [/^\/match\/(\d{4}-\d{2}-\d{2})\/([a-z]{2,4})-([a-z]{2,4})$/, ([, jour, ext, dom]) => matchPage(jour, ext, dom)],
];
const PARAMS = ['sport', 'stat', 'l'];
const REDIRECTIONS = [[/^\/(resultats|bilan)$/, '/fiabilite'], [/^\/(defi(\/.*)?|collection|album|lignes)$/, '/algo'], [/^\/(matchs-nhl-ce-soir|nhl\/match\/.*)$/, '/nhl'], [/^\/nhl\/classement$/, '/classement?l=nhl'], [/^\/(nouveautes)$/, '/roadmap']];
const LIBRES = new Set(['/mentions-legales', '/confidentialite', '/fiabilite.csv']); // lisibles sans cookie

function rendre(path, q) {
  if (PAGES[path]) return PAGES[path](q);
  for (const [re, f] of MOTIFS) { const m = path.match(re); if (m) return f(m, q); }
  return null;
}

// Pages gardées une minute en mémoire : les demandes simultanées partagent le même calcul
const cache = new Map();
function page(path, q) {
  const cle = path + '?' + PARAMS.filter((k) => q.get(k)).map((k) => `${k}=${q.get(k).slice(0, 12)}`).join('&'), vu = cache.get(cle);
  if (vu && Date.now() - vu.t < 6e4) return vu.p;
  const p = Promise.resolve().then(() => rendre(path, q)).then((h) => h && withAds(h)).catch((e) => { cache.delete(cle); throw e; });
  cache.delete(cle); cache.set(cle, { t: Date.now(), p });
  if (cache.size > 120) cache.delete(cache.keys().next().value);
  return p;
}

// ---------- réponses ----------
const reponse = (corps, type, cacheControl, status = 200, h = {}) => new Response(corps, { status, headers: { 'content-type': type, 'cache-control': cacheControl, ...h } });
const json = (data, cacheControl = 'no-store', status = 200) => reponse(JSON.stringify(data), 'application/json; charset=utf-8', cacheControl, status);
const versUrl = (url, status = 301) => new Response(null, { status, headers: { location: url, 'cache-control': status === 301 ? 'public, max-age=3600' : 'no-store' } });
// Aucun script ni style venu d'ailleurs ; seules les photos des joueurs sont chargées chez la NBA et la NHL. Levée si la publicité est allumée (lib/ads.js).
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.nba.com https://assets.nhle.com; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
async function html(corps, { status = 200, cacheControl = 'public, max-age=300' } = {}) {
  return reponse(corps, 'text/html; charset=utf-8', cacheControl, status, corps.includes('id="itl"') || (await adsOn()) ? {} : { 'content-security-policy': CSP });
}
export function enTetes(res) {
  const h = res.headers;
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('strict-transport-security', 'max-age=31536000');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (!h.has('x-frame-options')) h.set('x-frame-options', 'SAMEORIGIN');
  return res;
}

// ---------- mesure d'audience ----------
// Un visiteur n'est compté que si son navigateur exécute le script du site (POST /pv, voir assets/app.js). Les robots déclarés sont notés à part.
// L'adresse IP n'est pas gardée : seulement une empreinte qui change chaque jour, impossible à relier d'un jour à l'autre.
let tableVues = null;
const preparer = () => (tableVues ||= (async () => {
  await sql.query(`CREATE TABLE IF NOT EXISTS page_views (id bigserial PRIMARY KEY, ts timestamptz DEFAULT now(), day date DEFAULT current_date, path text, ref text, vh text, bot boolean)`);
  await sql.query(`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS ih text, ADD COLUMN IF NOT EXISTS ua text, ADD COLUMN IF NOT EXISTS src text`);
})().catch((e) => { tableVues = null; throw e; }));
async function noter(request, { path, ref, src = null, bot }) {
  try {
    await preparer();
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${adresseIp(request)}|${new Date().toISOString().slice(0, 10)}|${process.env.CRON_SECRET || ''}`));
    const empreinte = [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    let site = null; try { site = new URL(ref).host || null; } catch { /* visite directe */ }
    if (site?.endsWith(new URL(ORIGIN).host.replace('www.', ''))) site = null;
    await sql.query(`INSERT INTO page_views (path, ref, vh, bot, ih, ua, src) VALUES ($1, $2, $3, $4, $3, $5, $6)`, [path.slice(0, 200), site, empreinte, bot, (request.headers.get('user-agent') || '').slice(0, 160), src]);
  } catch (e) { console.error('visites', String(e).slice(0, 120)); }
}
async function visite(request) {
  const ua = request.headers.get('user-agent') || '';
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 1000) || '{}'); } catch { /* message illisible : rien à compter */ }
  const path = String(b.p || ''), src = String(b.s || '').replace(/[^\w.-]/g, '').slice(0, 40) || null;
  if (path.startsWith('/') && !estRobot(ua) && request.headers.get('accept-language') && sousLimite(`pv|${adresseIp(request)}`, 20)) await noter(request, { path, ref: String(b.r || ''), src, bot: false });
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

// ---------- boîte à idées ----------
async function idee(request) {
  if (+(request.headers.get('content-length') || 0) > 20000) return json({ erreur: 'message trop long' }, 'no-store', 413);
  const f = await request.formData().catch(() => null), champ = (k) => String(f?.get(k) || '').trim();
  const texte = champ('idea'), contact = champ('contact').slice(0, 120), ip = adresseIp(request).slice(0, 64);
  if (champ('site')) return versUrl('/idees?ok=1', 303); // champ piège, rempli par les robots : rien n'est enregistré
  if (texte.length < 10 || texte.length > 500) return versUrl('/idees?err=longueur', 303);
  await sql.query(`CREATE TABLE IF NOT EXISTS ideas (id bigserial PRIMARY KEY, ts timestamptz DEFAULT now(), idea text, contact text, vh text)`);
  const [n] = await sql.query(`SELECT count(*)::int AS n FROM ideas WHERE vh = $1 AND ts > now() - interval '1 hour'`, [ip]);
  if (n.n >= 3) return versUrl('/idees?err=limite', 303);
  await sql.query(`INSERT INTO ideas (idea, contact, vh) VALUES ($1, $2, $3)`, [texte, contact || null, ip]);
  return versUrl('/idees?ok=1', 303);
}

// ---------- API publique ----------
async function picksApi(q) {
  const date = q.get('date');
  if (date && !dateValide(date)) return json({ erreur: 'date attendue : AAAA-MM-JJ' }, 'no-store', 400);
  const rows = await sql.query(
    `WITH d AS (SELECT coalesce($1::date, (SELECT max(pick_date) FROM picks)) AS day)
     SELECT p.pick_date::text AS date, p.rank, pl.name, pl.slug, t.tricode AS team, o.tricode AS opp,
            (g.home_team_id = pl.team_id) AS home, g.start_utc, p.projected, p.reason
     FROM picks p JOIN d ON p.pick_date = d.day
     JOIN players pl ON pl.id = p.player_id
     JOIN games g ON g.id = p.game_id
     LEFT JOIN teams t ON t.id = pl.team_id
     LEFT JOIN teams o ON o.id = CASE WHEN g.home_team_id = pl.team_id THEN g.away_team_id ELSE g.home_team_id END
     ORDER BY p.rank`, [date || null]);
  return json({ date: rows[0]?.date || date || null, picks: rows }, 'public, max-age=300');
}

// ---------- adresses ----------
async function repondre(request, url, admin) {
  const q = url.searchParams, methode = request.method, path = '/' + url.pathname.replace(/^\/+|\/+$/g, '');
  if (methode === 'POST' && path === '/pv') return visite(request);
  if (methode === 'POST' && path === '/idees') return sousLimite(`idee|${adresseIp(request)}`, 10) ? idee(request) : json({ erreur: 'trop de demandes' }, 'no-store', 429);
  if (methode !== 'GET' && methode !== 'HEAD') return reponse('Méthode non autorisée', 'text/plain; charset=utf-8', 'no-store', 405, { allow: 'GET, HEAD' });

  const statique = fichier(path);
  if (statique) return statique;
  if (path === '/robots.txt') return reponse(`User-agent: *\nAllow: /\nDisallow: /run\nDisallow: /api/\nSitemap: ${ORIGIN}/sitemap.xml\n`, 'text/plain; charset=utf-8', 'public, max-age=3600');
  if (path === '/sitemap.xml') return reponse(await planDuSite(), 'application/xml; charset=utf-8', 'public, max-age=3600');
  if (path === '/ads.txt') return reponse(await adsTxt(), 'text/plain; charset=utf-8', 'public, max-age=3600');
  if (path === '/api/search') return sousLimite(`rech|${adresseIp(request)}`, 90) ? json(await recherche(q.get('q')), 'public, max-age=600') : json([], 'no-store', 429);
  if (path === '/api/picks') return picksApi(q);

  // À partir d'ici, des pages : aspirateurs refusés, robots déclarés notés
  const refus = admin ? null : await filtre(request, { libre: LIBRES.has(path) });
  if (refus) return refus;
  if (!admin && estRobot(request.headers.get('user-agent'))) await noter(request, { path, ref: request.headers.get('referer') || '', bot: true });
  if (path !== url.pathname) return versUrl(path + url.search);
  const vers = REDIRECTIONS.find(([re]) => re.test(path));
  if (vers) return versUrl(vers[1]);
  if (path === '/algo' && q.has('sport')) return versUrl('/algo');
  if (path === '/fiabilite.csv') return reponse(await historiqueCsv(), 'text/csv; charset=utf-8', 'public, max-age=600', 200, { 'content-disposition': 'attachment; filename=pickdusoir-historique.csv' });
  if (path === '/idees') return html(idees(q.get('ok') ? 'ok' : q.get('err') || ''), { cacheControl: 'no-store' });
  const corps = await page(path, q);
  return corps ? html(corps) : html(introuvable(), { status: 404 });
}

export async function web(request, { admin = false } = {}) {
  const url = new URL(request.url);
  let res;
  try { res = await repondre(request, url, admin); } catch (e) {
    console.error('page', url.pathname, e);
    res = await html(panne(), { status: 503, cacheControl: 'no-store' }).catch(() => reponse('Le site rencontre une erreur. Rechargez la page dans quelques minutes.', 'text/plain; charset=utf-8', 'no-store', 503));
    res.headers.set('retry-after', '120');
  }
  return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}
// Contrôle interne (tâche « pagecheck ») : taille des pages principales
export const controle = async (adresses) => Object.fromEntries(await Promise.all(adresses.map(async (a) => { const u = new URL(a, ORIGIN); return [a, (await page(u.pathname, u.searchParams))?.length || 0]; })));
