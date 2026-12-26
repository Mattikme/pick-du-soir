// Composants d'interface : photo, ligne Plus/Moins, graphique des 10 derniers matchs, carte, rangée, match, état d'un résultat.
// Chaque fonction renvoie du HTML ; les styles correspondants sont dans assets/app.css.
import { esc, fr1, heureSoir, hourFR, initiales, couleur, equipe, nomStat, plur, scoreDe, texteLigne, urlJoueur, urlMatch, weekDay, parisYmd } from './format.js';

// ---------- joueurs ----------
// Photo ronde : les initiales restent visibles si la photo manque (voir assets/app.js). taille : '' (48 px) ou 'p40'
const src = (lg, id, grand) => (lg === 'nhl' ? `https://assets.nhle.com/mugs/nhl/latest/${id}.png` : `https://cdn.nba.com/headshots/nba/latest/${grand ? '1040x760' : '260x190'}/${id}.png`);
const secours = (lg, id, t) => (lg === 'nhl' ? ` data-secours="https://assets.nhle.com/mugs/nhl/20252026/${esc(t)}/${id}.png"` : '');
export const photo = (lg, r, taille = '') => `<span class="photo${lg === 'nhl' ? ' nhl' : ''}${taille ? ' ' + taille : ''}" style="--eq:${couleur(lg, r.team)}" aria-hidden="true">${esc(initiales(r.name))}<img data-photo src="${src(lg, r.player_id)}"${secours(lg, r.player_id, r.team)} width="260" height="190" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`;
// Grande photo du bandeau d'une fiche joueur
export const portrait = (lg, r) => `<img class="portrait" data-photo src="${src(lg, r.player_id, true)}"${secours(lg, r.player_id, r.team)} width="1040" height="760" alt="" decoding="async" fetchpriority="high" referrerpolicy="no-referrer">`;
export const etiquette = (lg, t) => `<i class="tri" style="--eq:${couleur(lg, t)}">${esc(t)}</i>`;
export const affiche = (r) => `${esc(r.team)} ${r.home ? 'reçoit' : 'chez'} ${esc(r.opp)}`; // « DEN chez GSW », « BOS reçoit MIA »

// Absent ou incertain, selon le relevé des blessures
const INC = { 'Day-To-Day': 'Incertain', Questionable: 'Incertain', Doubtful: 'Très incertain' };
export const absence = (s) => (!s || s === 'Probable' ? '' : INC[s] ? `<span class="etiq doute">${INC[s]}</span>` : '<span class="etiq absent">Absent</span>');
// Même chose pour une soirée précise : statut calculé par statutPour() (lib/injury-fr.js)
const STATUTS = { absent: ' absent">Absent', confirmer: '">À confirmer', doute: ' doute">Incertain', probable: '">Probable' };
export const statut = (k) => (STATUTS[k] ? `<span class="etiq${STATUTS[k]}</span>` : '');

// ---------- Plus / Moins ----------
const TRI = { plus: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5 11 10.5H1z"/></svg>', moins: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10.5 1 1.5h10z"/></svg>' };
export const triangle = (side) => TRI[side === 'moins' ? 'moins' : 'plus'];
export const cote = (r) => (r.side === 'moins' ? 'moins' : 'plus');
// « ▲ Plus de 26,5 points », suivi du pourcentage annoncé quand r.annonce est fourni (historique)
export const sens = (r, tag = 'p') => `<${tag} class="sens ${cote(r)}">${triangle(r.side)}<span>${r.side === 'moins' ? 'Moins' : 'Plus'} de <b>${fr1(r.line)}</b> ${esc(nomStat(r.stat, r.line))}${r.annonce ? ` · <span class="cache">annoncée à </span>${r.annonce}` : ''}</span></${tag}>`;
export const taux = (p, mot = 'estimé') => `<p class="taux"><b>${Math.round(p * 100)}<sup>%</sup></b>${mot ? `<small>${mot}</small>` : ''}</p>`;

// ---------- résultats ----------
const ETATS = {
  ok: ['Réussie', '<rect width="20" height="20" rx="5"/><path d="M5.5 10.5l3 3 6-7"/>'],
  ko: ['Manquée', '<rect x="1" y="1" width="18" height="18" rx="4"/><path d="M6.5 6.5l7 7M13.5 6.5l-7 7"/>'],
  na: ['Non jouée', '<rect x="1" y="1" width="18" height="18" rx="4"/><path d="M6.5 10h7"/>'],
  at: ['En attente', '<rect x="1" y="1" width="18" height="18" rx="4"/><path d="M10 6v4.5l3 1.5"/>'],
};
export const etat = (k, mot = true) => `<svg class="etat ${k}" viewBox="0 0 20 20" ${mot ? `role="img" aria-label="${ETATS[k][0]}"` : 'aria-hidden="true"'}>${ETATS[k][1]}</svg>`;
export const motEtat = (k) => ETATS[k][0];
export const verdict = (r) => `<p class="verdict">${etat(r.etat, false)}${ETATS[r.etat][0]}${r.val != null ? ` : ${fr1(r.val)} ${esc(nomStat(r.stat, r.val))}` : ''}</p>`;

// ---------- graphiques ----------
const atteint = (r, v) => (r.side === 'moins' ? v < r.line : v > r.line);
const pc = (x) => `${Math.round(x * 1000) / 10}%`;
// Les 10 derniers matchs (du plus ancien au plus récent) face au seuil, puis la projection du soir ou la valeur réelle.
// r : { side, line, stat, vals, adv (adversaires), proj, val } ; fin : texte sous la dernière barre (« Ce soir », « Résultat »)
export function barres(r, { fin = 'Ce soir', hauteur } = {}) {
  const reel = r.val != null, der = reel ? r.val : r.proj, max = Math.max(...r.vals, r.line, der ?? 0) || 1;
  const b = (v, cl, txt) => `<i${cl ? ` class="${cl}"` : ''} style="--v:${pc(v / max)}"><b>${txt}</b></i>`;
  const dit = `${r.vals.length} derniers matchs, du plus ancien au plus récent : ${r.vals.join(', ')}. Seuil : ${fr1(r.line)}.${der != null ? ` ${reel ? 'Résultat' : 'Projection'} : ${fr1(der)}.` : ''}`;
  return `<div class="legende" aria-hidden="true"><span class="k1">Seuil ${fr1(r.line)}</span>${der != null ? `<span class="${reel ? 'k3' : 'k2'}">${reel ? 'Résultat' : 'Projection'} ${fr1(der)}</span>` : ''}</div>
<div class="barres ${cote(r)}" role="img" aria-label="${dit}"${hauteur ? ` style="--h:${hauteur}px"` : ''}><div class="zone" style="--l:${pc(r.line / max)}">${r.vals.map((v) => b(v, atteint(r, v) ? 'y' : '', v)).join('')}${der != null ? b(der, reel ? 'reel' : 'proj', fr1(der)) : ''}<s></s></div>
<div class="axe">${r.vals.map((_, k) => `<span>${esc(r.adv?.[k] || '')}</span>`).join('')}${der != null ? `<span class="soir">${fin}</span>` : ''}</div></div>`;
}
export function mini(r) {
  if (!r.vals?.length) return '';
  const max = Math.max(...r.vals, r.line) || 1;
  return `<span class="mini ${cote(r)}" style="--l:${pc(r.line / max)}" aria-hidden="true">${r.vals.map((v) => `<i${atteint(r, v) ? ' class="y"' : ''} style="--v:${pc(v / max)}"></i>`).join('')}</span>`;
}
// « Au-dessus de 26,5 dans 6 de ses 10 derniers matchs. », avec la couleur des barres du graphique
export const forme = (r) => `<p class="forme"><i class="couleur ${cote(r)}"></i>${r.side === 'moins' ? 'En dessous' : 'Au-dessus'} de ${fr1(r.line)} dans <b>${r.l10 || 'aucun'} de ses ${r.n10}</b> derniers matchs.</p>`;

// ---------- explications du modèle (lib/pourquoi.js) ----------
// La première raison se lit sans rien ouvrir, les autres sont dans le dépliant. p : probabilité affichée sur la carte
export function raisons(e, p) {
  if (!e) return '';
  const [une, ...suite] = e.raisons, motif = une?.texte || e.accroche;
  const li = [une && e.accroche && `<li class="fait">${esc(e.accroche)}</li>`, ...suite.map((x) => `<li><span>${esc(x.texte)}</span></li>`), e.contre && `<li class="contre"><span>En sens inverse : ${esc(e.contre.texte.charAt(0).toLowerCase() + e.contre.texte.slice(1))}</span></li>`].filter(Boolean);
  return `${motif ? `<p class="motif">${esc(motif)}</p>` : ''}${li.length ? `<details><summary>${p ? `Pourquoi ${Math.round(p * 100)} % ?` : 'Ce qui fait pencher l\'estimation'}</summary><ul class="raisons">${li.join('')}</ul></details>` : ''}`;
}

// Vérification de 22 h 30 (lib/maj.js) : phrase affichée sous la ligne, ou '' si l'estimation a bougé de moins de 3 points. r : { p, maj_at, maj_p, inj }
export function majTexte(r) {
  if (!r.maj_at) return '';
  if (r.maj_p == null) return r.inj ? '' : 'Pas de nouvelle estimation : la présence du joueur est à vérifier.';
  const a = Math.round(r.p * 100), b = Math.round(r.maj_p * 100);
  if (Math.abs(b - a) < 3) return '';
  return `Avec les dernières absences connues, l'estimation passe de ${a} à ${b} %${b < 50 ? ' : elle penche maintenant de l\'autre côté' : ''}.`;
}

// ---------- lignes ----------
// r : { name, slug, player_id, team, opp, home, start_utc, stat, line, side, p, proj, vals, adv, l10, n10, inj, etat, val }
// o : { ligue, titre (niveau de titre), href, meta, cote (HTML de la meilleure cote, voir lib/cotes.js), pourquoi, fin, hauteur }
export function carteLigne(r, { ligue = 'nba', titre = 'h3', href = urlJoueur(ligue, r.slug), meta = `${affiche(r)} · ${heureSoir(r.start_utc)}`, cote: prix = '', pourquoi = null, fin, hauteur } = {}) {
  return `<article class="carte"><header class="carte-tete">${photo(ligue, r)}<div class="qui"><${titre}><a class="tout" href="${esc(href)}">${esc(r.name)}</a></${titre}><p>${meta}</p></div>${taux(r.p)}</header>
${sens(r)}${prix}${absence(r.inj) ? `<p class="forme">${absence(r.inj)} Blessure annoncée après la publication.</p>` : majTexte(r) ? `<p class="forme maj"><span class="etiq">22 h 30</span> ${majTexte(r)}</p>` : ''}
<div>${barres(r, { fin, hauteur })}</div>${r.etat ? verdict(r) : forme(r)}${raisons(pourquoi, r.p)}</article>`;
}
export const rangeeLigne = (r, { ligue = 'nba', href = urlJoueur(ligue, r.slug) } = {}) => `<a class="rangee" href="${esc(href)}">${photo(ligue, r, 'p40')}<span class="qui"><b>${esc(r.name)}</b>${sens(r, 'span')}</span>${mini(r)}<span class="taux"><b>${Math.round(r.p * 100)}<sup>%</sup></b></span></a>`;

// Joueur en forme : « 25 points ou plus », 9 de ses 10 derniers matchs. r : { …, stat, threshold, l10, n10, vals, inj }
export const palier = (r) => `${r.threshold} ${nomStat(r.stat, r.threshold)} ou plus`;
export const rangeeForme = (r, { ligue = 'nba', cache = false } = {}) => `<a class="rangee" data-f="${r.stat}"${cache ? ' hidden' : ''} href="${esc(urlJoueur(ligue, r.slug))}">${photo(ligue, r, 'p40')}<span class="qui"><b>${esc(r.name)}</b><small>${esc(palier(r))}${absence(r.inj) ? ` ${absence(r.inj)}` : ''}</small></span>${mini({ ...r, side: 'plus', line: r.threshold - 0.5 })}<span class="taux"><b>${r.l10}<sup>/${r.n10}</sup></b></span></a>`;

// ---------- matchs ----------
// m : { d, home, away, start_utc, done, hs, vs, direct } ; bilans : Map équipe → « 20-10 » ; fin : texte à droite
export function ligneMatch(lg, m, { bilans, fin = '', today } = {}) {
  const score = scoreDe(m), enCours = !score && m.start_utc && new Date(m.start_utc) < Date.now();
  const ligne = (t, s, g) => `<span${g ? ' class="gagne"' : ''}>${etiquette(lg, t)}<em>${esc(equipe(lg, t).nom)}</em>${bilans?.get(t) ? `<small>${bilans.get(t)}</small>` : ''}${score ? `<b>${s}</b>` : ''}</span>`;
  const jour = m.start_utc && parisYmd(m.start_utc) !== m.d ? weekDay(parisYmd(m.start_utc)) : '';
  const quand = score ? '<span class="fini">Fini</span>' : `<time datetime="${new Date(m.start_utc).toISOString()}">${hourFR(m.start_utc)}${enCours ? `<small>${Date.now() - new Date(m.start_utc) > 3 * 36e5 ? 'score à venir' : 'en cours'}</small>` : jour && today !== false ? `<small>${jour}</small>` : ''}</time>`;
  const dedans = `${quand}<span class="duel">${ligne(m.away, score?.vs, score && score.vs > score.hs)}${ligne(m.home, score?.hs, score && score.hs > score.vs)}</span>${fin ? `<span class="fin">${fin}</span>` : ''}`;
  return lg === 'nba' ? `<a class="match" href="${urlMatch(m)}">${dedans}</a>` : `<div class="match">${dedans}</div>`;
}

// ---------- divers ----------
// Repère « réservé aux majeurs », sous le titre des pages où des lignes et des cotes peuvent s'afficher
export const MAJEURS = '<p class="note majeurs"><abbr class="etiq" title="Réservé aux personnes majeures">18+</abbr> Des statistiques, pas un conseil de pari.</p>';
export const vide = (titre, texte, boutons = '') => `<section class="vide"><h2>${titre}</h2><p>${texte}</p>${boutons ? `<div class="boutons">${boutons}</div>` : ''}</section>`;
export const onglets = (label, items) => `<nav class="onglets" aria-label="${label}">${items.map(([href, t, on]) => `<a href="${esc(href)}"${on ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
export const filtres = (cible, items) => `<div class="onglets" role="group" aria-label="Filtrer par statistique" data-filtre="${cible}">${items.map(([v, t], k) => `<button type="button" data-v="${v}" aria-pressed="${k === 0}">${t}</button>`).join('')}</div>`;
export { plur, texteLigne };
