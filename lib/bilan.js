// Bilan public : les lignes NBA publiées vers 18 h depuis le 14 novembre 2026 (table algo_picks), comparées aux feuilles de match officielles.
// Tout est recalculé à partir des lignes enregistrées avant les matchs : rien n'est retiré, les ratés restent.
import { sql } from './jobs.js';
import { STATS } from './trends.js';
import { won } from './lignes.js';
import { algoTables } from './algo.js';
import { memo } from './memo.js';

const tables = memo(1440, algoTables);
export const JUGEE = (r) => r.etat === 'ok' || r.etat === 'ko';

// etat : ok (réussie), ko (manquée), na (le joueur n'est pas entré en jeu), at (feuille de match pas encore lue)
async function charge() {
  await tables();
  const rows = await sql.query(`SELECT a.day::text AS day, a.rank, a.pid, a.gid, a.name, a.stat, a.thr::float8 AS line, a.p::float8 AS p, a.side, pl.slug, pg.minutes, pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk,
      EXISTS (SELECT 1 FROM player_games x WHERE x.game_id = a.gid AND x.minutes > 0) AS lu
    FROM algo_picks a LEFT JOIN players pl ON pl.id = a.pid LEFT JOIN player_games pg ON pg.game_id = a.gid AND pg.player_id = a.pid
    WHERE a.league = 'nba' AND a.side IS NOT NULL ORDER BY a.day DESC, a.rank`);
  return rows.map(({ minutes, pts, reb, ast, tpm, stl, blk, lu, ...r }) => {
    if (!(+minutes > 0)) return { ...r, etat: lu ? 'na' : 'at' };
    const val = STATS[r.stat].val({ pts, reb, ast, tpm, stl, blk });
    return { ...r, val, etat: won(r.side, val, r.line) ? 'ok' : 'ko' };
  });
}

const compte = (rows) => { const j = rows.filter(JUGEE); return { ok: j.filter((r) => r.etat === 'ok').length, n: j.length }; };
export function wilson(h, n) {
  if (!n) return null;
  const z = 1.96, p = h / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n);
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}
// Marge à 95 % du taux, soirée par soirée : les lignes d'un même soir ne sont pas tout à fait indépendantes
function marge(soirs, p, n) {
  const s = soirs.filter((x) => x.n), k = s.length;
  if (k < 10) return wilson(Math.round(p * n), n);
  const e = 1.96 * Math.sqrt(s.reduce((t, x) => t + (x.ok - p * x.n) ** 2, 0) * k / (k - 1)) / n;
  return [Math.max(0, p - e), Math.min(1, p + e)];
}

// { rows, ok, n, taux, na, at, publiees, depuis, marge, annonce, soirs, plus, moins, bandes, cumul }
export const bilan = memo(4, async () => {
  const rows = await charge(), { ok, n } = compte(rows), jugees = rows.filter(JUGEE), taux = n ? ok / n : 0;
  const soirs = [...Map.groupBy(rows, (r) => r.day)].map(([day, r]) => ({ day, rows: r, ...compte(r) })); // du plus récent au plus ancien
  const cumul = []; // réussies et attendues (somme des probabilités annoncées), soir après soir
  let c = { ok: 0, n: 0, att: 0, v: 0 };
  for (const s of [...soirs].reverse()) {
    for (const r of s.rows.filter(JUGEE)) c = { ok: c.ok + (r.etat === 'ok'), n: c.n + 1, att: c.att + r.p, v: c.v + r.p * (1 - r.p) };
    if (s.n) cumul.push({ day: s.day, ...c });
  }
  const bandes = [[0, 0.645], [0.645, 0.695], [0.695, 1]].map(([lo, hi]) => { const r = jugees.filter((x) => x.p >= lo && x.p < hi), k = compte(r); return { ...k, min: Math.min(...r.map((x) => x.p)), max: Math.max(...r.map((x) => x.p)), annonce: k.n ? r.reduce((t, x) => t + x.p, 0) / k.n : 0, marge: wilson(k.ok, k.n) }; }).filter((b) => b.n >= 10);
  return {
    rows, ok, n, taux, na: rows.filter((r) => r.etat === 'na').length, at: rows.filter((r) => r.etat === 'at').length, publiees: rows.length, depuis: soirs.at(-1)?.day || null,
    marge: n ? marge(soirs, taux, n) : null, annonce: n ? jugees.reduce((t, r) => t + r.p, 0) / n : 0, soirs, plus: compte(rows.filter((r) => r.side === 'plus')), moins: compte(rows.filter((r) => r.side === 'moins')), bandes, cumul,
  };
});
