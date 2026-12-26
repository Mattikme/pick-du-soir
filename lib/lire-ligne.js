// Aide « Comment lire une ligne » de la page des lignes : avec une ligne du soir, ou en général quand il n'y en a pas.
import { esc, fr1, nomStat, texteLigne } from './format.js';
import { equilibre } from './cotes.js';

export const LEXIQUE = [
  ['Le seuil', 'La valeur, toujours en ,5, qui coupe à peu près en deux les derniers matchs du joueur. Avec un demi-point, il n\'y a jamais d\'égalité.'],
  ['Plus ou Moins', 'Le côté jugé le plus probable. « Plus de 26,5 points » est réussi à partir de 27 points.'],
  ['Le pourcentage estimé', 'La chance de réussite selon le modèle. À 64 %, une ligne reste manquée plus d\'une fois sur trois.'],
  ['La projection', 'La valeur où Plus et Moins seraient à peu près à égalité, selon le modèle.'],
];

// La même aide avec une vraie ligne du soir, élément par élément. odds : sa cote, ou null
export function lireLigne(r, odds) {
  const p = Math.round(r.p * 100), n = r.side === 'moins' ? Math.floor(r.line) : Math.ceil(r.line), f2 = (x) => x.toFixed(2).replace('.', ',');
  return [
    [texteLigne(r), `La ligne. Elle est réussie si ${esc(r.name)} finit à ${n} ${esc(nomStat(r.stat, n))} ou ${r.side === 'moins' ? 'moins' : 'plus'}. Le seuil est toujours en ,5 : il n'y a jamais d'égalité.`],
    [`${p} % estimé`, `La chance de réussite selon le modèle. Sur 100 lignes comme celle-ci, environ ${100 - p} seraient manquées.`],
    [`Projection ${fr1(r.proj)}`, 'La valeur où Plus et Moins seraient à peu près à égalité, selon le modèle.'],
    ...(odds ? [
      [`Cote ${f2(odds)}`, `La plus haute relevée après la publication. Dans la simulation, une ligne réussie à cette cote ajoute ${f2(odds - 1)} unité${odds >= 3 ? 's' : ''} fictive${odds >= 3 ? 's' : ''}, une ligne manquée en retire 1.`],
      [`La cote demande ${equilibre(odds)} %`, `La part de lignes à réussir pour finir à l'équilibre à cette cote : 1 divisé par ${f2(odds)}.`],
      ['Estimation et cote', 'Une estimation plus haute que ce que la cote demande ne garantit rien : le modèle peut se tromper. La <a href="/fiabilite#simulation">simulation</a> montre le résultat réel, pertes comprises.'],
    ] : []),
  ];
}
