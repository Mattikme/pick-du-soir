// Dernière cote avant le match de chaque ligne publiée, pour la comparer à la cote relevée à la publication (algo_picks.odds). Mesure seulement : rien n'est affiché.
// Une cote qui baisse après la publication est un signe que la ligne était bonne ; ce signe se lit plus vite que le solde de la simulation.
// Tout est rangé à part, dans algo_cloture : ni algo_picks, ni le bilan, ni la simulation ne changent.
import { sql } from './jobs.js';
import { agree, lireRegistre, plausible, DEPUIS } from './cotes.js';

export const clotureTable = () => sql.query(`CREATE TABLE IF NOT EXISTS algo_cloture (day date, pid int, odds numeric, odds_book text, offres jsonb NOT NULL, lu_le timestamptz NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (day, pid))`);

// entree : ligne du registre de Paris Hub, dont « offres » est le dernier relevé et « lu_le » son heure.
// → { cote, book, offres, le }, la meilleure cote d'un opérateur agréé (null si plus aucun ne propose la ligne), ou null si le relevé ne date pas d'avant le match
export function derniereCote(entree, debut) {
  const le = Date.parse(typeof entree?.lu_le === 'string' ? entree.lu_le : '');
  if (!(le < new Date(debut).getTime()) || !Array.isArray(entree.offres)) return null;
  const offres = entree.offres.flatMap((o) => {
    const book = typeof o?.bookmaker === 'string' ? agree(o.bookmaker) : null;
    return book && typeof o.cote === 'number' && plausible(o.cote) ? [{ book, cote: Math.round(o.cote * 1000) / 1000 }] : [];
  }).sort((a, b) => b.cote - a.cote);
  return { cote: offres[0]?.cote ?? null, book: offres[0]?.book ?? null, offres, le: new Date(le).toISOString() };
}

// Une seule fois par ligne, quand son match a commencé. Le registre garde les soirs passés : un match de la nuit est noté au premier passage du matin.
export async function noterCloture() {
  await clotureTable();
  const rows = await sql.query(`SELECT a.day::text AS day, a.pid, g.start_utc FROM algo_picks a JOIN games g ON g.id = a.gid LEFT JOIN algo_cloture f ON f.day = a.day AND f.pid = a.pid
    WHERE a.league = 'nba' AND a.side IS NOT NULL AND f.pid IS NULL AND a.day >= $1 AND g.start_utc < now() AND g.start_utc > now() - interval '3 days'`, [DEPUIS]);
  if (!rows.length) return { notees: 0 };
  const lignes = await lireRegistre();
  let notees = 0;
  for (const r of rows) {
    const c = derniereCote(lignes[`${r.day}-${r.pid}`], r.start_utc);
    if (!c) continue;
    await sql.query(`INSERT INTO algo_cloture (day, pid, odds, odds_book, offres, lu_le) VALUES ($1, $2, $3, $4, $5::jsonb, $6) ON CONFLICT DO NOTHING`, [r.day, r.pid, c.cote, c.book, JSON.stringify(c.offres), c.le]);
    notees++;
  }
  return { notees, sans_releve: rows.length - notees };
}
