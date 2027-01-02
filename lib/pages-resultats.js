// Page « Résultats » (/fiabilite) : le bilan public des lignes, soir par soir, ratés compris, et l'historique à télécharger.
import { sql } from './jobs.js';
import { STATS } from './trends.js';
import { won } from './lignes.js';
import { bilan, JUGEE } from './bilan.js';
import { memo } from './memo.js';
import { cotesPubliees } from './cotes.js';
import { page, filAriane } from './layout.js';
import { addDays, esc, dayFR, fr1, maj, nomStat, pct, shortDay, urlJoueur } from './format.js';
import { etat, MAJEURS, motEtat, plur, sens, triangle, vide } from './ui.js';

const depuisLe = (ymd) => dayFR(ymd).split(' ').slice(1).join(' '); // « 14 novembre »
const p100 = (x) => `${Math.round(x * 1000) / 10}%`;

// ---------- graphiques ----------
// Calendrier : une rangée par semaine, quatre carrés par soir. Un tiret : soir sans ligne ; rien : jour à venir
function calendrier(b, semaines = 8) {
  const lundi = (d) => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7)), par = new Map(b.soirs.map((s) => [s.day, s]));
  const debuts = [...new Set(b.soirs.map((s) => lundi(s.day)))].slice(0, semaines), dernier = b.soirs[0].day; // de la plus récente à la plus ancienne
  const rang = (d0) => {
    const jours = [0, 1, 2, 3, 4, 5, 6].map((k) => par.get(addDays(d0, k))), ok = jours.reduce((t, s) => t + (s?.ok || 0), 0), n = jours.reduce((t, s) => t + (s?.n || 0), 0);
    return `<tr><th scope="row">${shortDay(d0)}</th>${jours.map((s, k) => `<td>${s ? `<span class="soir" role="img" aria-label="${maj(dayFR(s.day))} : ${s.n ? `${s.ok} sur ${s.n}` : 'en attente'}">${s.rows.map((r) => `<i class="${r.etat}"></i>`).join('')}</span>` : addDays(d0, k) < dernier ? '<span class="vide-j"></span>' : ''}</td>`).join('')}<td class="tot">${n ? `${ok}<i>/${n}</i>` : ''}</td></tr>`;
  };
  return `<table class="cal"><thead><tr><th scope="col">Semaine du</th>${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => `<th scope="col" abbr="${j}"><span class="large">${j}</span><span class="court">${j[0]}</span></th>`).join('')}<th scope="col" class="tot"><span class="cache">Total</span></th></tr></thead><tbody>${debuts.map(rang).join('')}</tbody></table>
<p class="cle">${['ok', 'ko', 'na', ...(b.at ? ['at'] : [])].map((k) => `<span><i class="${k}"></i>${motEtat(k)}</span>`).join('')}</p>`;
}

// Lignes réussies face au nombre annoncé (somme des probabilités), avec l'écart que le hasard seul explique (95 %)
function cumul(b) {
  const c = b.cumul, t = (d) => Date.parse(d + 'T12:00:00Z'), t0 = t(c[0].day) - 864e5, t1 = t(c.at(-1).day), x = (d) => Math.round((t(d) - t0) / (t1 - t0) * 1000) / 10;
  const pts = c.map((p) => ({ x: x(p.day), ok: p.ok, att: p.att, e: 1.96 * Math.sqrt(p.v) })), haut = Math.max(...pts.map((p) => Math.max(p.ok, p.att + p.e)));
  const pas = [10, 20, 25, 50, 100, 200].find((k) => haut / k <= 4.2) || 500, max = Math.ceil(haut / pas) * pas, y = (v) => Math.round((1 - Math.max(0, v) / max) * 1000) / 10;
  const trait = (f) => 'M0 100' + pts.map((p) => `L${p.x} ${y(f(p))}`).join(''), bande = 'M0 100' + pts.map((p) => `L${p.x} ${y(p.att + p.e)}`).join('') + [...pts].reverse().map((p) => `L${p.x} ${y(p.att - p.e)}`).join('') + 'Z';
  const grad = Array.from({ length: max / pas + 1 }, (_, k) => k * pas), fin = pts.at(-1);
  return `<div class="legende" aria-hidden="true"><span class="k-trace">Réussies</span><span class="k1">Attendues</span><span class="k-bande">Écart normal</span></div>
<div class="courbe" role="img" aria-label="Lignes réussies depuis le ${depuisLe(c[0].day)} : ${b.ok}, pour ${Math.round(fin.att)} attendues par le modèle."><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${grad.map((v) => `<path class="grille" d="M0 ${y(v)}H100"/>`).join('')}<path class="bande" d="${bande}"/><path class="repere" fill="none" d="${trait((p) => p.att)}"/><path class="trace" d="${trait((p) => p.ok)}"/></svg>
<i class="bout" style="--y:${y(fin.ok)}%"></i>${grad.map((v) => `<span class="ord" style="--y:${y(v)}%" aria-hidden="true">${v}</span>`).join('')}</div>
<div class="courbe-abs" aria-hidden="true"><span>${shortDay(c[0].day)}</span><span>${shortDay(c.at(-1).day)}</span></div>`;
}

// Ce qui était annoncé et ce qui est arrivé, par tranche de probabilité (échelle de 40 à 100 %)
function tranches(b) {
  const pos = (v) => p100(Math.min(1, Math.max(0, (v - 0.4) / 0.6)));
  return `<div class="legende" aria-hidden="true"><span class="k-annonce">Annoncé</span><span class="k-obtenu">Obtenu</span><span class="k-marge">Marge d'incertitude</span></div>
<div class="points">${b.bandes.map((t) => `<div class="rg"><p><b>Annoncé ${pct(t.annonce)}</b><small>obtenu ${pct(t.ok / t.n)} (${t.ok}/${t.n})</small></p><div class="piste" role="img" aria-label="Annoncé : ${pct(t.annonce)}. Obtenu : ${pct(t.ok / t.n)}, entre ${pct(t.marge[0])} et ${pct(t.marge[1])} avec la marge d'incertitude."><i style="--a:${pos(t.marge[0])};--b:${p100((Math.min(1, t.marge[1]) - Math.max(0.4, t.marge[0])) / 0.6)}"></i><b style="--p:${pos(t.ok / t.n)}"></b><u style="--p:${pos(t.annonce)}"></u></div></div>`).join('')}
<div class="ech" aria-hidden="true">${[0.4, 0.6, 0.8, 1].map((v) => `<span style="--x:${pos(v)}">${pct(v)}</span>`).join('')}</div></div>`;
}

// ---------- historique ----------
// cotes : fonction (jour, joueur) → { texte, src } ou null (lib/cotes.js) ; null tant qu'aucune cote n'est enregistrée
function soiree(s, ouverte, cotes) {
  const attente = s.rows.some((r) => r.etat === 'at');
  return `<details class="soiree"${ouverte ? ' open' : ''}><summary><b>${maj(dayFR(s.day))}</b>${s.n ? `<span class="carres" aria-hidden="true">${s.rows.map((r) => etat(r.etat, false)).join('')}</span>` : ''}<em>${s.n ? `${s.ok} sur ${s.n}` : attente ? 'En attente' : 'Annulé'}</em></summary>
<ul>${s.rows.map((r) => { const c = cotes?.(s.day, r.name); return `<li>${etat(r.etat)}<b>${r.slug ? `<a href="${urlJoueur('nba', esc(r.slug))}">${esc(r.name)}</a>` : esc(r.name)}</b>${sens(r, 'span')}${c || (cotes && r.etat !== 'at') ? `<span class="cote">${c ? `Cote${c.src === 'estimee' ? ' estimée' : ''} <b>${c.texte}</b>` : 'Pas de cote'}</span>` : ''}<span class="val${JUGEE(r) ? '' : ' mot'}">${JUGEE(r) ? `${r.val}<span class="cache"> ${esc(nomStat(r.stat, r.val))}</span>` : motEtat(r.etat)}</span></li>`; }).join('')}</ul></details>`;
}

// simulation : bloc HTML (lib/cotes.js) ou ''
export async function resultats({ cotes = null, simulation = '' } = {}) {
  const b = await bilan(), entete = { title: 'Résultats de nos lignes NBA, ratés compris | Pick du Soir', description: 'Chaque ligne est enregistrée avant le match, puis comparée au résultat réel. Taux de réussite, historique soir par soir et fichier à télécharger.', canonical: '/fiabilite', nav: 'resultats', jsonLd: filAriane([['Résultats', '/fiabilite']]) };
  if (!b.n) return page({ ...entete, body: `<section class="haut"><h1>Résultats</h1></section><section class="bloc serre">${vide('Pas encore de résultat', 'Les premiers résultats arrivent le lendemain matin de la première soirée publiée.', '<a class="btn" href="/algo">Voir les lignes du soir</a>')}</section>` });
  const sept = b.soirs.filter((s) => s.n).slice(0, 7), s7 = { ok: sept.reduce((t, s) => t + s.ok, 0), n: sept.reduce((t, s) => t + s.n, 0) }, [bas, haut] = b.marge, historique = b.soirs.slice(0, 30).map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, annonce: pct(r.p) })) }));
  const kpi = (dt, k, note) => `<div><dt>${dt}</dt><dd>${k.ok}<i>/${k.n}</i>${note ? `<small>${note}</small>` : ''}</dd></div>`;
  const body = `<section class="haut"><div class="tete-bilan"><div><p class="sur">Bilan public des lignes NBA</p><h1>${b.ok} lignes réussies sur ${b.n}</h1>
<p class="chapeau">Depuis le ${depuisLe(b.depuis)}. Chaque ligne est enregistrée avant le match, puis comparée à la feuille officielle. Les lignes manquées restent affichées.</p>${MAJEURS}
<div class="taux-geant"><p class="geant">${Math.round(b.taux * 100)}<sup>%</sup></p><div class="marge"><strong>Le modèle en annonçait ${pct(b.annonce)}.</strong><span class="jauge" style="--a:${p100(bas)};--b:${p100(haut - bas)};--p:${p100(b.taux)}" aria-hidden="true"><i></i><u></u><s></s></span><span class="jauge-ech" aria-hidden="true"><span>0</span><span>50 %, pile ou face</span><span>100 %</span></span>Avec ${b.n} lignes, le vrai niveau se situe sans doute entre ${Math.round(bas * 100)} et ${Math.round(haut * 100)} %.</div></div></div>
${b.cumul.length >= 5 ? `<figure class="cumul"><figcaption><h2 class="petit">${b.ok} réussies pour ${Math.round(b.cumul.at(-1).att)} attendues</h2></figcaption>${cumul(b)}<p class="note">Attendues : le total prévu par le modèle. Écart normal : ce que le hasard suffit à expliquer, 19 fois sur 20.</p></figure>` : ''}</div></section>
<section class="bloc serre"><dl class="chiffres">${kpi(`${sept.length} derniers soirs`, s7, '')}${kpi(`<span class="plus">${triangle('plus')}</span>Plus`, b.plus, pct(b.plus.ok / (b.plus.n || 1)))}${kpi(`<span class="moins">${triangle('moins')}</span>Moins`, b.moins, pct(b.moins.ok / (b.moins.n || 1)))}<div><dt>Annoncé en moyenne</dt><dd>${Math.round(b.annonce * 100)}<i> %</i></dd></div><div><dt>Non jouées, hors bilan</dt><dd>${b.na}</dd></div></dl></section>
${simulation}
<section class="bloc"><div class="graphes"><figure><figcaption><h2>Soir par soir</h2><p>Un carré par ligne. La réussite varie beaucoup d'une semaine à l'autre, même quand le modèle ne change pas.</p></figcaption>${calendrier(b)}</figure>
${b.bandes.length ? `<figure><figcaption><h2>Annoncé, puis obtenu</h2><p>Si le modèle est honnête, une ligne annoncée à 70 % doit réussir environ 7 fois sur 10.</p></figcaption>${tranches(b)}</figure>` : ''}</div></section>
<section class="bloc"><div class="titre"><h2>Toutes les lignes</h2><a class="lien" href="/fiabilite.csv">Télécharger (CSV)</a></div><p class="note">Après chaque ligne, le pourcentage annoncé avant le match.</p>
<div class="historique${cotes ? ' avec-cote' : ''}">${historique.slice(0, 10).map((s, k) => soiree(s, k === 0, cotes)).join('')}
${historique.length > 10 ? `<details class="pli avant"><summary>Les ${historique.length - 10} soirs précédents</summary>${historique.slice(10).map((s) => soiree(s, false, cotes)).join('')}</details>` : ''}</div>${b.soirs.length > historique.length ? '<p class="note suite">Les soirs plus anciens sont dans le fichier CSV.</p>' : ''}</section>
<section class="bloc deux-col egal"><div class="prose"><h2>Ce qui compte</h2><p>Les lignes NBA publiées vers 18 h depuis le ${depuisLe(b.depuis)}, dès que le joueur entre en jeu, même une minute. Une ligne est réussie si le joueur finit du côté annoncé.</p>
<h3>Ce qui ne compte pas</h3><p>Les lignes non jouées (${b.na}), les autres lignes calculées du site et les ${plur(7, 'ligne')} NHL des 14 et 15 novembre (5 réussies).</p></div>
<div class="prose"><h2>À lire avec prudence</h2><p>${b.n} lignes, c'est peu. Le modèle annonçait ${pct(b.annonce)} en moyenne : l'écart avec ${pct(b.taux)} peut venir du hasard.</p>
<p>Le seuil est fixé par le site d'après les matchs passés du joueur, et seules 4 lignes au plus sont publiées, choisies parmi les plus nettes du soir. Ce taux ne dit donc rien d'une ligne prise au hasard.</p>
<details class="pli"><summary>Les anciennes séries, avant le 14 novembre</summary><p>Le site publiait alors un joueur et un palier, comme « 20 points ou plus », choisis sur sa forme récente. Résultat : 79 réussies sur 153 en NBA (52 %), 87 sur 190 en NHL (46 %). Ces séries ne sont plus suivies et ne comptent pas dans le bilan. Elles restent dans le fichier CSV.</p></details></div></section>`;
  return page({ ...entete, body });
}

// ---------- fichier CSV ----------
// Anciennes séries et lignes NHL, publiées sur X jusqu'au 15 novembre 2026 (tables x_cards et x_posts), comparées aux feuilles de match
const COL_NHL = { g: 'goals', a: 'assists', p: 'points', sog: 'sog' };
async function anciennes() {
  const cartes = await sql.query(`SELECT league, day::text AS day, jsonb_agg(e) AS picks FROM x_cards, jsonb_array_elements(picks) e WHERE day < current_date GROUP BY league, day`).catch(() => []);
  const vus = new Set(cartes.map((c) => c.league + c.day));
  const posts = (await sql.query(`SELECT league, day::text AS day, picks FROM x_posts WHERE picks IS NOT NULL AND slot IS NOT NULL AND day < current_date`).catch(() => [])).filter((p) => !vus.has(p.league + p.day));
  const deja = new Set(), picks = [...cartes, ...posts].flatMap((p) => p.picks.map((k) => ({ ...k, league: p.league, day: p.day })))
    .filter((k) => !(k.league === 'nba' && k.side) && ![k.league, k.day, k.pid, k.stat, k.thr].join().includes('undefined') && !deja.has([k.day, k.pid, k.stat, k.thr].join()) && deja.add([k.day, k.pid, k.stat, k.thr].join()));
  const lire = async (lg) => {
    const p = picks.filter((k) => k.league === lg); if (!p.length) return [];
    const rows = lg === 'nba'
      ? await sql.query(`SELECT pg.game_id::text AS gid, pg.player_id AS pid, pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk FROM player_games pg JOIN unnest($1::text[], $2::int[]) AS k(gid, pid) ON pg.game_id = k.gid AND pg.player_id = k.pid WHERE pg.minutes > 0`, [p.map((k) => String(k.gid)), p.map((k) => +k.pid)])
      : await sql.query(`SELECT pg.game_id::text AS gid, pg.player_id AS pid, pg.goals, pg.assists, pg.points, pg.sog FROM nhl_player_games pg JOIN unnest($1::text[], $2::int[]) AS k(gid, pid) ON pg.game_id::text = k.gid AND pg.player_id = k.pid WHERE pg.toi > 0`, [p.map((k) => String(k.gid)), p.map((k) => +k.pid)]);
    const par = new Map(rows.map((g) => [`${g.gid}-${g.pid}`, g]));
    return p.map((k) => { const g = par.get(`${k.gid}-${k.pid}`), val = !g ? null : lg === 'nba' ? STATS[k.stat].val(g) : +g[COL_NHL[k.stat]]; return { ...k, val, etat: val == null ? 'na' : won(k.side, val, k.thr) ? 'ok' : 'ko' }; });
  };
  return (await Promise.all([lire('nba'), lire('nhl')])).flat();
}
const NOMS = { pts: 'points', reb: 'rebonds', ast: 'passes', tpm: 'paniers à 3 points', stl: 'interceptions', blk: 'contres', pra: 'points + rebonds + passes', pr: 'points + rebonds', pa: 'points + passes', ra: 'rebonds + passes', g: 'buts', a: 'passes', p: 'points', sog: 'tirs cadrés' };
// Point-virgule, virgule décimale et marque d'encodage : le fichier s'ouvre directement dans un tableur en français
export const historiqueCsv = memo(10, async () => {
  const [b, a, cotes] = await Promise.all([bilan(), anciennes().catch(() => []), cotesPubliees()]), n = (x) => String(x ?? '').replace('.', ','), txt = (s) => `"${String(s).replace(/"/g, '""').replace(/^([=+\-@])/, '\'$1')}"`;
  const lignes = [...b.rows.map((r) => ({ day: r.day, league: 'nba', name: r.name, stat: r.stat, thr: r.line, side: r.side, p: r.p, etat: r.etat, val: r.val, bilan: 'oui', cote: cotes?.(r.day, r.name) })), ...a.map((r) => ({ ...r, p: null, bilan: 'non' }))].sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
  return '\ufeff' + ['date;ligue;joueur;statistique;sens;seuil;probabilité estimée (%);résultat;valeur;dans le bilan;meilleure cote;opérateur;cote relevée', ...lignes.map((r) => [r.day, r.league.toUpperCase(), txt(r.name), txt(NOMS[r.stat] || r.stat), r.side === 'moins' ? 'Moins de' : r.side ? 'Plus de' : 'Au moins', n(r.thr), r.p == null ? '' : n(fr1(r.p * 100)), motEtat(r.etat).toLowerCase(), n(r.val), r.bilan, r.cote?.texte ?? '', r.cote?.book ?? '', !r.cote ? '' : { estimee: 'non, estimée', historique: 'après coup' }[r.cote.src] || 'le soir même'].join(';'))].join('\r\n') + '\r\n';
});
