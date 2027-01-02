// Chaque matin, pour les lignes de la veille restées sans cote : on relit ce que les opérateurs agréés proposaient au moment de la publication (historique d'OddsPapi, ouvert après le match).
// Ligne exacte retrouvée : la cote est enregistrée comme « après coup ». Sinon, cote estimée (lib/cotes-marche.js), rangée à part et affichée comme telle.
// Clé dans la variable ODDSPAPI_KEY de la fonction ; sans elle, rien ne se passe. Compte gratuit, 250 requêtes par mois : 4 par essai, l'historique ne compte pas.
import { sql } from './jobs.js';
import { chercherCote, clientOddsPapi, reference } from './cotes-marche.js';
import { agree, cotesTables, plausible, poserCote, poserEstimation } from './cotes.js';

const ESSAIS = 3; // un par jour : le nouvel essai tombe avec les lignes de la veille, pour ne pas payer deux fois les 4 requêtes

export async function completerCotes({ cle = process.env.ODDSPAPI_KEY, lire = cle ? clientOddsPapi(cle) : null } = {}) {
  if (!lire) return { inactif: 'ODDSPAPI_KEY absente' };
  await cotesTables();
  const lignes = await sql.query(`SELECT a.day::text AS day, a.pid, a.name, a.stat, a.thr, a.side, c.posted_at AS publiee, g.start_utc AS debut, h.name AS dom, v.name AS ext
    FROM algo_picks a JOIN games g ON g.id = a.gid JOIN teams h ON h.id = g.home_team_id JOIN teams v ON v.id = g.away_team_id JOIN x_cards c ON c.league = a.league AND c.day = a.day AND c.key = 'algo'
      LEFT JOIN algo_estimations e ON e.day = a.day AND e.pid = a.pid
    WHERE a.league = 'nba' AND a.side IS NOT NULL AND a.odds IS NULL AND g.status = 3 AND a.day >= current_date - 7
      AND (e.pid IS NULL OR (e.odds IS NULL AND e.essais < ${ESSAIS} AND e.vu_le < now() - interval '23 hours 50 minutes')) ORDER BY a.day, a.rank`);
  if (!lignes.length) return { cherchees: 0 };
  for (const l of lignes) await poserEstimation(l, null); // l'essai est compté avant d'appeler : une panne ne fait pas recommencer toutes les 30 minutes
  const ref = await reference(lire, lignes[0].day, lignes.at(-1).day), n = { cherchees: lignes.length, exactes: 0, estimees: 0, manque: [] };
  for (const l of lignes) {
    const r = await chercherCote(lire, ref, l);
    if (r.exacte && plausible(r.exacte.cote) && agree(r.exacte.book)) { await poserCote(l, r.exacte, 'historique'); n.exactes++; }
    else if (r.estimee && plausible(r.estimee.cote)) { await poserEstimation(l, r.estimee); n.estimees++; }
    else n.manque.push(`${l.name} : ${r.manque || 'cote hors limites'}`);
  }
  return n;
}
