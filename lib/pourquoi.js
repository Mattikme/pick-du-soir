// « Ce qui fait pencher l'estimation » : les 2 ou 3 raisons qui pèsent le plus dans la probabilité affichée. Calcul seul, aucun accès à la base.
// l : une ligne de lib/lignes.js (side, line, stat, p, vals, avg10, l10, n10, opp) avec les variables du modèle (f, m20, n40)
// M : le modèle de la ligue (MODELS.nba). Poids d'une raison = platt × coefficient × (valeur − moyenne) / écart-type, regroupé par famille.
import { fr1, nomStat, leNom } from './format.js';

const SEUIL = 0.10;  // sous 0,10 (environ 2 points de probabilité), on n'affiche rien
const P_MIN = 55;    // sous 55 % affichés, c'est du pile ou face : aucune raison affichée
const FAMILLES = { niveau: ['r_a10', 'r_a20', 'r_a40', 'gap', 'h20', 'h5', 'h40', 'z30', 'r_e5'], minutes: ['minr3', 'minr', 'mine'], absents: ['abs'], adversaire: ['oppr'], dernier: ['r_last'], taille: ['logL'] }; // lieu du match et matchs deux soirs de suite : poids presque nul, jamais cités

// Une phrase par famille, dans le sens demandé. null si le fait brut ne va pas dans ce sens : jamais de phrase fausse.
const PHRASES = {
  niveau(l, plus) {
    const L = l.line, f = l.f, ok = (x) => (plus ? x > L : x < L) && fr1(x) !== fr1(L), cote = plus ? 'au-dessus du seuil' : 'sous le seuil', n20 = Math.min(20, l.n40), k = Math.round((plus ? f.h20 : 1 - f.h20) * n20), a40 = f.r_a40 * L, a10 = f.r_a10 * L, mC = L + f.gap * Math.sqrt(L);
    const moy = ok(a40) ? [l.n40, a40] : ok(a10) ? [Math.min(10, l.n40), a10] : null;
    const freq = k > n20 / 2 ? `${plus ? 'il a dépassé ce seuil' : 'il est resté sous ce seuil'} ${k} fois sur ses ${n20} derniers matchs` : '';
    if (moy) return `Sur ses ${moy[0]} derniers matchs, il tourne à ${fr1(moy[1])} de moyenne, ${cote}${freq ? `, et ${freq}` : ''}.`;
    if (freq) return freq[0].toUpperCase() + freq.slice(1) + '.';
    return ok(mC) ? `Son match habituel est à ${fr1(mC)}, ${cote}.` : null;
  },
  minutes(l, plus) {
    const b = Math.round(l.m20);
    for (const [n, r] of [[3, l.f.minr3], [5, l.f.minr]]) { const a = Math.round(r * l.m20); if (plus ? a > b : a < b) return `Il joue ${plus ? 'plus' : 'moins'} en ce moment : ${a} minutes par match sur les ${n} derniers, contre ${b} sur les 20 derniers.`; }
    return null;
  },
  adversaire(l, plus) {
    const x = Math.round((l.f.oppr - 1) * 100);
    return (plus ? x > 0 : x < 0) ? `Contre ${leNom('nba', l.opp)}, les équipes font ${Math.abs(x)} % de ${nomStat(l.stat, 2)} de ${plus ? 'plus' : 'moins'} que la moyenne sur les 15 derniers matchs.` : null;
  },
  absents(l, plus) {
    const x = l.f.abs, sans = l.manq?.length ? `, sans ${l.manq.join(' et ')}` : '';
    if (plus) return x > 0 ? `Son équipe a plus d'absents que sur ses derniers matchs${sans} : il y a plus de ballons à prendre.` : null;
    return x < 0 ? 'Son équipe a moins d\'absents que sur ses derniers matchs : les ballons se partagent davantage.' : null;
  },
  dernier(l, plus) {
    const v = l.vals[l.vals.length - 1];
    return (plus ? v > l.line : v < l.line) ? `Son dernier match est nettement ${plus ? 'au-dessus' : 'en dessous'} : ${v} ${nomStat(l.stat, v)}.` : null;
  },
  taille: (l, plus) => (plus ? null : 'À un seuil aussi bas, les joueurs finissent un peu plus souvent en dessous.'),
};

// { accroche, raisons: [{ cle, poids, texte }], contre } ou null (ligne enregistrée avant l'ajout des variables)
export function pourquoi(l, M, { seuil = SEUIL, max = 3 } = {}) {
  if (!l?.f || !M || l.m20 == null || l.n40 == null || M.feats.some((k) => !Number.isFinite(l.f[k]))) return null;
  if (Math.round(l.p * 100) < P_MIN) return { accroche: 'Presque pile ou face : rien ne penche nettement d\'un côté.', raisons: [], contre: null };
  const plus = l.side === 'plus', s = plus ? 1 : -1, c = {};
  M.feats.forEach((k, i) => { c[k] = s * M.platt[0] * M.coef[i] * (l.f[k] - M.mu[i]) / M.sd[i]; }); // positif : pousse vers le côté affiché
  const rows = Object.entries(FAMILLES).map(([cle, ks]) => { const poids = ks.reduce((a, k) => a + c[k], 0); return { cle, poids, texte: PHRASES[cle](l, poids > 0 ? plus : !plus) }; }).filter((r) => r.texte);
  const raisons = rows.filter((r) => r.poids >= seuil).sort((a, b) => b.poids - a.poids).slice(0, max);
  const contre = rows.filter((r) => r.poids <= -seuil).sort((a, b) => a.poids - b.poids)[0] || null;
  // « Plus » alors qu'il n'a dépassé le seuil que 4 fois sur 10 : on le dit et on lève la contradiction
  const vide = raisons.length ? '' : 'Pas de raison dominante : plusieurs petits écarts vont dans le même sens.';
  let accroche = vide || null;
  if (l.l10 <= l.n10 / 2) {
    const cote = plus ? 'au-dessus' : 'en dessous', net = s * (l.avg10 - l.line) >= 0.04 * l.line; // moyenne sur 10 matchs nettement du bon côté
    accroche = [`${l.l10 < l.n10 / 2 ? 'Seulement ' : ''}${l.l10} de ses ${l.n10} derniers matchs ${cote} : c'est normal, le seuil est placé pour couper ses matchs récents en deux.`,
      net ? `Mais quand il finit ${cote}, c'est plus largement : ${fr1(l.avg10)} de moyenne pour un seuil à ${fr1(l.line)}.` : vide].filter(Boolean).join(' ');
  }
  return { accroche, raisons, contre };
}
