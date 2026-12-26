// Page d'accueil NBA : le bilan public, les lignes du soir, les matchs, les joueurs réguliers et le mode d'emploi.
import { page } from './layout.js';
import { esc, ORIGIN, dayFR, maj, plur, shortDay } from './format.js';
import { soiree, lignesSoir, reguliers } from './soir.js';
import { bilans } from './saison.js';
import { bilan } from './bilan.js';
import { pourquoi } from './pourquoi.js';
import { nightBoard, MODELS } from './lignes.js';
import { carteLigne, rangeeLigne, rangeeForme, ligneMatch, filtres, vide, motEtat } from './ui.js';
import { liensFans } from './pages-fans.js';
import { AD } from './ads.js';

// Un carré par ligne, une colonne par soir (les 30 derniers soirs)
export function soirs(b, max = 30) {
  const s = b.soirs.filter((x) => x.rows.some((r) => r.etat !== 'at')).slice(0, max).reverse();
  if (s.length < 5) return '';
  const cases = s.map((x) => [0, 1, 2, 3].map((k) => { const r = x.rows[k]; return `<i${r && r.etat !== 'at' ? ` class="${r.etat}"` : ''}></i>`; }).join('')).join('');
  return `<div class="soirs" role="img" aria-label="Résultats des ${s.length} derniers soirs, du ${dayFR(s[0].day)} au ${dayFR(s.at(-1).day)}. Le détail est dans la page Résultats.">${cases}</div>
<p class="cle"><span><i class="ok"></i>${motEtat('ok')}</span><span><i class="ko"></i>${motEtat('ko')}</span>${s.some((x) => x.rows.some((r) => r.etat === 'na')) ? `<span><i class="na"></i>${motEtat('na')}</span>` : ''}<span>Une colonne par soir, du ${shortDay(s[0].day)} au ${shortDay(s.at(-1).day)}</span></p>`;
}

export const FAQ = [
  ['Que veut dire « 64 % estimé » ?', 'Selon le modèle, environ 64 lignes comparables sur 100 seraient réussies. Les 36 autres seraient manquées.'],
  ['D\'où vient le seuil ?', 'Le site le calcule sur les 40 derniers matchs du joueur au plus, en donnant plus de poids aux récents. Il coupe ses résultats à peu près en deux. Il peut différer de celui d\'un opérateur de paris.'],
  ['Quand les lignes sont-elles publiées ?', 'Vers 18 h, heure de Paris. Avant, elles sont provisoires. Un match qui commence avant 18 h 20 n\'est pas retenu.'],
  ['Pourquoi 4 lignes au plus ?', 'C\'est un choix : peu de lignes, sur des joueurs et des statistiques tous différents. Si moins de 3 remplissent les critères, rien n\'est publié.'],
  ['Et si le joueur ne joue pas ?', 'La ligne devient « non jouée » et sort du bilan. S\'il entre en jeu, même une minute, elle compte.'],
  ['Est-ce un conseil de pari ?', 'Non. Le site publie des estimations et ne propose aucun pari. Un bon bilan passé ne garantit rien pour la suite.'],
];

export async function accueil() {
  const s = await soiree('nba');
  const [l, b, forme, bil, board] = await Promise.all([
    lignesSoir(s.day).catch((e) => { console.error('lignes', e); return { statut: 'aucune', une: [], autres: [] }; }),
    bilan().catch((e) => { console.error('bilan', e); return null; }),
    reguliers('nba', s.day, ['pts', 'reb', 'ast', 'tpm']).catch(() => []), bilans('nba').catch(() => null), nightBoard('nba', s.day).catch(() => []),
  ]);
  const joueurs = (gid) => board.filter((r) => String(r.game_id) === gid).length;
  const [premiere, ...suite] = l.une;
  const quand = !s.day ? 'NBA' : `${s.ceSoir ? maj(dayFR(s.day)) : `Prochaine soirée : ${dayFR(s.day)}`} · ${plur(s.ms.length, 'match')}`;
  const bandeau = b?.n >= 20 ? `<div class="bilan"><a class="gros" href="/fiabilite"><b>${Math.round(b.taux * 100)}<sup>%</sup></b><span><strong>${b.ok} lignes réussies sur ${b.n}</strong><small>Depuis le ${dayFR(b.depuis).split(' ').slice(1).join(' ')}, ratés compris.<br><u>Voir toutes les lignes</u></small></span></a>${soirs(b)}</div>` : '';
  const statut = { publiees: 'Lignes publiées et enregistrées : elles comptent dans le bilan.', provisoires: s.ceSoir ? 'Lignes provisoires : les lignes définitives sont publiées vers 18 h, heure de Paris.' : 'Lignes provisoires : les lignes définitives sont publiées le jour même, vers 18 h.' }[l.statut];

  const sansLigne = !s.day ? vide('Pas de match NBA prévu', 'Le programme réapparaît dès que le calendrier propose des matchs.', '<a class="btn" href="/fiabilite">Voir les résultats</a><a class="btn discret" href="/joueurs">Voir les joueurs</a>')
    : l.statut === 'provisoires' ? vide('Les lignes arrivent', 'Elles sont publiées vers 18 h, heure de Paris, quand les absences sont connues.', '<a class="btn" href="/algo">Voir les lignes calculées</a>')
      : vide('Pas de ligne publiée ce soir', 'Moins de 3 lignes remplissent les critères. Les autres lignes calculées restent visibles, hors bilan.', '<a class="btn" href="/algo">Voir les lignes calculées</a>');

  const stats = ['pts', 'reb', 'ast', 'tpm'].filter((k) => forme.some((r) => r.stat === k));
  const body = `<section class="haut"><div class="une"><div><p class="sur">${esc(quand)}</p><h1>Stats NBA ce soir : plus ou moins ?</h1>
<p class="chapeau">Un modèle statistique choisit jusqu'à 4 joueurs et estime s'ils finiront au-dessus ou en dessous d'un seuil. Le lendemain, chaque résultat est affiché, réussi ou manqué.</p>${bandeau}</div>
${premiere ? carteLigne(premiere, { titre: 'h2', pourquoi: pourquoi(premiere, MODELS.nba) }) : sansLigne}</div>
${suite.length ? `<div class="rangees trois">${suite.map((r) => rangeeLigne(r)).join('')}</div>` : ''}
${premiere ? `<p class="note suite">${statut} <a href="/algo">Toutes les lignes du soir</a></p>` : ''}</section>
${s.ms.length ? `<section class="bloc"><div class="titre"><h2>${s.ceSoir ? 'Les matchs du soir' : 'Les prochains matchs'}</h2><a class="lien" href="/matchs-nba-ce-soir">Programme et horaires</a></div><div class="matchs">${s.ms.map((m) => ligneMatch('nba', m, { bilans: bil, fin: joueurs(m.gid) ? plur(joueurs(m.gid), 'joueur') : '' })).join('')}</div></section>` : ''}
${liensFans()}
${AD('milieu')}
${stats.length ? `<section class="bloc"><div class="titre"><h2>Les plus réguliers${s.ceSoir ? ' ce soir' : ''}</h2><a class="lien" href="/joueurs">Stats de tous les joueurs</a></div>
<p class="note">Le plus haut palier que chaque joueur a atteint dans au moins 8 de ses 10 derniers matchs.</p>
${filtres('#forme', stats.map((k) => [k, { pts: 'Points', reb: 'Rebonds', ast: 'Passes', tpm: 'Paniers à 3 points' }[k]]))}
<div class="rangees deux" id="forme">${forme.map((r) => rangeeForme(r, { cache: r.stat !== stats[0] })).join('')}</div></section>` : ''}
<section class="bloc"><div class="titre"><h2>Comment ça marche</h2><a class="lien" href="/algo#modele">Le modèle en détail</a></div><ol class="etapes">
<li><h3>Un seuil</h3><p>Le site fixe la valeur qui coupe en deux les derniers matchs du joueur, par exemple 26,5 points.</p></li>
<li><h3>Un côté</h3><p>Le modèle estime la probabilité de finir au-dessus (Plus) ou en dessous (Moins).</p></li>
<li><h3>Un résultat</h3><p>Le lendemain matin, la ligne est comparée à la feuille de match officielle.</p></li></ol></section>
<section class="bloc"><h2>Questions fréquentes</h2><div class="faq">${FAQ.map(([q, r]) => `<details><summary>${q}</summary><p>${r}</p></details>`).join('')}</div></section>`;
  return page({
    title: 'Pick du Soir : stats NBA et lignes de joueurs ce soir',
    description: 'Chaque soir, jusqu\'à 4 lignes de joueurs NBA calculées par un modèle statistique : points, rebonds, passes. Bilan public, gratuit, sans inscription.',
    canonical: '/', nav: 'soir', body,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Pick du Soir', url: ORIGIN + '/', inLanguage: 'fr' },
      { '@context': 'https://schema.org', '@type': 'Organization', name: 'Pick du Soir', url: ORIGIN + '/', logo: ORIGIN + '/icon-192.png', sameAs: ['https://x.com/PickDuSoir'] },
    ],
  });
}
