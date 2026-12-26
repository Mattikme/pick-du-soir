// Ville où se joue un match NBA. Deux cas où le nom de l'équipe à domicile ne suffit pas :
// les matchs délocalisés, et les équipes qui portent le nom d'un État ou d'un quartier.
import { equipe } from './format.js';

// Matchs délocalisés de la saison 2026-27 encore à jouer (identifiant NBA du match → lieu). À compléter chaque été avec le calendrier.
// Sources : pr.nba.com/pelicans-spurs-paris-manchester (Europe) et tpr.org, 13 août 2026 (Austin)
export const LIEUX = {
  '0022600075': { ville: 'Paris', salle: 'Accor Arena', pays: 'FR' },
  '0022600076': { ville: 'Manchester', salle: 'Co-op Live', pays: 'GB' },
  '0022600862': { ville: 'Austin', salle: 'Moody Center', pays: 'US' },
  '0022600872': { ville: 'Austin', salle: 'Moody Center', pays: 'US' },
};
const VILLES = { GSW: 'San Francisco', IND: 'Indianapolis', MIN: 'Minneapolis', NOP: 'La Nouvelle-Orléans', PHI: 'Philadelphie', UTA: 'Salt Lake City' };

// m : { gid, home }
export const lieuDe = (m) => LIEUX[m.gid]?.ville || VILLES[m.home] || equipe('nba', m.home).ville;
