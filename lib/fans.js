// Données des pages pour les fans : Français de la nuit, matchs de Paris et de Manchester, scores TTFL, absents de la soirée.
// Aucun HTML ici : la mise en page est dans lib/pages-fans.js.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { ttflTop } from './ttfl-top.js';
import { absentsDe } from './injury-fr.js';
import { memo } from './memo.js';
import { addDays, scoreDe } from './format.js';
import { matchList, soiree } from './soir.js';
import { blessures, equipes, moyennes, saison } from './saison.js';

const joueEntre = (a, b) => (m) => [m.home, m.away].includes(a) && [m.home, m.away].includes(b);
const pasCommence = (m) => !m.done && new Date(m.start_utc) > Date.now();
const sansBlessures = () => new Map();

// Dernière nuit dont les feuilles de match sont enregistrées. ids : seulement si l'un de ces joueurs est entré en jeu.
const derniereNuit = async (cle, ids = null) => (await sql.query(
  `SELECT max(g.game_date)::text AS d FROM games g WHERE g.season = $1 AND g.game_date < $2 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre'
     AND EXISTS (SELECT 1 FROM player_games pg WHERE pg.game_id = g.id AND pg.minutes > 0 AND ($3::int[] IS NULL OR pg.player_id = ANY($3::int[])))`, [cle, usDate(), ids]))[0]?.d || null;

// ---------- Français ----------
// Français passés par la NBA ces dernières saisons. Ne s'affichent que ceux qui figurent sur une feuille de match de la saison en cours.
export const FRANCAIS = ['victor-wembanyama', 'rudy-gobert', 'alex-sarr', 'bilal-coulibaly', 'zaccharie-risacher', 'sidy-cissoko', 'tidjane-salaun', 'moussa-diabate', 'maxime-raynaud', 'ousmane-dieng', 'nolan-traore',
  'noa-essengue', 'joan-beringer', 'noah-penda', 'mohamed-diawara', 'pacome-dadiet', 'rayan-rupert', 'guerschon-yabusele', 'nicolas-batum', 'theo-maledon', 'melvin-ajinca', 'armel-traore', 'killian-hayes', 'evan-fournier'];

export const total = (r) => r.pts + r.reb + r.ast + r.stl + r.blk;

// Points, puis ses deux meilleures autres stats : [['pts', 23], ['reb', 18], ['ast', 3]]
export const fortes = (r) => [['pts', r.pts], ...['reb', 'ast', 'blk', 'stl'].map((k) => [k, r[k]]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2)];

// Répartit les joueurs selon leur nuit : { joues (du match le plus complet au moins complet), sans (équipe en jeu, mais pas eux), repos (équipe sans match) }
// matchs : matchList() de la nuit ; lignes : leurs feuilles de match { player_id, gid, team (équipe ce soir-là), minutes, pts, … }
export function repartir(joueurs, matchs, lignes) {
  const par = new Map(lignes.map((l) => [l.player_id, l])), joues = [], sans = [], repos = [];
  for (const j of joueurs) {
    const l = par.get(j.player_id), team = l?.team || j.team, m = matchs.find((x) => (l ? x.gid === l.gid : [x.home, x.away].includes(team)));
    if (!m) { repos.push(j); continue; }
    const dom = m.home === team, r = { ...j, team, m, dom, opp: dom ? m.away : m.home, pour: dom ? m.hs : m.vs, contre: dom ? m.vs : m.hs };
    if (l && +l.minutes > 0) joues.push({ ...r, ...l, team }); else sans.push(r);
  }
  joues.sort((a, b) => total(b) - total(a) || b.pts - a.pts || b.minutes - a.minutes);
  return { joues, sans, repos };
}

export const francais = memo(5, async () => {
  const today = usDate(), { cle, nom } = await saison('nba');
  const [joueurs, suite, moy, bl] = await Promise.all([
    sql.query(`SELECT p.id AS player_id, p.name, p.slug, t.tricode AS team FROM players p JOIN teams t ON t.id = p.team_id
      WHERE p.slug = ANY($1) AND p.last_game_date >= (SELECT min(game_date) FROM games WHERE season = $2 AND game_type = 'reg') ORDER BY p.name`, [FRANCAIS, cle]),
    matchList('nba', today, addDays(today, 14)), moyennes('nba'), blessures('nba').catch(sansBlessures),
  ]);
  const saisons = new Map(moy.map((r) => [r.player_id, r]));
  for (const j of joueurs) {
    j.prochain = suite.find((m) => pasCommence(m) && [m.home, m.away].includes(j.team)) || null;
    j.blessure = absentsDe(bl, j.team, j.prochain?.d || today).find((x) => x.player_id === j.player_id) || null;
    j.saison = saisons.get(j.player_id) || null;
  }
  const ids = joueurs.map((j) => j.player_id), [derniere, nuit] = await Promise.all([derniereNuit(cle), derniereNuit(cle, ids)]);
  const [matchs, lignes] = !nuit ? [[], []] : await Promise.all([matchList('nba', nuit, nuit), sql.query(
    `SELECT pg.player_id, pg.game_id::text AS gid, t.tricode AS team, pg.minutes::float8 AS minutes, pg.pts, pg.reb, pg.ast, pg.stl, pg.blk, pg.tpm, pg.ttfl
     FROM player_games pg JOIN games g ON g.id = pg.game_id JOIN teams t ON t.id = pg.team_id WHERE g.game_date = $1 AND pg.player_id = ANY($2)`, [nuit, ids])]);
  return { nom, today, joueurs, nuit, derniere, matchs, ...repartir(joueurs, matchs, lignes) };
});

// ---------- Paris et Manchester ----------
export const PARIS = '0022600075', MANCHESTER = '0022600076';
const WEMBY = 'victor-wembanyama';

export const europe = memo(5, async () => {
  const { cle, nom } = await saison('nba');
  const [ms, moy, bl, { rows }, avant, serie, releve] = await Promise.all([
    matchList('nba', '2027-01-14', '2027-01-17'), moyennes('nba'), blessures('nba').catch(sansBlessures), equipes('nba'),
    matchList('nba', '2026-10-20', '2027-01-13'),
    sql.query(`SELECT g.id::text AS gid, g.game_date::text AS d, o.tricode AS opp, (g.home_team_id = pg.team_id) AS dom, pg.minutes::float8 AS minutes, pg.pts, pg.reb, pg.ast, pg.stl, pg.blk, g.home_score AS hs, g.away_score AS vs
      FROM player_games pg JOIN players p ON p.id = pg.player_id JOIN games g ON g.id = pg.game_id JOIN teams o ON o.id = pg.opp_team_id
      WHERE p.slug = $1 AND g.season = $2 AND g.status = 3 AND g.game_type = 'reg' AND pg.minutes > 0 ORDER BY g.start_utc`, [WEMBY, cle]),
    dateReleve(),
  ]);
  const de = (t) => moy.filter((r) => r.team === t && r.mj >= 5).sort((a, b) => b.pts - a.pts).slice(0, 5);
  const [paris, manchester] = [PARIS, MANCHESTER].map((id) => ms.find((m) => m.gid === id)), jour = paris && scoreDe(paris) ? '2027-01-17' : '2027-01-14';
  const statuts = new Map(['SAS', 'NOP'].flatMap((t) => absentsDe(bl, t, jour)).map((x) => [x.player_id, x]));
  const wemby = moy.find((r) => r.slug === WEMBY) || null;
  return { nom, paris, manchester, equipes: new Map(rows.map((e) => [e.t, e])), joueurs: { SAS: de('SAS'), NOP: de('NOP') }, statuts, releve,
    duels: avant.filter((m) => m.done && m.hs != null && joueEntre('SAS', 'NOP')(m)), wemby, matchsWemby: serie };
});

// ---------- TTFL ----------
// Prochaine soirée où il reste des matchs à commencer, joueurs classés par moyenne TTFL sur 10 matchs, et meilleurs scores de la dernière nuit
export const ttflSoir = memo(5, async () => {
  const today = usDate(), { cle } = await saison('nba'), ms = await matchList('nba', today, addDays(today, 12));
  const reste = ms.filter(pasCommence), day = reste[0]?.d || null, soir = ms.filter((m) => m.d === day), nuit = await derniereNuit(cle);
  const [bl, tous, scores] = await Promise.all([
    blessures('nba').catch(sansBlessures),
    day ? ttflTop(sql, day, { limit: 400, after: new Date().toISOString() }) : [],
    nuit ? sql.query(`SELECT p.id AS player_id, p.name, p.slug, t.tricode AS team, pg.ttfl, pg.pts, pg.reb, pg.ast FROM player_games pg JOIN games g ON g.id = pg.game_id JOIN players p ON p.id = pg.player_id JOIN teams t ON t.id = pg.team_id
      WHERE g.game_date = $1 AND pg.minutes > 0 AND pg.ttfl IS NOT NULL ORDER BY pg.ttfl DESC, pg.pts DESC LIMIT 6`, [nuit]) : [],
  ]);
  // Même étiquette que sur la page des blessés ; sans brève, un joueur douteux dans les compositions probables est incertain
  const etiquette = new Map([...new Set(tous.map((r) => r.team))].flatMap((t) => absentsDe(bl, t, day)).map((x) => [x.player_id, x.statut]));
  const rows = tous.map((r) => ({ ...r, player_id: r.pid, vals: r.vals.map(Number), statut: etiquette.get(r.pid) || (r.doubt ? 'doute' : '') })), fr = new Set(FRANCAIS);
  return { today, day, soir, commences: soir.filter((m) => !pasCommence(m)).length, top: rows.slice(0, 20), francais: rows.filter((r) => fr.has(r.slug)), nuit, scores };
});

// ---------- absents de la soirée ----------
export const dateReleve = async () => (await sql.query(`SELECT max(updated_at) AS maj FROM injuries`).catch(() => []))[0]?.maj || null;

export const absentsSoir = memo(5, async () => {
  const [{ day, ceSoir, ms }, bl, moy, releve] = await Promise.all([soiree('nba'), blessures('nba'), moyennes('nba'), dateReleve()]);
  const saisons = new Map(moy.map((r) => [r.player_id, r])), jouent = new Set(ms.flatMap((m) => [m.away, m.home]));
  // équipe → ses absents et incertains, avec leurs moyennes de la saison ; les plus gros marqueurs d'abord dans chaque statut
  const par = new Map([...new Set([...bl.values()].map((x) => x.team))].filter(Boolean).map((t) => [t, absentsDe(bl, t, day || usDate()).map((x) => ({ ...x, moy: saisons.get(x.player_id) || null }))]));
  return { day, ceSoir, ms, releve, par, jouent, total: bl.size };
});
