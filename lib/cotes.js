// Meilleure cote de chaque ligne publiée, chez des opérateurs agréés en France, et simulation à mise fixe.
// Paris Hub relève les cotes toutes les 10 minutes à partir de la publication ; on recopie ici la meilleure cote du premier relevé qui trouve la ligne.
// Une cote enregistrée n'est plus jamais modifiée. Une ligne sans cote reste sans cote et n'entre pas dans la simulation.
import { sql } from './jobs.js';
import { algoTables, settled } from './algo.js';
import HISTORIQUE from './cotes-historique.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const REGISTRES = ['https://gitlab.com/Matttgic/paris-hub/-/raw/donnees/pickdusoir_cotes.json', 'https://paris-hub.vercel.app/miroir/donnees/pickdusoir_cotes.json'];
const DEPUIS = '2026-12-25'; // premier soir relevé par Paris Hub
export const N_MIN = 30;     // en dessous, un solde ne veut rien dire : on ne l'affiche pas (même seuil que Paris Hub)

// Paris sportifs agréés par l'ANJ (anj.fr/offre-de-jeu-et-marche/operateurs-agrees, lu le 25/12/2026).
// Afficher les cotes d'un opérateur non agréé est interdit : un nom absent de cette liste est ignoré.
const AGREES = new Map(Object.entries({ unibet: 'Unibet', betclic: 'Betclic', pmu: 'PMU', winamax: 'Winamax', olybet: 'OlyBet', vbet: 'Vbet', daznbet: 'DAZN Bet', circusbet: 'Circus Bet',
  bet365: 'bet365', netbet: 'NetBet', bwin: 'bwin', betsson: 'Betsson', feelingbet: 'Feelingbet', genybet: 'Genybet', pokerstars: 'PokerStars' }));
export const agree = (nom) => AGREES.get(String(nom ?? '').toLowerCase().replace(/\.fr$/, '').replace(/[^a-z0-9]/g, '')) || null;

const plausible = (cote) => cote >= 1.01 && cote <= 20;

// ---------- relevé ----------
// Le registre vient d'un autre site : on n'en garde une cote que si tout se tient (nombre plausible, opérateur agréé, heure entre la publication et le match)
export function coteRetenue(entree, { publiee, debut }) {
  const p = entree?.premiere, cote = Number(p?.cote), book = agree(p?.bookmaker), le = Date.parse(p?.le);
  if (!plausible(cote) || !book) return null;
  if (!(le >= new Date(publiee).getTime() - 15 * 6e4 && le < new Date(debut).getTime())) return null; // 15 min : l'heure notée est celle du début du passage
  return { cote: Math.round(cote * 1000) / 1000, book, le: new Date(le).toISOString() };
}

async function lireRegistre() {
  let err = 'aucune adresse';
  for (const url of REGISTRES) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) }), t = r.ok ? await r.text() : '';
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (t.length > 4e6) throw new Error('fichier trop gros');
      const j = JSON.parse(t);
      if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('forme inattendue');
      return j.lignes && typeof j.lignes === 'object' ? j.lignes : {};
    } catch (e) { err = String(e).slice(0, 120); }
  }
  throw new Error(`cotes illisibles : ${err}`);
}

// Remplit les lignes sans cote : d'abord l'historique retrouvé après coup (lib/cotes-historique.js), puis le registre de Paris Hub
export async function importCotes() {
  await algoTables();
  const rows = await sql.query(`SELECT a.day::text AS day, a.pid, c.posted_at, g.start_utc FROM algo_picks a JOIN games g ON g.id = a.gid
    JOIN x_cards c ON c.league = a.league AND c.day = a.day AND c.key = 'algo'
    WHERE a.league = 'nba' AND a.side IS NOT NULL AND a.odds IS NULL`);
  const n = { historique: 0, direct: 0 };
  const poser = async (r, c, src) => {
    await sql.query(`UPDATE algo_picks SET odds = $3, odds_book = $4, odds_at = $5, odds_src = $6 WHERE day = $1 AND pid = $2 AND odds IS NULL`, [r.day, r.pid, c.cote, c.book, c.le, src]);
    n[src]++;
  };
  try {
    for (const r of rows) { const [cote, book, le] = HISTORIQUE[`${r.day}-${r.pid}`] || []; if (plausible(cote) && agree(book)) await poser(r, { cote, book, le }, 'historique'); }
    const reste = rows.filter((r) => r.day >= DEPUIS), semaine = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    if (reste.some((r) => r.day >= semaine)) { // une ligne plus ancienne n'attend plus de cote : elle ne suffit pas à interroger Paris Hub
      const lignes = await lireRegistre();
      for (const r of reste) { const c = coteRetenue(lignes[`${r.day}-${r.pid}`], { publiee: r.posted_at, debut: r.start_utc }); if (c) await poser(r, c, 'direct'); }
    }
  } finally { if (n.historique + n.direct) memo.clear(); }
  return { ...n, sans_cote: rows.length - n.historique - n.direct };
}

// ---------- calcul ----------
// rows : lignes jouées (settled). Une unité fictive sur chaque ligne qui a une cote : ligne réussie = cote − 1, ligne ratée = −1.
export function simuler(rows) {
  const jouees = rows.filter((r) => r.side), avec = jouees.filter((r) => r.odds >= 1.01);
  const somme = (a, f) => a.reduce((s, r) => s + f(r), 0), issue = (r) => (r.ok ? r.odds - 1 : -1);
  const parJour = new Map();
  for (const r of avec) { const j = parJour.get(r.day) || { day: r.day, n: 0, ok: 0, cotes: 0, solde: 0 }; j.n++; j.ok += r.ok ? 1 : 0; j.cotes += r.odds; j.solde += issue(r); parJour.set(r.day, j); }
  const jours = [...parJour.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  let cumul = 0, haut = 0, baisse = 0; // plus forte baisse : du plus haut au plus bas qui suit, soir après soir
  for (const j of jours) { cumul += j.solde; j.cumul = cumul; haut = Math.max(haut, cumul); baisse = Math.max(baisse, haut - cumul); }
  const ok = avec.filter((r) => r.ok).length, okTous = jouees.filter((r) => r.ok).length;
  return {
    jouees: jouees.length, reussies: okTous, equilibre: okTous ? jouees.length / okTous : null,
    n: avec.length, ok, sans: jouees.length - avec.length, apresCoup: avec.filter((r) => r.odds_src === 'historique').length,
    moyenne: avec.length ? somme(avec, (r) => r.odds) / avec.length : null, basse: Math.min(...avec.map((r) => r.odds)), haute: Math.max(...avec.map((r) => r.odds)),
    solde: cumul, baisse, jours,
    hasard: 1.96 * Math.sqrt(somme(avec, (r) => r.odds - 1)), // à cotes justes, le solde d'une ligne a pour variance (cote − 1) : écart dû au seul hasard, 95 % des cas
    fixe: (cote) => okTous * cote - jouees.length,
  };
}

// Regroupement par semaine (lundi), pour le tableau
export function semaines(jours) {
  const out = new Map();
  for (const j of jours) {
    const d = new Date(j.day + 'T12:00:00Z'), lundi = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    const s = out.get(lundi) || { day: lundi, n: 0, ok: 0, cotes: 0, solde: 0 };
    s.n += j.n; s.ok += j.ok; s.cotes += j.cotes; s.solde += j.solde; s.cumul = j.cumul; out.set(lundi, s);
  }
  return [...out.values()];
}

// ---------- lecture, gardée 10 min en mémoire ----------
const memo = new Map();
function garde(cle, f) {
  const hit = memo.get(cle);
  if (hit && Date.now() - hit.t < 10 * 6e4) return hit.p;
  const p = f().catch((e) => { memo.delete(cle); throw e; });
  memo.set(cle, { t: Date.now(), p });
  return p;
}
// Une panne de la base laisse la page sans cote, elle ne la fait pas tomber
const publiees = () => garde('publiees', async () => { await algoTables(); return sql.query(`SELECT day::text AS day, pid, name, gid, stat, thr, side, odds, odds_book, odds_at, odds_src FROM algo_picks WHERE odds IS NOT NULL`); }).catch(() => []);
export const cotesOn = async () => (await publiees()).length > 0;

// ---------- affichage ----------
const f2 = (x) => Number(x).toFixed(2).replace('.', ',');
const f1 = (x) => Math.abs(x).toFixed(1).replace('.', ',');
const signe = (x) => (Math.abs(x) < 0.05 ? '0' : (x < 0 ? '−' : '+') + f1(x));
const heure = (t) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(t)).replace(':', ' h ');
const jourFR = (ymd) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(ymd + 'T12:00:00Z'));

// Page Lignes : rend une fonction (ligne) → « Meilleure cote 1,62 · Betclic · 18 h 04 », ou '' si la ligne affichée n'est pas exactement celle qui a été publiée
export async function cotesSoir(league = 'nba') {
  const by = new Map((league === 'nba' ? await publiees() : []).map((r) => [`${r.gid}-${r.pid}-${r.stat}-${Number(r.thr)}-${r.side}`, r]));
  return (r) => {
    const c = by.get(`${r.game_id}-${r.player_id}-${r.stat}-${Number(r.line)}-${r.side}`);
    return c ? `<span class="ct">Meilleure cote <b>${f2(c.odds)}</b> · ${esc(c.odds_book)} · ${heure(c.odds_at)}</span>` : '';
  };
}

// Page Résultats : rend une fonction (jour, élément { name, stat, thr, side } ou nom du joueur) → { texte, cote, book, le, src } ou null
export async function cotesPubliees() {
  const by = new Map((await publiees()).map((r) => [`${r.day}|${r.name}`, r]));
  return (day, i) => {
    const c = by.get(`${day}|${i?.name ?? i}`);
    if (!c || (i.name && (i.side !== c.side || i.stat !== c.stat || Number(i.thr) !== Number(c.thr)))) return null; // une série du même joueur n'est pas sa ligne
    return { texte: f2(c.odds), cote: Number(c.odds), book: c.odds_book, le: c.odds_at, src: c.odds_src };
  };
}

// Courbe du solde fictif, soir après soir. Le SVG s'étire, les textes sont en HTML : lisibles sur téléphone.
function courbe(jours) {
  const t = (d) => Date.parse(d + 'T12:00:00Z'), t0 = t(jours[0].day) - 864e5, t1 = t(jours[jours.length - 1].day), pts = [{ day: null, cumul: 0, x: 0 }, ...jours.map((j) => ({ ...j, x: (t(j.day) - t0) / (t1 - t0) * 100 }))];
  let lo = Math.min(0, ...pts.map((p) => p.cumul)), hi = Math.max(0, ...pts.map((p) => p.cumul));
  const brut = (hi - lo || 1) / 3, dix = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 5, 10].map((k) => k * dix).find((k) => k >= brut);
  lo = Math.floor(lo / pas) * pas; hi = Math.ceil(hi / pas) * pas; if (lo === hi) hi = lo + pas;
  const y = (v) => (hi - v) / (hi - lo) * 100, n2 = (v) => Math.round(v * 100) / 100, grad = [];
  for (let v = lo; v <= hi + 1e-9; v += pas) grad.push(n2(v));
  const fin = pts[pts.length - 1], data = pts.slice(1).map((p) => [n2(p.x), n2(y(p.cumul)), jourFR(p.day), signe(p.cumul), `${p.ok}/${p.n}`]);
  return `<div class="sim-g" role="img" aria-label="Solde fictif cumulé, de 0 le ${jourFR(jours[0].day)} à ${signe(fin.cumul)} unités le ${jourFR(fin.day)}">
<div class="sim-y" aria-hidden="true">${grad.map((v) => `<span style="top:${n2(y(v))}%">${v > 0 ? '+' : v < 0 ? '−' : ''}${String(Math.abs(v)).replace('.', ',')}</span>`).join('')}</div>
<div class="sim-p" data-pts="${esc(JSON.stringify(data))}">${grad.map((v) => `<i class="${v === 0 ? 'z' : ''}" style="top:${n2(y(v))}%"></i>`).join('')}
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((p) => `${n2(p.x)},${n2(y(p.cumul))}`).join(' ')}"/></svg>
<b class="sim-f" style="top:${n2(y(fin.cumul))}%"></b><u class="sim-c" hidden></u><b class="sim-f sim-m" hidden></b><div class="sim-t" hidden><b></b><span></span></div></div>
<div class="sim-x" aria-hidden="true"><span>${jourFR(jours[0].day)}</span><span>${jourFR(fin.day)}</span></div></div>`;
}
const COURBE_JS = `<script>document.querySelectorAll('.sim-p').forEach(function(p){var d=JSON.parse(p.dataset.pts),c=p.querySelector('.sim-c'),m=p.querySelector('.sim-m'),t=p.querySelector('.sim-t');
function on(e){var b=p.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*100,k=d.reduce(function(a,q){return Math.abs(q[0]-x)<Math.abs(a[0]-x)?q:a});c.hidden=m.hidden=t.hidden=false;c.style.left=m.style.left=k[0]+'%';m.style.top=k[1]+'%';t.firstChild.textContent=k[3];t.lastChild.textContent=k[2]+' · '+k[4]+' réussies';var w=t.offsetWidth/2;t.style.left=Math.max(w,Math.min(b.width-w,k[0]/100*b.width))+'px'}
function off(e){if(e.pointerType!=='touch')c.hidden=m.hidden=t.hidden=true}p.addEventListener('pointermove',on);p.addEventListener('pointerdown',on);p.addEventListener('pointerleave',off)})</script>`;

const pc = (a, b) => `${Math.round(a / b * 100)} %`, pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const FIN = 'Simulation informative, sans argent réel : ni promesse, ni conseil de pari. Les résultats passés ne garantissent pas les prochains.';

// s : résultat de simuler(). Avant N_MIN lignes avec une cote : seulement la cote d'équilibre et quelques cotes fixes, perdantes comprises.
export function simulationBloc(s) {
  if (s.n < N_MIN) {
    if (!s.reussies) return '';
    const cotes = [1.3, 1.4, 1.5, 1.6];
    return `<section class="sim" id="simulation"><h2>Quelle cote faudrait-il ?</h2>
<p>Avec ${s.reussies} lignes réussies sur ${s.jouees}, une unité fictive sur chaque ligne donne un solde nul à la cote moyenne de <b>${f2(s.equilibre)}</b>. En dessous, la simulation perd.</p>
<div class="sim-tb"><table><caption>Solde fictif si toutes les lignes avaient eu la même cote</caption><thead><tr>${cotes.map((c) => `<th scope="col">${f2(c)}</th>`).join('')}</tr></thead><tbody><tr>${cotes.map((c) => `<td>${signe(s.fixe(c))}</td>`).join('')}</tr></tbody></table></div>
<p class="sim-n">Depuis le ${jourFR(DEPUIS)}, chaque ligne publiée est cherchée chez plusieurs opérateurs agréés en France : ${s.n ? `${pl(s.n, 'ligne terminée')} avec une cote` : 'aucune ligne terminée avec une cote'} pour l'instant. La simulation à cotes réelles s'affichera à partir de ${N_MIN} lignes. ${FIN}</p></section>`;
  }
  return `<section class="sim" id="simulation"><h2>Simulation à cotes réelles</h2>
<p>On compte une unité fictive par ligne publiée. La cote est la meilleure du premier relevé qui trouve la ligne, entre la publication et le match, chez plusieurs opérateurs agréés en France.</p>
<div class="sim-k"><div><span>Solde fictif</span><b>${signe(s.solde)}</b><small>${Math.abs(s.solde) < 1.95 ? 'unité' : 'unités'}, sur ${s.n} lignes</small></div>
<div><span>Cote moyenne</span><b>${f2(s.moyenne)}</b><small>de ${f2(s.basse)} à ${f2(s.haute)}</small></div>
<div><span>Lignes réussies</span><b>${pc(s.ok, s.n)}</b><small>${s.ok} sur ${s.n}</small></div>
<div><span>Plus forte baisse</span><b>${signe(-s.baisse)}</b><small>depuis un plus haut</small></div></div>
${courbe(s.jours)}
<p>Le hasard seul peut déplacer un tel solde d'environ ${Math.round(s.hasard)} unités, en plus ou en moins : ${Math.abs(s.solde) <= Math.round(s.hasard) ? 'ce résultat ne prouve donc rien pour l\'instant' : s.solde > 0 ? 'ce résultat dépasse cette marge, sans garantir la suite' : 'cette perte dépasse ce que le hasard explique'}.</p>
<details><summary>Détail par semaine</summary><div class="sim-tb"><table><thead><tr><th scope="col">Semaine du</th><th scope="col">Réussies</th><th scope="col">Cote moy.</th><th scope="col">Solde</th><th scope="col">Cumul</th></tr></thead><tbody>${semaines(s.jours).reverse().map((w) => `<tr><th scope="row">${jourFR(w.day)}</th><td>${w.ok}/${w.n}</td><td>${f2(w.cotes / w.n)}</td><td>${signe(w.solde)}</td><td>${signe(w.cumul)}</td></tr>`).join('')}</tbody></table></div></details>
<p class="sim-n">${s.sans ? `${pl(s.sans, 'ligne')} sans cote relevée ${s.sans > 1 ? 'ne sont pas comptées' : 'n\'est pas comptée'}. ` : ''}${s.apresCoup ? `${pl(s.apresCoup, 'cote')} retrouvée${s.apresCoup > 1 ? 's' : ''} après coup dans un historique, avec la même règle. ` : ''}${FIN}</p></section>${COURBE_JS}`;
}
export const simulationHtml = () => garde('simulation', async () => simulationBloc(simuler((await settled()).filter((r) => r.league === 'nba')))).catch(() => ''); // lignes NBA seulement : aucune cote relevée en NHL

export const COTES_CSS = `
.ct{font-size:12.5px;font-weight:600;color:var(--mute)}.ct b{color:var(--ink)}
.sim{background:var(--card);border:1px solid var(--edge);border-radius:16px;padding:18px;margin:18px 0}
.sim h2{margin:0 0 6px;font:800 20px/1.2 var(--disp)}
.sim p{margin:8px 0;font-size:14.5px;line-height:1.5;color:var(--mute);max-width:68ch}.sim p b{color:var(--ink)}
.sim .sim-n{font-size:13px}
.sim-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:14px 18px;margin:16px 0 20px}
.sim-k span,.sim-k small{display:block;font-size:12.5px;color:var(--mute)}
.sim-k b{display:block;font:800 26px/1.15 var(--disp);color:var(--ink)}
.sim-g{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin:4px 6px 14px 0}
.sim-y{position:relative;min-width:26px}.sim-y span{position:absolute;right:0;transform:translateY(-50%);font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums}
.sim-p{position:relative;height:190px;touch-action:pan-y;cursor:crosshair}
.sim-p i{position:absolute;left:0;right:0;border-top:1px solid var(--edge)}.sim-p i.z{border-top:1px solid var(--mute)}
.sim-p svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.sim-p polyline{fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.sim-f{position:absolute;left:100%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--ink);box-shadow:0 0 0 2px var(--card)}
.sim-c{position:absolute;top:0;bottom:0;width:0;border-left:1px solid var(--mute)}
.sim-t{position:absolute;top:-6px;transform:translate(-50%,-100%);background:var(--night);border:1px solid var(--edge);border-radius:9px;padding:6px 10px;white-space:nowrap;pointer-events:none;z-index:2}
.sim-t b{display:block;font-size:15px;color:var(--ink)}.sim-t span{font-size:12.5px;color:var(--mute)}
.sim-x{grid-column:2;display:flex;justify-content:space-between;font-size:12px;color:var(--mute)}
.sim [hidden]{display:none}
.sim summary{cursor:pointer;font-weight:700;font-size:14px;padding:6px 0}
.sim-tb{overflow-x:auto}.sim table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.sim caption{text-align:left;font-size:12.5px;color:var(--mute);padding:4px 0}
.sim th,.sim td{padding:8px 10px 8px 0;text-align:left;border-bottom:1px solid var(--edge);white-space:nowrap}.sim thead th{color:var(--mute);font-weight:600;font-size:12.5px}.sim tbody th{font-size:14px;font-weight:600;color:var(--ink)}.sim tbody tr:last-child>*{border-bottom:0}
`;
