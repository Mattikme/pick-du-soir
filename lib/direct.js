// Score final affiché dès la fin du match, lu sur le tableau des scores de NBA.com au moment d'ouvrir la page.
// Rien n'est écrit en base : les feuilles de match, les lignes et m.done attendent toujours le relevé du matin.
import { SCORES_URL, getJson } from './nba.js';
import { memo } from './memo.js';

// Tableau des scores → Map numéro de match → { hs, vs }, matchs terminés seulement
export const finis = (t) => new Map((t?.scoreboard?.games || []).filter((g) => g.gameStatus === 3 && g.homeTeam?.score > 0 && g.awayTeam?.score > 0)
  .map((g) => [String(g.gameId), { hs: +g.homeTeam.score, vs: +g.awayTeam.score }]));

// Une seule lecture par minute, abandonnée après 2 s. Source en panne : aucun score, et la page continue de dire « score à venir ».
const tableau = memo(1, () => getJson(SCORES_URL, 1, 2000).then(finis).catch(() => new Map()));

// Pose m.direct = { hs, vs } sur les matchs finis dont la feuille n'est pas encore en base. À lire avec scoreDe() (lib/format.js), pour l'affichage seulement.
const sansFeuille = (m) => { const h = (Date.now() - new Date(m.start_utc)) / 36e5; return !m.done && h > 1.75 && h < 20; };
export async function scoresDuSoir(ms) {
  const attente = ms.filter(sansFeuille), t = attente.length ? await tableau() : null;
  for (const m of attente) if (t.has(m.gid)) m.direct = t.get(m.gid);
  return ms;
}
