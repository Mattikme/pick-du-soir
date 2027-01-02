// Meilleure cote de chaque ligne publiée, chez des opérateurs agréés en France, et simulation à mise fixe.
// Paris Hub relève les cotes toutes les 10 minutes à partir de la publication ; on recopie ici la meilleure cote du premier relevé qui trouve la ligne.
// Une cote enregistrée n'est plus jamais modifiée.
// Quand aucun opérateur ne proposait exactement la ligne, une cote estimée prend le relais après le match (lib/cotes-marche.js). Elle est rangée à part, dans algo_estimations,
// et toujours affichée comme telle. Sans cote relevée ni estimée, la ligne n'entre pas dans la simulation.
import { sql } from './jobs.js';
import { algoTables } from './algo.js';
import { bilan, JUGEE } from './bilan.js';
import { memo } from './memo.js';
import { addDays, dayFR, esc, hourFR, pct, plur, shortDay } from './format.js';
import { absence, majTexte } from './ui.js';
import HISTORIQUE, { CONTROLE, ESTIMEES } from './cotes-historique.js';

const REGISTRES = ['https://gitlab.com/Matttgic/paris-hub/-/raw/donnees/pickdusoir_cotes.json', 'https://paris-hub.vercel.app/miroir/donnees/pickdusoir_cotes.json'];
export const DEPUIS = '2026-12-25'; // premier soir relevé par Paris Hub ; avant, les cotes viennent de lib/cotes-historique.js
export const N_MIN = 30; // en dessous, un solde ne veut rien dire : on ne l'affiche pas (même seuil que Paris Hub)

// Paris sportifs agréés par l'ANJ (anj.fr/offre-de-jeu-et-marche/operateurs-agrees, lu le 25/12/2026).
// Afficher les cotes d'un opérateur non agréé est interdit : un nom absent de cette liste est ignoré.
const AGREES = new Map(Object.entries({ unibet: 'Unibet', betclic: 'Betclic', pmu: 'PMU', winamax: 'Winamax', olybet: 'OlyBet', vbet: 'Vbet', daznbet: 'DAZN Bet', circusbet: 'Circus Bet',
  bet365: 'bet365', netbet: 'NetBet', bwin: 'bwin', betsson: 'Betsson', feelingbet: 'Feelingbet', genybet: 'Genybet', pokerstars: 'PokerStars' }));
export const agree = (nom) => AGREES.get(String(nom ?? '').toLowerCase().replace(/\.fr$/, '').replace(/[^a-z0-9]/g, '')) || null;
export const plausible = (cote) => cote >= 1.01 && cote <= 20;

// Colonnes des cotes, vérifiées une fois par instance ; odds_src : 'direct' (relevée le soir même) ou 'historique' (retrouvée après coup).
// algo_estimations : cote estimée d'une ligne sans cote relevée (odds vide : cherchée sans rien trouver ; essais et vu_le servent à ne pas chercher sans fin).
// À part d'algoTables() : si elles manquent ou ne se créent pas, les lignes et le bilan continuent sans cote.
let colonnes = null;
export const cotesTables = () => (colonnes ||= (async () => {
  await algoTables();
  const [{ n }] = await sql.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'algo_picks' AND column_name IN ('odds', 'odds_book', 'odds_at', 'odds_src')`);
  if (n < 4) await sql.query(`ALTER TABLE algo_picks ADD COLUMN IF NOT EXISTS odds numeric, ADD COLUMN IF NOT EXISTS odds_book text, ADD COLUMN IF NOT EXISTS odds_at timestamptz, ADD COLUMN IF NOT EXISTS odds_src text`);
  await sql.query(`CREATE TABLE IF NOT EXISTS algo_estimations (day date, pid int, odds numeric, odds_at timestamptz, essais int NOT NULL DEFAULT 1, vu_le timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (day, pid))`);
})().catch((e) => { colonnes = null; throw e; }));

// ---------- relevé ----------
// Le registre vient d'un autre site : on n'en garde une cote que si tout se tient (nombre plausible, opérateur agréé, heure entre la publication et le match)
const simple = (v) => (Object(v) === v ? null : v); // un objet à la place d'un nombre ou d'un nom : ignoré
export function coteRetenue(entree, { publiee, debut }) {
  const p = entree?.premiere, cote = Number(simple(p?.cote)), book = agree(simple(p?.bookmaker)), le = Date.parse(simple(p?.le));
  if (!plausible(cote) || !book) return null;
  if (!(le >= new Date(publiee).getTime() - 15 * 6e4 && le < new Date(debut).getTime())) return null; // 15 min : l'heure notée est celle du début du passage
  return { cote: Math.round(cote * 1000) / 1000, book, le: new Date(le).toISOString() };
}

const objet = (x) => x && typeof x === 'object' && !Array.isArray(x);
async function lireTexte(r, max) {
  const parts = []; let n = 0;
  for await (const p of r.body) { if ((n += p.length) > max) throw new Error('fichier trop gros'); parts.push(p); } // sortir de la boucle coupe le téléchargement
  return Buffer.concat(parts).toString('utf8');
}
export async function lireRegistre() {
  let err = 'aucune adresse';
  for (const url of REGISTRES) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = JSON.parse(await lireTexte(r, 4e6));
      if (!objet(j?.lignes)) throw new Error('forme inattendue');
      return j.lignes;
    } catch (e) { err = String(e).slice(0, 120); }
  }
  throw new Error(`cotes illisibles : ${err}`);
}

// Écriture : une cote relevée ne remplace jamais une autre cote relevée ; une estimation ne se modifie plus une fois trouvée, et s'efface devant une cote relevée (voir enregistrees)
export const poserCote = (r, c, src) => sql.query(`UPDATE algo_picks SET odds = $3, odds_book = $4, odds_at = $5, odds_src = $6 WHERE day = $1 AND pid = $2 AND odds IS NULL`, [r.day, r.pid, c.cote, c.book, c.le, src]);
export const poserEstimation = (r, c) => sql.query(`INSERT INTO algo_estimations (day, pid, odds, odds_at) VALUES ($1, $2, $3, $4)
  ON CONFLICT (day, pid) DO UPDATE SET odds = EXCLUDED.odds, odds_at = EXCLUDED.odds_at, essais = algo_estimations.essais + 1, vu_le = now() WHERE algo_estimations.odds IS NULL`, [r.day, r.pid, c?.cote ?? null, c?.le ?? null]);

// Remplit les lignes sans cote : d'abord ce qui a été retrouvé après coup (lib/cotes-historique.js), puis le registre de Paris Hub
export async function importCotes() {
  await cotesTables();
  const rows = await sql.query(`SELECT a.day::text AS day, a.pid, c.posted_at, g.start_utc, e.odds IS NOT NULL AS estimee FROM algo_picks a JOIN games g ON g.id = a.gid
    JOIN x_cards c ON c.league = a.league AND c.day = a.day AND c.key = 'algo' LEFT JOIN algo_estimations e ON e.day = a.day AND e.pid = a.pid
    WHERE a.league = 'nba' AND a.side IS NOT NULL AND a.odds IS NULL`);
  const n = { historique: 0, direct: 0, estimee: 0 };
  for (const r of rows) {
    const k = `${r.day}-${r.pid}`, [cote, book, le] = HISTORIQUE[k] || [], [estimee, quand] = ESTIMEES[k] || [];
    if (plausible(cote) && agree(book)) { await poserCote(r, { cote, book, le }, 'historique'); n.historique++; }
    else if (plausible(estimee) && !r.estimee) { await poserEstimation(r, { cote: estimee, le: quand }); n.estimee++; }
  }
  const reste = rows.filter((r) => r.day >= DEPUIS), semaine = addDays(new Date().toISOString(), -7);
  if (reste.some((r) => r.day >= semaine)) { // une ligne plus ancienne n'attend plus de cote : elle ne suffit pas à interroger Paris Hub
    const lignes = await lireRegistre();
    for (const r of reste) { const c = coteRetenue(lignes[`${r.day}-${r.pid}`], { publiee: r.posted_at, debut: r.start_utc }); if (c) { await poserCote(r, c, 'direct'); n.direct++; } }
  }
  return { ...n, sans_cote: rows.length - n.historique - n.direct };
}

// ---------- lecture ----------
const enregistrees = memo(4, async () => {
  await cotesTables();
  return sql.query(`SELECT a.day::text AS day, a.pid, a.name, a.gid, a.stat, a.thr::float8 AS line, a.side, coalesce(a.odds, e.odds)::float8 AS odds, a.odds_book,
      CASE WHEN a.odds IS NULL THEN e.odds_at ELSE a.odds_at END AS odds_at, CASE WHEN a.odds IS NULL THEN 'estimee' ELSE a.odds_src END AS odds_src
    FROM algo_picks a LEFT JOIN algo_estimations e ON e.day = a.day AND e.pid = a.pid WHERE a.odds IS NOT NULL OR e.odds IS NOT NULL`);
});
// Une panne ici laisse les pages sans cote, elle ne les fait pas tomber
const publiees = () => enregistrees().catch((e) => { console.error('cotes', String(e).slice(0, 160)); return []; });
export const cotesOn = async () => (await publiees()).length > 0;
const f2 = (x) => Number(x).toFixed(2).replace('.', ',');

// Part des lignes à réussir pour finir à l'équilibre à cette cote, en pour cent arrondi : 1 ÷ cote
export const equilibre = (odds) => Math.round(100 / odds);
// « Cette cote demande 65 % de réussite pour finir à l'équilibre. Estimation : 70 %. » L'estimation est la dernière connue (vérification de 22 h 30) ;
// rien à comparer si le joueur est absent, incertain ou sans nouvelle estimation.
export function demande(odds, r) {
  const sansAvis = absence(r.inj) || (r.maj_at && r.maj_p == null), p = majTexte(r) ? r.maj_p : r.p;
  return `Cette cote demande <b>${equilibre(odds)} %</b> de réussite pour finir à l'équilibre.${sansAvis || p == null ? '' : ` Estimation : <b>${Math.round(p * 100)} %</b>.`}`;
}

// Page Lignes : fonction (ligne) → HTML, ou '' si la ligne affichée n'est pas exactement celle qui a été publiée. valeur (ligne) → la cote seule, ou null.
// Seulement des cotes relevées : avant un match, une estimation passerait pour un pari qu'on peut trouver.
export async function cotesSoir() {
  const par = new Map((await publiees()).filter((c) => c.odds_src !== 'estimee').map((c) => [[c.gid, c.pid, c.stat, c.line, c.side].join(), c]));
  const trouver = (r) => par.get([r.game_id, r.player_id, r.stat, Number(r.line), r.side].join());
  const html = (r) => {
    const c = trouver(r);
    return c ? `<span class="prix">Meilleure cote relevée à ${hourFR(c.odds_at)} : <b>${f2(c.odds)}</b> (${esc(c.odds_book)})<span class="demande">${demande(c.odds, r)}</span></span>` : '';
  };
  html.valeur = (r) => trouver(r)?.odds ?? null;
  return html;
}

// Page Résultats et fichier CSV : fonction (jour, joueur) → { texte, book, src } ou null ; null à la place de la fonction tant qu'aucune cote n'est enregistrée. src : 'direct', 'historique' ou 'estimee'.
// Un joueur a une seule ligne publiée par soir.
export async function cotesPubliees() {
  const rows = await publiees(), par = new Map(rows.map((c) => [`${c.day}|${c.name}`, c]));
  if (!rows.length) return null;
  return (day, name) => { const c = par.get(`${day}|${name}`); return c ? { texte: f2(c.odds), book: c.odds_book, src: c.odds_src } : null; };
}

// ---------- simulation ----------
// rows : { day, ok, odds, src }, lignes jouées seulement. Une unité fictive sur chaque ligne qui a une cote, relevée ou estimée : ligne réussie = cote − 1, ligne manquée = −1.
// relevees et estimees : les mêmes totaux, séparés, pour que personne ne prenne une estimation pour une vraie cote.
export function simuler(rows) {
  const avec = rows.filter((r) => plausible(r.odds)), somme = (a, f) => a.reduce((s, r) => s + f(r), 0);
  const total = (r) => ({ n: r.length, ok: r.filter((x) => x.ok).length, cotes: somme(r, (x) => x.odds), solde: somme(r, (x) => (x.ok ? x.odds - 1 : -1)) });
  const jours = [...Map.groupBy(avec, (r) => r.day)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, r]) => ({ day, ...total(r) }));
  let cumul = 0, haut = 0, baisse = 0; // plus forte baisse : du plus haut au plus bas qui suit, soir après soir
  for (const j of jours) { cumul += j.solde; j.cumul = cumul; haut = Math.max(haut, cumul); baisse = Math.max(baisse, haut - cumul); }
  return {
    n: avec.length, ok: avec.filter((r) => r.ok).length, sans: rows.length - avec.length, apresCoup: avec.filter((r) => r.src === 'historique').length,
    relevees: total(avec.filter((r) => r.src !== 'estimee')), estimees: total(avec.filter((r) => r.src === 'estimee')),
    moyenne: somme(avec, (r) => r.odds) / avec.length, basse: Math.min(...avec.map((r) => r.odds)), haute: Math.max(...avec.map((r) => r.odds)), solde: cumul, baisse, jours,
    hasard: 1.96 * Math.sqrt(somme(avec, (r) => r.odds - 1)), // à cotes justes, le solde d'une ligne a pour variance (cote − 1) : écart dû au seul hasard, 95 % des cas
  };
}

// Regroupement par semaine (lundi), de la plus ancienne à la plus récente
export const semaines = (jours) => [...Map.groupBy(jours, (j) => addDays(j.day, -((new Date(j.day + 'T12:00:00Z').getUTCDay() + 6) % 7)))]
  .map(([day, j]) => ({ day, ...Object.fromEntries(['n', 'ok', 'cotes', 'solde'].map((k) => [k, j.reduce((t, x) => t + x[k], 0)])), cumul: j.at(-1).cumul }));

const depuisLe = dayFR(DEPUIS).split(' ').slice(1).join(' '); // « 25 décembre »
const signe = (x) => (Math.abs(x) < 0.05 ? '0' : `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(1).replace('.', ',')}`), unites = (x) => (Math.abs(+x.toFixed(1)) < 2 ? 'unité' : 'unités');

function courbe(jours) {
  const t = (d) => Date.parse(d + 'T12:00:00Z'), t0 = t(jours[0].day) - 864e5, t1 = t(jours.at(-1).day), r1 = (x) => Math.round(x * 10) / 10, valeurs = [0, ...jours.map((j) => j.cumul)], bas = Math.min(...valeurs), haut = Math.max(...valeurs);
  const brut = (haut - bas || 1) / 3, dix = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 5, 10].map((k) => k * dix).find((k) => k >= brut), k0 = Math.floor(bas / pas), k1 = Math.max(Math.ceil(haut / pas), k0 + 1);
  const x = (d) => r1((t(d) - t0) / (t1 - t0) * 100), y = (v) => r1((k1 - v / pas) / (k1 - k0) * 100), grad = Array.from({ length: k1 - k0 + 1 }, (_, k) => Math.round((k0 + k) * pas * 100) / 100), fin = jours.at(-1);
  const points = jours.map((j) => [x(j.day), y(j.cumul), `${signe(j.cumul)} ${unites(j.cumul)}`, `${shortDay(j.day)} : ${j.ok} sur ${j.n}`]);
  return `<div class="courbe" role="img" aria-label="Solde fictif : 0 au départ, ${signe(fin.cumul)} ${unites(fin.cumul)} le ${dayFR(fin.day)}." data-points="${esc(JSON.stringify(points))}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${grad.map((v) => `<path class="grille${v ? '' : ' zero'}" d="M0 ${y(v)}H100"/>`).join('')}<path class="trace" d="M0 ${y(0)}${points.map(([a, b]) => `L${a} ${b}`).join('')}"/></svg>
<i class="bout" style="--y:${y(fin.cumul)}%"></i>${grad.map((v) => `<span class="ord" style="--y:${y(v)}%" aria-hidden="true">${v > 0 ? '+' : v < 0 ? '−' : ''}${String(Math.abs(v)).replace('.', ',')}</span>`).join('')}</div>
<div class="courbe-abs" aria-hidden="true"><span>${shortDay(jours[0].day)}</span><span>${shortDay(fin.day)}</span></div>`;
}

// s : résultat de simuler(). Rien avant N_MIN lignes avec une cote.
export function simulationBloc(s) {
  if (s.n < N_MIN) return '';
  const h = Math.round(s.hasard), sorte = (nom, t) => `<tr><th scope="row">${nom}</th><td class="n">${t.ok}/${t.n}</td><td class="n">${f2(t.cotes / t.n)}</td><td class="n">${signe(t.solde)}</td></tr>`, kpi = (dt, dd) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
  return `<section class="bloc" id="simulation"><h2>Simulation sans argent réel</h2>
<p class="note">Une unité fictive sur chaque ligne jouée qui a une cote${s.estimees.n ? ', relevée ou estimée' : ''}. À 1,80, une ligne réussie ajoute 0,80 et une ligne manquée retire 1.</p>
<dl class="chiffres">${kpi('Solde fictif', `${signe(s.solde)} <small>${unites(s.solde)}</small>`)}${kpi('Lignes réussies', `${s.ok}<i>/${s.n}</i> <small>${pct(s.ok / s.n)}</small>`)}${kpi('Cote moyenne', `${f2(s.moyenne)} <small>de ${f2(s.basse)} à ${f2(s.haute)}</small>`)}${kpi('Plus forte baisse', `${signe(-s.baisse)} <small>du pic au creux</small>`)}</dl>
<div class="graphes simu"><figure><figcaption><h3>Solde fictif, soir après soir</h3></figcaption>${courbe(s.jours)}</figure>
<div class="prose"><h3>Ce que vaut ce résultat</h3><p>${Math.abs(s.solde) < 1 ? 'Le calcul finit à peu près à zéro.' : s.solde > 0 ? 'Le calcul finit au-dessus de zéro.' : 'Le calcul finit en dessous de zéro.'} Sur ${s.n} lignes, la chance seule peut mener n'importe où entre −${h} et +${h} unités environ : ${Math.abs(s.solde) <= h ? 'ce résultat ne prouve donc rien' : s.solde > 0 ? 'ce résultat sort de cette marge, sans garantir la suite' : 'cette perte est trop forte pour venir de la chance'}.</p>
<p>Plus une ligne paraît sûre, plus sa cote est basse : un bon taux de réussite ne donne donc pas forcément un solde positif.</p>
<p>Ni promesse, ni conseil de pari.</p></div>
<div class="prose"><h3>D'où viennent les cotes</h3>${s.estimees.n ? `
<table class="table"><thead><tr><th scope="col">Cotes</th><th scope="col" class="n">Réussies</th><th scope="col" class="n">Cote<span class="large"> moy.</span></th><th scope="col" class="n">Solde</th></tr></thead><tbody>${sorte('Relevées', s.relevees)}${sorte('Estimées', s.estimees)}</tbody></table>` : ''}
<p>${s.estimees.n ? '<b>Relevée :</b> après' : 'Après'} la publication, le site note une seule fois la cote la plus haute, parmi des opérateurs agréés en France.${s.apresCoup ? ` Avant le ${depuisLe}, ce relevé n'existait pas : ces cotes viennent d'un historique consulté après coup, avec la même règle.` : ''}</p>
${s.estimees.n ? `<p><b>Estimée :</b> personne ne proposait exactement cette ligne. Sa cote est calculée après le match à partir des vraies cotes de ces opérateurs sur le même joueur, au même moment : les seuils voisins ou le pari inverse. Vérifié sur ${CONTROLE.lignes} lignes dont la vraie cote est connue : ${String(CONTROLE.ecart).replace('.', ',')} % d'écart en moyenne.</p>` : ''}
${s.sans ? `<p>${plur(s.sans, 'ligne jouée', 'lignes jouées')} sur ${s.n + s.sans} ${s.sans > 1 ? 'ne comptent' : 'ne compte'} pas ici, faute de cote${s.estimees.n ? 's sur ces joueurs' : ' trouvée à l\'identique'}.</p>` : ''}</div>
<details class="pli"><summary>Détail par semaine</summary><table class="table"><thead><tr><th scope="col">Semaine du</th><th scope="col" class="n">Réussies</th><th scope="col" class="n">Cote<span class="large"> moy.</span></th><th scope="col" class="n">Solde</th><th scope="col" class="n">Cumul</th></tr></thead><tbody>${semaines(s.jours).reverse().map((w) => `<tr><th scope="row">${shortDay(w.day)}</th><td class="n">${w.ok}/${w.n}</td><td class="n">${f2(w.cotes / w.n)}</td><td class="n">${signe(w.solde)}</td><td class="n">${signe(w.cumul)}</td></tr>`).join('')}</tbody></table></details></div></section>`;
}

// Bloc de la page Résultats, sur les mêmes lignes jouées que le bilan public ; '' si les cotes manquent ou ne se lisent pas
export async function simulationHtml() {
  const [b, cotes] = await Promise.all([bilan(), publiees()]), par = new Map(cotes.map((c) => [`${c.day}|${c.pid}`, c]));
  return simulationBloc(simuler(b.rows.filter(JUGEE).map((r) => { const c = par.get(`${r.day}|${r.pid}`); return { day: r.day, ok: r.etat === 'ok', odds: c?.odds, src: c?.odds_src }; })));
}
