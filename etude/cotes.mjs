// Retrouve après coup la cote des lignes publiées avant le relevé de Paris Hub, dans l'historique d'OddsPapi, et écrit lib/cotes-historique.js
// DATABASE_URL=... ODDSPAPI_KEY=... node etude/cotes.mjs 2026-11-14 2026-12-24
// Compte gratuit : 4 requêtes sur les 250 du mois (l'historique ne compte pas), un appel toutes les 3 s, environ 25 min. Reprise possible : réponses gardées dans etude/data/cotes/.
//
// Méthode, la même que le relevé en direct : la ligne exacte seulement (match, joueur, stat, demi-point, côté), chez les opérateurs agréés par l'ANJ ;
// un passage toutes les 10 min à partir de la publication, jusqu'au match ; le premier passage qui trouve une cote donne la plus haute.
import fs from 'fs';
import crypto from 'crypto';
import { pathToFileURL } from 'url';
import { createSql } from '../lib/db.js';

const OPERATEURS = [{ 'winamax.fr': 'Winamax', 'unibet.fr': 'Unibet', pmu: 'PMU' }, { 'bet365.fr': 'bet365', 'bwin.fr': 'bwin', 'netbet.fr': 'NetBet' }]; // 3 par appel au plus ; Betclic n'y est pas
// « Plus de 20,5 points » et « 21+ points » sont le même pari sous deux formes : on lit les deux
const MARCHES = { pts: 'points', reb: 'rebounds', ast: 'assists', tpm: '3pointers', pra: 'ptsassreb', pr: 'ptsreb', pa: 'ptsass', ra: 'assreb' };
const TOURNOIS = [132, 40401]; // NBA, et la finale de la NBA Cup, rangée à part
const PASSAGE = 10 * 6e4;

// series : { opérateur: [[date, cote, active], …] } dans l'ordre du temps ; une entrée vaut jusqu'à la suivante
export function coteALaPublication(series, publiee, debut) {
  const a = (s, t) => { let e = null; for (const x of s) { if (x[0] > t) break; e = x; } return e?.[2] && e[1] > 1 ? e[1] : 0; };
  for (let t = publiee + PASSAGE / 2; t < debut; t += PASSAGE) {
    const [haut] = Object.entries(series).map(([book, s]) => [a(s, t), book.split('|')[0]]).sort((x, y) => y[0] - x[0]);
    if (haut?.[0]) return { cote: haut[0], book: haut[1], le: t };
  }
  return null;
}

// « Jokic, Nikola » et « Nikola Jokić » : prénom puis nom, sans accents, points ni suffixe (Jr., III)
export const mots = (n) => { const [nom, prenom] = String(n).split(','); return (prenom ? `${prenom} ${nom}` : nom).normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/ø/g, 'o').split(/[^a-z0-9]+/).filter((x) => x && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(x)); };
const cle = (nom) => mots(nom).sort().join(' ');
export function trouverJoueur(nom, effectif, ligue) {
  const m = mots(nom), seul = (a) => (new Set(a.map((p) => p.playerId)).size === 1 ? a[0] : null);
  return seul(ligue.filter((p) => cle(p.playerName) === cle(nom))) // sinon, même nom et prénom abrégé, s'il n'y en a qu'un dans le match : Alex / Alexandre Sarr, mais pas Jaylin / Jalen Williams
    ?? seul(effectif.filter((p) => { const w = mots(p.playerName); return w.at(-1) === m.at(-1) && (w[0].startsWith(m[0]) || m[0].startsWith(w[0])); }));
}

// Les paris qui disent exactement la même chose que la ligne : « Plus de 20,5 » et « 21+ »
export function parisDe({ stat, thr, side }, marches) {
  const L = Number(thr), formes = [[`playertotals-${MARCHES[stat]}`, L, side === 'moins' ? 'Under' : 'Over']];
  if (side !== 'moins') formes.push([`players-${MARCHES[stat]}`, 0, `${Math.ceil(L)}+`]);
  return formes.flatMap(([type, h, nom]) => marches.filter((x) => x.marketType === type && Number(x.handicap) === h).flatMap((x) => x.outcomes.filter((o) => o.outcomeName === nom).map((o) => ({ marche: x.marketId, issue: o.outcomeId }))));
}

// ---------- appels ----------
const DOSSIER = new URL('./data/cotes/', import.meta.url), dort = (ms) => new Promise((r) => setTimeout(r, ms));
let dernier = 0;
async function lire(chemin, params) {
  const u = new URL('https://api.oddspapi.io/v4' + chemin); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const f = new URL(crypto.createHash('sha1').update(u.pathname + u.search).digest('hex') + '.json', DOSSIER);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  for (let essai = 0; ; essai++) {
    await dort(Math.max(0, dernier + 3200 - Date.now())); dernier = Date.now();
    const avecCle = new URL(u); avecCle.searchParams.set('apiKey', process.env.ODDSPAPI_KEY);
    const r = await fetch(avecCle, { signal: AbortSignal.timeout(90000) }).catch(() => null), t = r ? await r.text() : '';
    if (r?.status === 404) { fs.writeFileSync(f, '{}'); return {}; } // rien pour ces opérateurs
    if (r?.ok) { const j = JSON.parse(t); fs.writeFileSync(f, t); return j; }
    if (essai >= 3) throw new Error(`OddsPapi ${u.pathname} : ${r ? `HTTP ${r.status} ${t.slice(0, 200).replaceAll(process.env.ODDSPAPI_KEY, '***')}` : 'pas de réponse'}`);
    await dort(5000);
  }
}

async function main(du, au) {
  fs.mkdirSync(DOSSIER, { recursive: true });
  const sql = createSql(process.env.DATABASE_URL);
  const lignes = await sql.query(`SELECT a.day::text AS day, a.pid, a.name, a.stat, a.thr, a.side, c.posted_at, g.start_utc, h.name AS dom, v.name AS ext
    FROM algo_picks a JOIN games g ON g.id = a.gid JOIN teams h ON h.id = g.home_team_id JOIN teams v ON v.id = g.away_team_id JOIN x_cards c ON c.league = a.league AND c.day = a.day AND c.key = 'algo'
    WHERE a.league = 'nba' AND a.side IS NOT NULL AND a.day BETWEEN $1 AND $2 ORDER BY a.day, a.rank`, [du, au]);
  const lendemain = new Date(Date.parse(au) + 2 * 864e5).toISOString().slice(0, 10);
  const matchs = []; for (const tournamentId of TOURNOIS) matchs.push(...Object.values(await lire('/fixtures', { tournamentId, from: du, to: lendemain, statusId: 2 })));
  const marches = Object.values(await lire('/markets', { sportId: 11 })).filter((m) => m.sportId === 11 && m.playerProp && m.period === 'result');
  const equipes = (await lire('/players', { sportId: 11 })).participants, effectif = (id) => equipes[id]?.players || [];
  const ligue = [...new Set(matchs.flatMap((m) => [m.participant1Id, m.participant2Id]))].flatMap(effectif);
  const joue = (nom, surnom) => ` ${nom}`.toLowerCase().endsWith(` ${surnom}`.toLowerCase()); // « Hornets » n'est pas « Nets »
  const out = {}, manque = [], approches = new Set();
  for (const l of lignes) {
    const debut = Date.parse(l.start_utc), publiee = Date.parse(l.posted_at);
    const m = matchs.filter((x) => Math.abs(Date.parse(x.startTime) - debut) < 12 * 36e5 && [l.dom, l.ext].every((e) => joue(x.participant1Name, e) || joue(x.participant2Name, e)));
    const j = m.length === 1 && trouverJoueur(l.name, [...effectif(m[0].participant1Id), ...effectif(m[0].participant2Id)], ligue);
    if (!j) { manque.push(`${l.day} ${l.name}`); continue; }
    if (cle(j.playerName) !== cle(l.name)) approches.add(`${l.name} = ${j.playerName}`);
    const series = {};
    for (const { marche, issue } of parisDe(l, marches)) for (const groupe of OPERATEURS) {
      const r = await lire('/historical-odds', { fixtureId: m[0].fixtureId, bookmakers: Object.keys(groupe).join(','), outcomeId: issue });
      for (const [slug, nom] of Object.entries(groupe)) {
        const s = r.bookmakers?.[slug]?.markets?.[marche]?.outcomes?.[issue]?.players?.[j.playerId];
        if (s?.length) series[`${nom}|${issue}`] = s.map((x) => [Date.parse(x.createdAt), x.price, x.active]).sort((a, b) => a[0] - b[0]);
      }
    }
    const c = coteALaPublication(series, publiee, debut);
    if (c) out[`${l.day}-${l.pid}`] = [c.cote, c.book, new Date(c.le).toISOString().slice(0, 16) + 'Z'];
  }
  fs.writeFileSync(new URL('../lib/cotes-historique.js', import.meta.url), `// Généré par etude/cotes.mjs : ne pas modifier à la main. jour-joueur → [meilleure cote, opérateur, heure du relevé]\nexport default {\n${Object.entries(out).map(([k, v]) => `  '${k}': ${JSON.stringify(v).replace(/"/g, "'")},`).join('\n')}\n};\n`);
  console.log(`${lignes.length} lignes, ${Object.keys(out).length} avec une cote. Match ou joueur introuvable : ${manque.join(', ') || 'aucun'}. Joueurs reconnus par un prénom abrégé, à vérifier : ${[...approches].join(', ') || 'aucun'}`);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main(process.argv[2], process.argv[3]);
