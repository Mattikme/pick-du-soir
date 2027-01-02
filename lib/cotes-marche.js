// Ce que proposaient les opérateurs agréés en France sur un joueur, relu après le match dans l'historique d'OddsPapi : la cote de la ligne exacte s'il y en avait une,
// sinon une cote estimée à partir de leurs vraies cotes sur le même joueur, la même stat, au même moment.
// Aucun accès à la base ici : ce module sert aux soirs passés (etude/cotes.mjs) et, chaque matin, aux lignes de la veille (lib/cotes-lendemain.js).

// Nom chez OddsPapi → nom affiché, 3 par appel au plus. Betclic n'y est pas
const OPERATEURS = [{ 'winamax.fr': 'Winamax', 'unibet.fr': 'Unibet', pmu: 'PMU' }, { 'bet365.fr': 'bet365', 'bwin.fr': 'bwin', 'netbet.fr': 'NetBet' }];
// « Plus de 20,5 points » et « 21+ points » sont le même pari sous deux formes : on lit les deux
const MARCHES = { pts: 'points', reb: 'rebounds', ast: 'assists', tpm: '3pointers', pra: 'ptsassreb', pr: 'ptsreb', pa: 'ptsass', ra: 'assreb' };
const TOURNOIS = [132, 40401]; // NBA, et la finale de la NBA Cup, rangée à part
const PASSAGE = 10 * 6e4; // un passage toutes les 10 minutes, comme le relevé en direct de Paris Hub

// ---------- appels ----------
const dort = (ms) => new Promise((r) => setTimeout(r, ms));
// → lire(chemin, params). Un appel toutes les 3 s au plus. La clé ne sort jamais : ni dans une erreur, ni dans le nom du fichier gardé. garde : { lire(nom), ecrire(nom, texte) } ou rien
export function clientOddsPapi(cle, { garde = null, pause = 3200, reprise = 5000 } = {}) {
  let dernier = 0;
  return async function lire(chemin, params) {
    const u = new URL('https://api.oddspapi.io/v4' + chemin); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const nom = u.pathname + u.search, vu = garde?.lire(nom);
    if (vu) return JSON.parse(vu);
    for (let essai = 0; ; essai++) {
      await dort(Math.max(0, dernier + pause - Date.now())); dernier = Date.now();
      const avecCle = new URL(u); avecCle.searchParams.set('apiKey', cle);
      const r = await fetch(avecCle, { signal: AbortSignal.timeout(90000) }).catch(() => null), t = r ? await r.text().catch(() => null) : null;
      if (r?.status === 404) { garde?.ecrire(nom, '{}'); return {}; } // rien pour ces opérateurs
      if (r?.ok && t != null) { const j = JSON.parse(t); garde?.ecrire(nom, t); return j; }
      if (essai >= 2 || (r && r.status < 500 && r.status !== 429)) throw new Error(`OddsPapi ${u.pathname} : ${r ? `HTTP ${r.status} ${String(t).slice(0, 200).replaceAll(cle, '***')}` : 'pas de réponse'}`);
      await dort(reprise);
    }
  };
}

// ---------- correspondances ----------
// « Jokic, Nikola » et « Nikola Jokić » : prénom puis nom, sans accents, points ni suffixe (Jr., III)
export const mots = (n) => { const [nom, prenom] = String(n).split(','); return (prenom ? `${prenom} ${nom}` : nom).normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/ø/g, 'o').split(/[^a-z0-9]+/).filter((x) => x && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(x)); };
const cle = (nom) => mots(nom).sort().join(' ');
export function trouverJoueur(nom, effectif, ligue) {
  const m = mots(nom), seul = (a) => (new Set(a.map((p) => p.playerId)).size === 1 ? a[0] : null);
  return seul(ligue.filter((p) => cle(p.playerName) === cle(nom))) // sinon, même nom et prénom abrégé, s'il n'y en a qu'un dans le match : Alex / Alexandre Sarr, mais pas Jaylin / Jalen Williams
    ?? seul(effectif.filter((p) => { const w = mots(p.playerName); return w.at(-1) === m.at(-1) && (w[0].startsWith(m[0]) || m[0].startsWith(w[0])); }));
}

// Marchés d'OddsPapi → « marché|issue » : { stat, side, thr }. « 21+ » devient « plus de 20,5 »
export function lexique(marches) {
  const m = new Map();
  for (const x of marches) {
    if (x.sportId !== 11 || !x.playerProp || x.period !== 'result') continue;
    for (const [stat, nom] of Object.entries(MARCHES)) for (const o of x.outcomes) {
      if (x.marketType === `playertotals-${nom}` && /^(Over|Under)$/.test(o.outcomeName)) m.set(`${x.marketId}|${o.outcomeId}`, { stat, side: o.outcomeName === 'Under' ? 'moins' : 'plus', thr: Number(x.handicap) });
      if (x.marketType === `players-${nom}` && /^\d+\+$/.test(o.outcomeName)) m.set(`${x.marketId}|${o.outcomeId}`, { stat, side: 'plus', thr: parseInt(o.outcomeName, 10) - 0.5 });
    }
  }
  return m;
}

// ---------- lecture des cotes ----------
// Réponse de /historical-odds pour un joueur → ses cotes sur une stat : [{ book, side, thr, suite: [[date, cote, active], …] }], chaque suite dans l'ordre du temps
export function cotesDuJoueur(reponse, sens, playerId, stat) {
  const out = [];
  for (const [slug, book] of OPERATEURS.flatMap((g) => Object.entries(g))) for (const [marche, x] of Object.entries(reponse.bookmakers?.[slug]?.markets || {})) for (const [issue, y] of Object.entries(x.outcomes || {})) {
    const s = sens.get(`${marche}|${issue}`), suite = y.players?.[playerId];
    if (s?.stat === stat && suite?.length) out.push({ book, side: s.side, thr: s.thr, suite: suite.map((e) => [Date.parse(e.createdAt), e.price, e.active]).sort((a, b) => a[0] - b[0]) });
  }
  return out;
}

// Cote en vigueur à l'instant t : une entrée vaut jusqu'à la suivante ; 0 si l'opérateur ne propose pas ou plus le pari
const coteA = (suite, t) => { let e = null; for (const x of suite) { if (x[0] > t) break; e = x; } return e?.[2] && e[1] > 1 ? e[1] : 0; };
// Offres en vigueur à l'instant t : [{ book, side, thr, cote }], la plus haute quand un opérateur propose le même pari sous deux formes
export function offresA(cotes, t) {
  const m = new Map();
  for (const { book, side, thr, suite } of cotes) { const cote = coteA(suite, t), k = `${book}|${side}|${thr}`; if (cote && !(m.get(k)?.cote >= cote)) m.set(k, { book, side, thr, cote }); }
  return [...m.values()];
}

// ---------- estimation ----------
// Ce que l'opérateur garde sur un pari à deux côtés : 1/plus + 1/moins − 1. Mesuré en novembre et décembre 2026 sur des marchés de joueurs NBA ; ne change pas quand la ligne est déséquilibrée.
// Sert quand il n'affiche pas les deux côtés pour ce joueur ce soir-là.
const MARGE = { PMU: 0.25, Unibet: 0.17, Winamax: 0.16, bet365: 0.145 };
const ECART_MAX = 6; // deux seuils plus éloignés que ça ne disent plus rien de ce qui se passe entre eux

// 1/cote de « Plus de L » chez un opérateur : lue si le seuil existe, sinon en ligne droite entre les deux seuils voisins ; null hors de l'échelle
function inversePlus(echelle, L) {
  const lu = echelle.find((x) => x.thr === L), bas = echelle.findLast((x) => x.thr < L), haut = echelle.find((x) => x.thr > L);
  if (lu) return 1 / lu.cote;
  return bas && haut && haut.thr - bas.thr <= ECART_MAX ? 1 / bas.cote + (1 / haut.cote - 1 / bas.cote) * (L - bas.thr) / (haut.thr - bas.thr) : null;
}

// offres : sortie d'offresA → la cote estimée de la ligne, ou null. Chaque opérateur donne la sienne, à partir de ses seules cotes :
//   Plus : sur son échelle de « Plus », entre les deux seuils voisins ;
//   Moins : de son « Plus » au même seuil, parce que 1/plus + 1/moins vaut toujours 1 + sa marge.
// On garde la moyenne, pas la plus haute : comparée à de vraies cotes, c'est elle qui se trompe le moins (la plus haute les dépasse).
export function estimer(offres, { side, thr }) {
  const L = Number(thr), out = [];
  for (const [book, o] of Map.groupBy(offres, (x) => x.book)) {
    const plus = o.filter((x) => x.side === 'plus').sort((a, b) => a.thr - b.thr), p = inversePlus(plus, L);
    if (p == null) continue;
    if (side === 'plus') { out.push(1 / p); continue; }
    const marges = o.filter((x) => x.side === 'moins').flatMap((x) => { const q = plus.find((y) => y.thr === x.thr); return q ? [1 / x.cote + 1 / q.cote - 1] : []; });
    const m = marges.length ? marges.reduce((a, b) => a + b, 0) / marges.length : MARGE[book];
    if (m != null) out.push(Math.max(1, 1 / (1 + m - p))); // « Plus » très improbable : le « Moins » ne rapporterait presque rien
  }
  return out.length ? out.reduce((a, b) => a + b, 0) / out.length : null;
}

// ---------- recherche ----------
// Un passage toutes les 10 min de la publication au match. Cote exacte : le premier passage qui la trouve, la plus haute ; elle passe avant toute estimation. Sinon : le premier passage où une estimation est possible.
export function coteOuEstimation(cotes, ligne, publiee, debut) {
  const L = Number(ligne.thr), passages = []; for (let t = publiee + PASSAGE / 2; t < debut; t += PASSAGE) passages.push(t);
  const exactes = cotes.filter((x) => x.side === ligne.side && x.thr === L);
  for (const t of passages) { const [o] = offresA(exactes, t).sort((a, b) => b.cote - a.cote); if (o) return { exacte: { cote: o.cote, book: o.book, le: new Date(t).toISOString() } }; }
  for (const t of passages) { const cote = Math.round(estimer(offresA(cotes, t), ligne) * 100) / 100; if (cote > 1) return { estimee: { cote, le: new Date(t).toISOString() } }; }
  return { manque: 'aucune cote assez proche' };
}

// Matchs terminés, marchés et effectifs d'OddsPapi, entre deux soirs : 4 requêtes du quota
export async function reference(lire, du, au) {
  const to = new Date(Date.parse(au) + 2 * 864e5).toISOString().slice(0, 10), matchs = [];
  for (const tournamentId of TOURNOIS) matchs.push(...Object.values(await lire('/fixtures', { tournamentId, from: du, to, statusId: 2 })));
  const sens = lexique(Object.values(await lire('/markets', { sportId: 11 }))), equipes = (await lire('/players', { sportId: 11 })).participants || {}, effectif = (id) => equipes[id]?.players || [];
  return { matchs, sens, effectif, ligue: [...new Set(matchs.flatMap((m) => [m.participant1Id, m.participant2Id]))].flatMap(effectif) };
}

const joue = (nom, surnom) => ` ${nom}`.toLowerCase().endsWith(` ${surnom}`.toLowerCase()); // « Hornets » n'est pas « Nets »
// ligne : { name, stat, thr, side, publiee, debut, dom, ext } → { exacte } | { estimee } | { manque }, avec joueur, le nom reconnu chez OddsPapi, et cotes, tout ce qui a été lu
export async function chercherCote(lire, { matchs, sens, effectif, ligue }, ligne) {
  const debut = Date.parse(ligne.debut), publiee = Date.parse(ligne.publiee);
  const m = matchs.filter((x) => Math.abs(Date.parse(x.startTime) - debut) < 12 * 36e5 && [ligne.dom, ligne.ext].every((e) => joue(x.participant1Name, e) || joue(x.participant2Name, e)));
  if (m.length !== 1) return { manque: 'match introuvable' };
  const j = trouverJoueur(ligne.name, [...effectif(m[0].participant1Id), ...effectif(m[0].participant2Id)], ligue);
  if (!j) return { manque: 'joueur introuvable' };
  const cotes = [];
  for (const groupe of OPERATEURS) cotes.push(...cotesDuJoueur(await lire('/historical-odds', { fixtureId: m[0].fixtureId, bookmakers: Object.keys(groupe).join(','), playerId: j.playerId }), sens, j.playerId, ligne.stat));
  return { joueur: j.playerName, cotes, ...coteOuEstimation(cotes, ligne, publiee, debut) };
}
