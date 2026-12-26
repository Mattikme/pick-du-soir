// Point d'entrée de la fonction Neon : tâches planifiées, publications sur X et outils protégés. Le site public est dans lib/web.js.
import { NEWS_LIST, visualPage, nbaVisual } from '../lib/site.js';
import { dayFR, shortDay, hourFR, couleur, texteLigne } from '../lib/format.js';
import { renderNews, renderPng, tweetText, recapText, xUpload, xTweet, xMe, xMetrics, xPollVotes } from '../lib/xpost.js';
import { usDate } from '../lib/ttfl.js';
import { STATS } from '../lib/trends.js';
import { nhlVisual, nhlVisualSource } from '../lib/nhl-site.js';
import { planSets, renderCards, cardsTweet, picksOf, loadHist, renderRecap, recapTweet, pollTweet, pollAnswerTweet, isStar, algoTweet, weekTweet, semaineTxt, renderWeek } from '../lib/xcards.js';
import { pourImage } from '../lib/cartes.js';
import { frenchNight, frWorth, frOrder, frTweet, renderFr, ttflTop, ttflTweet, renderTtfl, club, nightOf } from '../lib/xfans.js';
import { syncLineups } from '../lib/lineups.js';
import { algoRows, algoTables, settled, lineText } from '../lib/algo.js';
import { fr1, statName, won } from '../lib/lignes.js';
import { importCotes } from '../lib/cotes.js';
import { saveLines } from '../lib/lignes-figees.js';
import { majLignes } from '../lib/maj.js';
import { nhlSchedule, nhlPending, nhlRosters, nhlInjuries, nhlTrends, nhlBootstrap, nhlBackfill } from '../lib/nhl.js';
import { syncSchedule, ingestPending, backfill, syncInjuries, absencesFraiches, buildTrends, bootstrap, log, sql } from '../lib/jobs.js';
import { carte } from '../lib/cartes.js';
import { isAdmin } from '../lib/acces.js';
import { web, controle, enTetes } from '../lib/web.js';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

// Étapes indépendantes : une étape en panne n'arrête pas les suivantes
async function etapes(liste) {
  const r = {};
  for (const [k, f] of liste) { try { r[k] = await f(); } catch (e) { r[k] = { error: String(e).slice(0, 200) }; } }
  return r;
}
const nhlDaily = () => etapes([['schedule', () => nhlSchedule()], ['boxscores', () => nhlPending(80)], ['roster', nhlRosters], ['injuries', nhlInjuries], ['trends', () => nhlTrends()]]);
// Une étape NBA en panne : la tâche finit en erreur, avec le détail, pour que Neon la relance
function verifier(out) {
  const pannes = Object.keys(out).filter((k) => out[k]?.error);
  if (pannes.length) throw Object.assign(new Error(`étapes en panne : ${pannes.join(', ')}`), { detail: out });
}

// ---- Envoi d'un tweet : un seul par clé ----
// La place est réservée en base AVANT l'envoi : si Neon livre deux fois le même déclenchement, ou si la base coupe juste après l'envoi, rien ne part en double.
// Rend { id } quand X confirme, { id: null } quand sa réponse s'est perdue (le tweet est peut-être en ligne, on ne retente pas), null si la place était déjà prise.
// Si X refuse (erreur 4xx) ou si l'image ne passe pas, la place est rendue et l'erreur remonte : le passage suivant réessaie.
// avant / annule : ce qui doit être enregistré avant l'envoi, et comment le retirer si rien n'est parti. apres(id) : l'enregistrement du tweet, retenté si la base flanche.
async function tweetUnique(cle, text, { png = null, reply = null, poll = null, avant = null, annule = null, apres }) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_envois (cle text PRIMARY KEY, ts timestamptz DEFAULT now())`);
  if (!(await sql.query(`INSERT INTO x_envois (cle) VALUES ($1) ON CONFLICT DO NOTHING RETURNING cle`, [cle])).length) return null;
  let envoi = false, id = null;
  try {
    const media = png ? await xUpload(png, process.env) : null;
    if (avant) await avant();
    envoi = true;
    id = (await xTweet(text, media, process.env, reply, poll)) ?? null;
  } catch (e) {
    if (!envoi || (e.status >= 400 && e.status < 500)) {
      if (annule) await annule();
      await sql.query(`DELETE FROM x_envois WHERE cle = $1`, [cle]);
      throw e;
    }
    console.error('tweet : réponse de X perdue', cle, e);
  }
  for (let essai = 1; ; essai++) {
    try { await apres(id); return { id }; } catch (e) { if (essai === 3) throw e; await new Promise((ok) => setTimeout(ok, 1000 * essai)); }
  }
}
const DEJA = 'déjà envoyé';

// ---- Horaire adaptatif : on teste plusieurs créneaux (heure de Paris), on mesure, on garde le meilleur ----
const SLOTS = ['17:00', '19:00', '20:30', '22:00'];
async function xTables() {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_posts (league text, day date, tweet_id text, text text, posted_at timestamptz DEFAULT now(), PRIMARY KEY (league, day))`);
  for (const c of ['slot text', 'impressions int', 'likes int', 'reposts int', 'replies int', 'bookmarks int', 'measured_at timestamptz'])
    await sql.query(`ALTER TABLE x_posts ADD COLUMN IF NOT EXISTS ${c}`);
  await sql.query(`ALTER TABLE x_posts ADD COLUMN IF NOT EXISTS picks jsonb`);
  await sql.query(`CREATE TABLE IF NOT EXISTS x_recaps (league text, day date, tweet_id text, text text, posted_at timestamptz DEFAULT now(), PRIMARY KEY (league, day))`);
  await sql.query(`CREATE TABLE IF NOT EXISTS x_cards (league text, day date, key text, tweet_id text, text text, slot text, picks jsonb, posted_at timestamptz DEFAULT now(), impressions int, likes int, reposts int, replies int, bookmarks int, measured_at timestamptz, PRIMARY KEY (league, day, key))`);
  await sql.query(`ALTER TABLE x_cards ADD COLUMN IF NOT EXISTS variant text`); // ce qui est testé dans le tweet (ex. avec ou sans #TTFL)
  await sql.query(`CREATE TABLE IF NOT EXISTS x_plan (league text, day date, slot text, mode text, PRIMARY KEY (league, day))`);
}
const parisParts = (t) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
function slotMs(day, slot) {
  const [y, m, d] = day.split('-').map(Number), [h, mi] = slot.split(':').map(Number);
  for (const off of [2, 1]) { const t = Date.UTC(y, m - 1, d, h, mi) - off * 36e5; const p = parisParts(t); if (+p.hour % 24 === h && +p.minute === mi) return t; }
  return Date.UTC(y, m - 1, d, h, mi) - 2 * 36e5;
}
const heureParis = () => Number(parisParts(Date.now()).hour) % 24;
// Créneau d'un tweet du soir : l'heure prévue, avancée si le premier match commence tôt (Noël 18 h, matinées US). lead : minutes avant ce match. null : pas de match.
// Un match à l'horaire pas encore fixé est enregistré à minuit, heure de New York : il ne compte pas comme premier match.
async function slotFor(day, slot, lead) {
  const [g] = await sql.query(`SELECT count(*)::int AS n, min(start_utc) FILTER (WHERE start_utc >= $1::date + interval '12 hours') AS first FROM games WHERE game_date = $1::date AND game_type IS DISTINCT FROM 'pre'`, [day]);
  return !g.n ? null : g.first ? Math.min(slotMs(day, slot), new Date(g.first).getTime() - lead * 6e4) : slotMs(day, slot);
}
// Blessures et compositions probables, relevées juste avant les tweets du soir. Une source en panne ne bloque rien : les absents connus restent.
const absences = () => etapes([['blessures', syncInjuries], ['compositions', () => syncLineups(sql)]]);
const score = (r) => (r.imp || 0) + 25 * ((r.likes || 0) + 2 * (r.reposts || 0) + 2 * (r.replies || 0) + (r.bookmarks || 0));
async function xStats() {
  const rows = await sql.query(`SELECT slot, count(*)::int n, avg(impressions)::float imp, avg(likes)::float likes, avg(reposts)::float reposts, avg(replies)::float replies, avg(bookmarks)::float bookmarks FROM x_posts WHERE slot IS NOT NULL AND measured_at IS NOT NULL GROUP BY slot`);
  return Object.fromEntries(rows.map((r) => [r.slot, { ...r, score: score(r) }]));
}
async function chooseSlot(league, src) {
  const earliest = Math.min(...src.top.map((r) => (r.start ? new Date(r.start).getTime() : Infinity)));
  let allowed = SLOTS.filter((sl) => slotMs(src.day, sl) < earliest - 45 * 6e4);
  if (!allowed.length) allowed = [SLOTS[0]];
  const st = await xStats();
  const n = (sl) => st[sl]?.n || 0;
  const least = allowed.slice().sort((a, b) => n(a) - n(b) || (a < b ? -1 : 1));
  const day = Math.floor(Date.parse(src.day) / 864e5);
  if (n(least[0]) < 2) return { slot: least.filter((sl) => n(sl) === n(least[0]))[day % least.filter((sl) => n(sl) === n(least[0])).length], mode: 'exploration' };
  if (Math.random() < 0.2) return { slot: least[0], mode: 'exploration' };
  const best = allowed.slice().sort((a, b) => (st[b]?.score || 0) - (st[a]?.score || 0))[0];
  return { slot: best, mode: 'meilleur' };
}
async function xCollect() {
  const rows = await sql.query(`SELECT tweet_id FROM x_posts WHERE tweet_id IS NOT NULL AND measured_at IS NULL AND posted_at < now() - interval '20 hours' AND posted_at > now() - interval '7 days' LIMIT 50`);
  if (!rows.length) return { measured: 0 };
  const data = await xMetrics(rows.map((r) => r.tweet_id), process.env);
  for (const t of data) {
    const m = t.public_metrics || {};
    await sql.query(`UPDATE x_posts SET impressions=$2, likes=$3, reposts=$4, replies=$5, bookmarks=$6, measured_at=now() WHERE tweet_id=$1`,
      [t.id, m.impression_count ?? 0, m.like_count ?? 0, m.retweet_count ?? 0, m.reply_count ?? 0, m.bookmark_count ?? 0]);
  }
  return { measured: data.length };
}
async function xCollectCards() {
  const rows = await sql.query(`SELECT tweet_id FROM x_cards WHERE tweet_id IS NOT NULL AND measured_at IS NULL AND posted_at < now() - interval '20 hours' AND posted_at > now() - interval '7 days' LIMIT 50`);
  if (!rows.length) return { measured: 0 };
  const data = await xMetrics(rows.map((r) => r.tweet_id), process.env);
  for (const t of data) {
    const m = t.public_metrics || {};
    await sql.query(`UPDATE x_cards SET impressions=$2, likes=$3, reposts=$4, replies=$5, bookmarks=$6, measured_at=now() WHERE tweet_id=$1`,
      [t.id, m.impression_count ?? 0, m.like_count ?? 0, m.retweet_count ?? 0, m.reply_count ?? 0, m.bookmark_count ?? 0]);
  }
  return { measured: data.length };
}
// Sondage du soir (19 h, heure de Paris) : combien de points pour un joueur connu ? Quatre tranches, vote fermé avant le match.
const POLL_COLS = `ALTER TABLE x_poll ADD COLUMN IF NOT EXISTS league text, ADD COLUMN IF NOT EXISTS stat text, ADD COLUMN IF NOT EXISTS thr numeric, ADD COLUMN IF NOT EXISTS gid text, ADD COLUMN IF NOT EXISTS line text, ADD COLUMN IF NOT EXISTS answer_id text, ADD COLUMN IF NOT EXISTS kind text, ADD COLUMN IF NOT EXISTS votes jsonb`;
async function xPoll(dry) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_poll (day date PRIMARY KEY, tweet_id text, pid int, name text, ts timestamptz DEFAULT now())`);
  await sql.query(POLL_COLS);
  const today = usDate();
  const [done] = await sql.query(`SELECT 1 FROM x_poll WHERE day = $1`, [today]);
  if (done && !dry) return 'déjà fait';
  const [cfg] = await sql.query(`SELECT bool_or(enabled) AS on FROM x_config`);
  if (!dry && !cfg?.on) return 'désactivé';
  if (!dry) await absences();
  const recent = new Set((await sql.query(`SELECT pid FROM x_poll WHERE day >= $1::date - 4`, [today])).map((r) => r.pid)); // pas le même joueur deux fois de suite
  const [c] = (await algoRows(today, { league: 'nba', refs: true })).filter((x) => isStar('nba', x.name) && x.start_utc && new Date(x.start_utc).getTime() > Date.now() + 60 * 6e4)
    .sort((a, b) => recent.has(a.player_id) - recent.has(b.player_id) || b.avg10 - a.avg10);
  if (!c) return 'pas de match';
  const [[opp], games] = await Promise.all([
    sql.query(`SELECT name FROM teams WHERE tricode = $1`, [c.opp]),
    sql.query(`SELECT pg.pts FROM player_games pg JOIN games g ON g.id = pg.game_id WHERE pg.player_id = $1 AND pg.minutes > 0 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre' ORDER BY g.game_date DESC, g.id DESC LIMIT 400`, [c.player_id]),
  ]);
  const { text, options, ranges } = pollTweet({ name: c.name, opp: club(opp.name), when: nightOf(c.start_utc) === 'hier soir' ? 'ce soir' : 'cette nuit', avg: c.avg10, vals: games.map((g) => g.pts) });
  if (dry) return { dry: true, text, options };
  const minutes = Math.min(720, Math.floor((new Date(c.start_utc).getTime() - Date.now()) / 6e4) - 5);
  const envoi = await tweetUnique(`sondage:${today}`, text, { poll: { options, duration_minutes: minutes },
    apres: (id) => sql.query(`INSERT INTO x_poll (day, tweet_id, pid, name, league, stat, gid, line, kind) VALUES ($1, $2, $3, $4, 'nba', 'pts', $5, $6, 'tranches') ON CONFLICT DO NOTHING`, [today, id, c.player_id, c.name, String(c.game_id), ranges.join(',')]) });
  return envoi ? { tweet: envoi.id, joueur: c.name } : DEJA;
}
// Votes d'un sondage terminé, lus une seule fois sur X puis gardés en base ([] : illisibles)
async function pollVotes(ids) {
  const got = await xPollVotes(ids, process.env);
  for (const id of ids) await sql.query(`UPDATE x_poll SET votes = $2 WHERE tweet_id = $1`, [id, JSON.stringify(got[id] || [])]);
  return got;
}

// Réponse au sondage de la veille : qui avait raison, avec la performance réelle (en réponse au sondage)
async function xPollAnswer(dry) {
  await sql.query(POLL_COLS);
  const today = usDate();
  const rows = await sql.query(`SELECT day::text AS day, tweet_id, pid, name, league, stat, thr, gid, line, kind, votes FROM x_poll WHERE day < $1 AND day >= $1::date - 1 AND answer_id IS NULL AND tweet_id IS NOT NULL ORDER BY day DESC`, [today]);
  const out = [];
  for (const r of rows) {
    let { league, stat, thr, gid, line } = r;
    if (!stat) { // sondages publiés avant l'ajout des colonnes : on retrouve la série dans les cartes du jour
      const [m] = await sql.query(`SELECT e, p.league FROM x_cards p, jsonb_array_elements(p.picks) e WHERE p.day = $1 AND (e->>'pid')::int = $2 LIMIT 1`, [r.day, r.pid]);
      if (!m) { out.push({ day: r.day, skip: 'série introuvable' }); continue; }
      league = m.league; stat = m.e.stat; thr = m.e.thr; gid = m.e.gid;
    }
    thr = Number(thr);
    let g, val, unit;
    if (league === 'nba') {
      // sans statistiques : soit il n'a pas joué (la feuille de match existe), soit le match a changé de date
      [g] = await sql.query(`SELECT pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk, g.start_utc, g.game_date <> $4::date AS reporte, EXISTS (SELECT 1 FROM player_games x WHERE x.game_id = g.id) AS feuille
        FROM games g LEFT JOIN player_games pg ON pg.game_id = g.id AND pg.player_id = $2 AND pg.minutes > 0
        WHERE g.id = $1 AND (pg.game_id IS NOT NULL OR $3)`, [gid, r.pid, r.kind === 'tranches', r.day]);
      if (g && g.pts == null && !g.feuille && !g.reporte) g = null; // résultat pas encore là
      if (g) { val = g.pts == null ? null : STATS[stat].val(g); unit = STATS[stat].short; }
    } else {
      const [col, w] = NHL_COL[stat] || [];
      if (col) { [g] = await sql.query(`SELECT goals, assists, points, sog FROM nhl_player_games WHERE game_id = $1 AND player_id = $2`, [gid, r.pid]); if (g) { val = g[col]; unit = val > 1 ? w + 's' : w; } }
    }
    if (!g) { out.push({ day: r.day, attente: 'résultat pas encore là' }); continue; }
    const ok = val >= thr, who = String(r.name).trim().split(/\s+/).slice(-1)[0];
    let votes = r.votes;
    if (r.kind === 'tranches' && !votes && !dry) votes = (await pollVotes([r.tweet_id]).catch(() => ({})))[r.tweet_id];
    const text = r.kind === 'tranches' ? pollAnswerTweet({ name: r.name, val, ranges: line.split(',').map(Number), votes, when: nightOf(g.start_utc), reporte: g.reporte })
      : r.kind === 'pm'
      ? `🗳️ Réponse au sondage d'hier : ${r.name}, plus ou moins de ${line} ?\n\n${ok ? '📈 Les « Plus » avaient raison' : '📉 Les « Moins » avaient raison'} : ${who} termine avec ${val} ${statName(stat, val)}.\n\nNouveau sondage ce soir.\n\nStats informatives, pas un conseil de pari.`
      : `🗳️ Réponse au sondage d'hier : ${r.name}${line ? ' : ' + line : ''} ?\n\n${ok ? '✅ Les « Oui » avaient raison' : '❌ Les « Non » avaient raison'} : ${who} termine avec ${val} ${unit} (palier ${thr}+).\n\n${ok ? 'Bravo à ceux qui y ont cru.' : 'Bien vu pour ceux qui ont voté Non.'} Nouveau sondage ce soir.\n\nStats informatives, pas un conseil de pari.`;
    if (dry) { out.push({ dry: true, day: r.day, text }); continue; }
    const envoi = await tweetUnique(`reponse:${r.day}`, text, { reply: r.tweet_id, apres: (id) => sql.query(`UPDATE x_poll SET answer_id = $2 WHERE day = $1`, [r.day, id ?? 'inconnu']) });
    out.push(envoi ? { day: r.day, tweet: envoi.id } : { day: r.day, skip: DEJA });
  }
  return out.length ? out : 'rien à répondre';
}

// ---- Lignes du soir : un visuel par ligue et par jour, et le bilan du lendemain ----
const ALGO_SLOT = { nba: '18:00', nhl: '20:00' }; // heure de Paris
const shortName = (n) => String(n).trim().split(/\s+/).slice(1).join(' ') || n;
const algoCardsOf = (rows, league) => rows.map((r) => {
  const nhl = league === 'nhl';
  return pourImage({ name: r.name, league, team: r.team, opp: r.opp, home: r.home, hour: hourFR(r.start_utc), start: r.start_utc,
    photo: nhl ? `https://assets.nhle.com/mugs/nhl/latest/${r.player_id}.png` : `https://cdn.nba.com/headshots/nba/latest/1040x760/${r.player_id}.png`, photo2: nhl ? `https://assets.nhle.com/mugs/nhl/20252026/${r.team}/${r.player_id}.png` : null,
    stat: r.stat, thr: r.line, side: r.side, line: texteLigne(r), l10: r.l10, n10: r.n10, avg: r.avg10, proj: r.proj, prob: r.p, pid: r.player_id, gid: String(r.game_id), hist: r.vals });
});
async function xAlgo(league, dry) {
  await xTables(); await algoTables();
  const [cfg] = await sql.query(`SELECT enabled FROM x_config WHERE league = $1`, [league]);
  if (!dry && !cfg?.enabled) return 'désactivé';
  const today = usDate(), slot = ALGO_SLOT[league], at = league === 'nba' ? await slotFor(today, slot, 60) : slotMs(today, slot);
  if (!at) return 'pas de match';
  const [done] = await sql.query(`SELECT 1 FROM x_cards WHERE league = $1 AND day = $2 AND key = 'algo'`, [league, today]);
  if (done && !dry) return 'déjà fait';
  if (!dry && Date.now() < at) return `prévu à ${hourFR(at)}`;
  if (!dry && Date.now() > at + 4 * 3600e3) return 'créneau passé'; // pas de tweet en pleine nuit si le créneau a été manqué
  if (!dry && league === 'nba') await absences();
  const rows = await algoRows(today, { league, limit: 4, future: true });
  if (rows.length < 3) return `pas assez de lignes (${rows.length})`;
  const suivi = (await settled().catch(() => [])).filter((r) => r.league === league && r.side); // toutes les lignes déjà jugées, de la plus récente à la plus ancienne
  const st = { league, key: 'algo', title: 'Plus ou moins ?', slot, cards: algoCardsOf(rows, league), dateTxt: dayFR(today), bilan: suivi.length ? { ok: suivi.filter((r) => r.ok).length, n: suivi.length, depuis: shortDay(suivi[suivi.length - 1].day) } : null };
  const text = algoTweet(st, suivi, today);
  const png = await renderCards(st);
  if (dry) return { dry: true, bytes: png.length, text, lignes: st.cards.map((c) => `${c.name} : ${c.line} (${Math.round(c.prob * 100)} %, projection ${c.proj})`) };
  // les lignes sont enregistrées avant l'envoi : une ligne publiée est toujours comptée dans les résultats, même si la base ou X flanche ensuite
  const envoi = await tweetUnique(`lignes:${league}:${today}`, text, { png,
    avant: async () => { for (const [i, c] of st.cards.entries()) await sql.query(`INSERT INTO algo_picks (day, rank, pid, name, stat, thr, p, gid, side, league) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`, [today, i + 1, c.pid, c.name, c.stat, c.thr, c.prob, c.gid, c.side, league]); },
    annule: () => sql.query(`DELETE FROM algo_picks WHERE day = $1 AND league = $2`, [today, league]),
    apres: (id) => sql.query(`INSERT INTO x_cards (league, day, key, tweet_id, text, slot, picks) VALUES ($1,$2,'algo',$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [league, today, id, text, slot, JSON.stringify(picksOf(st))]) });
  // Plus de réponse avec lien sous les tweets (6 déc. 2026) : une impression par réponse, crédits X perdus pour rien
  return envoi ? { tweet: envoi.id } : DEJA;
}
// Stats X des bilans, sondages, bilans de la semaine et réponses avec lien (colonnes ajoutées le 30 nov. 2026)
async function xCollectOthers() {
  let n = 0;
  for (const t of ['algo_recaps', 'algo_weeks', 'x_poll', 'x_reply']) {
    const rows = await sql.query(`SELECT tweet_id FROM ${t} WHERE tweet_id IS NOT NULL AND measured_at IS NULL AND ts < now() - interval '20 hours' AND ts > now() - interval '7 days' LIMIT 50`);
    if (!rows.length) continue;
    for (const tw of (await xMetrics(rows.map((r) => r.tweet_id), process.env)) || []) {
      const m = tw.public_metrics || {};
      await sql.query(`UPDATE ${t} SET impressions=$2, likes=$3, reposts=$4, replies=$5, bookmarks=$6, measured_at=now() WHERE tweet_id=$1`,
        [tw.id, m.impression_count ?? 0, m.like_count ?? 0, m.retweet_count ?? 0, m.reply_count ?? 0, m.bookmark_count ?? 0]);
      n++;
    }
  }
  await sql.query(POLL_COLS);
  const polls = await sql.query(`SELECT tweet_id FROM x_poll WHERE tweet_id IS NOT NULL AND votes IS NULL AND ts < now() - interval '20 hours' ORDER BY ts DESC LIMIT 50`);
  if (polls.length) await pollVotes(polls.map((r) => r.tweet_id));
  return { measured: n, votes: polls.length };
}
// Abonnés du compte, relevés une fois par jour (table x_account) : c'est le chiffre qui dit si les tweets plaisent
async function xAccount(dry) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_account (day date PRIMARY KEY, followers int, following int, tweets int, ts timestamptz DEFAULT now())`);
  const day = parisDate();
  const [done] = await sql.query(`SELECT followers FROM x_account WHERE day = $1`, [day]);
  if (done && !dry) return 'déjà relevé';
  if (!dry && heureParis() > 12) return 'hors créneau'; // lecture payante : quelques essais le matin, pas toute la journée
  const m = (await xMe(process.env)).data?.public_metrics || {}; // sans chiffres, le jour est quand même noté : pas de nouvelle lecture
  if (dry) return { dry: true, day, abonnes: m.followers_count };
  await sql.query(`INSERT INTO x_account (day, followers, following, tweets) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [day, m.followers_count ?? null, m.following_count ?? null, m.tweet_count ?? null]);
  return { abonnes: m.followers_count ?? null };
}

// ---- Tweets pour les fans (lib/xfans.js) : les Français de la nuit le matin, le top TTFL avant les matchs ----
async function xFrench(dry, dayOpt) {
  await xTables();
  const day = dayOpt || addDays(usDate(), -1), h = heureParis();
  const [cfg] = await sql.query(`SELECT enabled FROM x_config WHERE league = 'nba'`);
  if (!dry && !cfg?.enabled) return 'désactivé';
  if (!dry && (h < 9 || h > 12)) return 'hors créneau'; // 9 h l'hiver, 10 h l'été (premier passage de la tâche)
  const [done] = await sql.query(`SELECT 1 FROM x_cards WHERE league = 'nba' AND day = $1 AND key = 'fr'`, [day]);
  if (done && !dry) return 'déjà fait';
  // la tâche « daily » n'enregistre la nuit qu'à 9 h UTC : on va chercher ici les feuilles de match qui manquent
  const missing = async () => (await sql.query(`SELECT count(*)::int AS n FROM games g WHERE g.game_date = $1 AND g.game_type IS DISTINCT FROM 'pre' AND NOT EXISTS (SELECT 1 FROM player_games pg WHERE pg.game_id = g.id)`, [day]))[0].n;
  if (!dry && (await missing())) { await ingestPending(40); if (h < 11 && (await missing())) return 'résultats incomplets'; } // après 11 h, un match reporté ne bloque plus
  const rows = await frenchNight(sql, day);
  if (!frWorth(rows)) return `rien à raconter (${rows.length} Français)`;
  const order = frOrder(rows), text = frTweet(rows, { ask: Math.floor(Date.parse(day) / 864e5) % 2 === 1 }); // la question tombe les matins où les lignes du soir n'en posent pas
  const png = await renderFr(order, `nuit ${semaineTxt(day, addDays(day, 1))}`, (t) => couleur('nba', t));
  if (dry) return { dry: true, day, text, bytes: png.length };
  const envoi = await tweetUnique(`francais:${day}`, text, { png, apres: (id) => sql.query(`INSERT INTO x_cards (league, day, key, tweet_id, text, slot) VALUES ('nba', $1, 'fr', $2, $3, '09:00') ON CONFLICT DO NOTHING`, [day, id, text]) });
  return envoi ? { tweet: envoi.id } : DEJA;
}
async function xTtfl(dry, dayOpt) {
  await xTables();
  const day = dayOpt || usDate();
  const [cfg] = await sql.query(`SELECT enabled FROM x_config WHERE league = 'nba'`);
  if (!dry && !cfg?.enabled) return 'désactivé';
  const [done] = await sql.query(`SELECT 1 FROM x_cards WHERE league = 'nba' AND day = $1 AND key = 'ttfl'`, [day]);
  if (done && !dry) return 'déjà fait';
  const at = await slotFor(day, '17:00', 90);
  if (!at) return 'pas de match';
  if (!dry && Date.now() < at) return `prévu à ${hourFR(at)}`;
  if (!dry && Date.now() > at + 3 * 3600e3) return 'créneau passé';
  if (!dry) await absences();
  const top = await ttflTop(sql, day, { limit: 10, after: dayOpt ? null : new Date().toISOString() });
  if (top.length < 5) return `pas assez de joueurs (${top.length})`;
  const n = Math.floor(Date.parse(day) / 864e5), tag = n % 2 === 0, ask = Math.floor(n / 2) % 2 === 0; // #TTFL un jour sur deux, question deux jours sur quatre : les deux effets se mesurent séparément
  const text = ttflTweet(top, { tag, ask }), png = await renderTtfl(top, dayFR(day), (t) => couleur('nba', t));
  if (dry) return { dry: true, day, text, bytes: png.length };
  const envoi = await tweetUnique(`ttfl:${day}`, text, { png, apres: (id) => sql.query(`INSERT INTO x_cards (league, day, key, tweet_id, text, slot, variant) VALUES ('nba', $1, 'ttfl', $2, $3, '17:00', $4) ON CONFLICT DO NOTHING`, [day, id, text, `${tag ? '#TTFL' : 'sans #TTFL'}, ${ask ? 'question' : 'joueur en forme'}`]) });
  return envoi ? { tweet: envoi.id } : DEJA;
}
// Bilan des lignes de la veille : image ✅/❌ + total depuis le lancement, ratés compris
async function xAlgoRecap(league, dry) {
  await algoTables();
  const today = usDate();
  const [row] = await sql.query(`SELECT p.day::text AS day, bool_or(p.side IS NULL) AS old FROM algo_picks p WHERE p.league = $2 AND p.day < $1 AND p.day >= $1::date - 3 AND NOT EXISTS (SELECT 1 FROM algo_recaps r WHERE r.day = p.day AND r.league = p.league) GROUP BY p.day ORDER BY p.day DESC LIMIT 1`, [today, league]);
  if (!row) return 'rien à résumer';
  const [picks, all, [cnt]] = await Promise.all([settled({ day: row.day, old: true }), settled({ old: row.old }), sql.query(`SELECT count(*)::int AS n FROM algo_picks WHERE day = $1 AND league = $2`, [row.day, league])]);
  const mine = picks.filter((k) => k.league === league);
  if (mine.length < Math.min(3, cnt.n)) return { attente: 'résultats incomplets', n: mine.length };
  const label = (k) => (k.side ? lineText({ side: k.side, line: k.thr, stat: k.stat }) : `${Number(k.thr)}+ ${STATS[k.stat]?.short || k.stat}`);
  const ok = mine.filter((k) => k.ok).length, tot = all.filter((k) => k.league === league && (row.old ? !k.side : !!k.side));
  const tok = tot.filter((k) => k.ok).length, emoji = league === 'nhl' ? '🏒' : '🏀', tags = league === 'nhl' ? '#NHL #TeamParieur' : '#NBA #TeamParieur';
  const total = tot.length >= 8 ? `Depuis le lancement : ${tok}/${tot.length} (${Math.round(tok / tot.length * 100)} %), ratés compris.` : `Depuis le lancement : ${tok}/${tot.length}, ratés compris.`;
  // X refuse > 280 caractères sans Premium (403) : on essaie des versions de plus en plus courtes, comptées façon X (emoji = 2)
  const xLen = (t) => [...t].reduce((n, ch) => n + (ch.codePointAt(0) > 0x1100 ? 2 : 1), 0);
  const head = `${emoji} Bilan des lignes ${league.toUpperCase()} d'hier : ${ok}/${mine.length}`;
  const totalShort = `Depuis le lancement : ${tok}/${tot.length}`;
  const mk = (nameOf, lblOf, tot_, tg) => `${head}\n\n${mine.map((k) => `${k.ok ? '✅' : '❌'} ${nameOf(k)} : ${lblOf(k)} → ${k.val}`).join('\n')}\n\n${tot_ ? tot_ + '\n' : ''}${tg}`; // pas de mention « stats informatives » sur les bilans : hashtags pour la portée
  const fullName = (k) => shortName(k.name), lastName = (k) => shortName(k.name).split(' ').slice(-1)[0];
  const compact = (k) => (k.side ? `${k.side === 'moins' ? '-' : '+'}${fr1(k.thr)} ${STATS[k.stat]?.short || k.stat}` : label(k));
  const variants = [
    () => mk(fullName, label, total, tags), () => mk(lastName, label, total, tags), () => mk(lastName, label, totalShort, tags),
    () => mk(lastName, compact, totalShort, tags), () => mk(lastName, compact, '', tags),
  ];
  let text = '';
  for (const v of variants) { text = v(); if (xLen(text) <= 280) break; }
  if (xLen(text) > 280) text = `${head}\n\n${tags}`; // dernier recours : le détail est dans l'image
  const items = mine.map((k) => ({ name: k.name, ok: k.ok, val: k.val, short: statName(k.stat, k.val), goal: label(k) }));
  let png = null; try { png = await renderRecap(league, items, dayFR(row.day), ['lignes', ok > 1 ? 'justes' : 'juste'], row.old ? null : { ok: tok, n: tot.length }); } catch (e) { console.error('bilan lignes', e); }
  if (dry) return { dry: true, day: row.day, text, longueur: text.length, bytes: png?.length };
  const envoi = await tweetUnique(`bilan:${league}:${row.day}`, text, { png, apres: (id) => sql.query(`INSERT INTO algo_recaps (day, league, tweet_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [row.day, league, id]) });
  return envoi ? { tweet: envoi.id } : DEJA;
}
// Bilan de la semaine (le lundi, heure de Paris) : les lignes NBA des 7 derniers jours, jour par jour. Même total que la page Résultats
const parisDate = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(t));
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
async function xAlgoWeek(dry, force) {
  await algoTables();
  await sql.query(`CREATE TABLE IF NOT EXISTS algo_weeks (week date PRIMARY KEY, tweet_id text, ts timestamptz DEFAULT now())`);
  const today = parisDate();
  if (!dry && !force && new Date(today + 'T12:00:00Z').getUTCDay() !== 1) return 'le lundi seulement';
  const from = addDays(today, -7), to = addDays(today, -1);
  const [done] = await sql.query(`SELECT 1 FROM algo_weeks WHERE week = $1`, [from]);
  if (done && !dry) return 'déjà fait';
  const [cfg] = await sql.query(`SELECT bool_or(enabled) AS on FROM x_config`);
  if (!dry && !cfg?.on) return 'désactivé';
  const all = (await settled()).filter((r) => r.league === 'nba'), rows = all.filter((r) => r.day >= from && r.day <= to);
  if (rows.length < 8) return `pas assez de lignes cette semaine (${rows.length})`;
  const cnt = (a) => ({ ok: a.filter((r) => r.ok).length, n: a.length }), week = cnt(rows), total = cnt(all);
  const byDay = new Map(); for (const r of [...rows].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.league < b.league ? -1 : a.league > b.league ? 1 : a.rank - b.rank))) { if (!byDay.has(r.day)) byDay.set(r.day, []); byDay.get(r.day).push(r.ok); }
  const days = [...byDay].map(([d, marks]) => ({ label: new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric' }).format(new Date(d + 'T12:00:00Z')), marks }));
  const text = weekTweet(rows, week, total, from, to, all[all.length - 1].day);
  let png = null; try { png = await renderWeek(days, week, total, semaineTxt(from, to)); } catch (e) { console.error('bilan semaine', e); }
  if (dry) return { dry: true, semaine: `${from} → ${to}`, text, longueur: text.length, bytes: png?.length, jours: days.map((d) => `${d.label} ${d.marks.filter(Boolean).length}/${d.marks.length}`) };
  const envoi = await tweetUnique(`semaine:${from}`, text, { png, apres: (id) => sql.query(`INSERT INTO algo_weeks (week, tweet_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [from, id]) });
  return envoi ? { tweet: envoi.id } : DEJA;
}
// Tweets en cartes : une image 2x2 par thème, créneaux fixes (heure de Paris)
async function xCards(league, dry, only) {
  await xTables();
  await sql.query(`CREATE TABLE IF NOT EXISTS x_config (league text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false, test_once boolean NOT NULL DEFAULT false)`);
  const [cfg] = await sql.query(`SELECT enabled, test_once FROM x_config WHERE league = $1`, [league]);
  if (!dry && !cfg?.enabled && !cfg?.test_once) return 'désactivé';
  const today = usDate();
  const src = league === 'nba' ? await nbaVisual() : await nhlVisualSource();
  if (src.day !== today) return `pas de match (prochain : ${src.day})`;
  const done = await sql.query(`SELECT key FROM x_cards WHERE league = $1 AND day = $2`, [league, today]);
  const sets = planSets(league, src.cards).filter((st) => !done.some((d) => d.key === st.key) && (!only || only === st.key));
  const out = {};
  for (const st of sets) {
    if (!dry && Date.now() < slotMs(today, st.slot)) { out[st.key] = `prévu à ${st.slot}`; continue; }
    st.dateTxt = dayFR(today); st.cards = st.cards.map(pourImage);
    const text = cardsTweet(st);
    if (dry) { try { await loadHist(sql, league, st.cards, STATS); } catch {} const png = await renderCards(st); out[st.key] = { dry: true, bytes: png.length, text, joueurs: st.cards.map((c) => c.name) }; continue; }
    // une seule publication par passage du cron (évite les rafales)
    try { await loadHist(sql, league, st.cards, STATS); } catch {}
    const png = await renderCards(st);
    const envoi = await tweetUnique(`cartes:${league}:${today}:${st.key}`, text, { png,
      apres: (id) => sql.query(`INSERT INTO x_cards (league, day, key, tweet_id, text, slot, picks) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, [league, today, st.key, id, text, st.slot, JSON.stringify(picksOf(st))]) });
    if (!envoi) { out[st.key] = DEJA; continue; }
    // réponse avec lien retirée (16 nov. 2026) : trop peu d'impressions
    if (cfg?.test_once) await sql.query(`UPDATE x_config SET test_once = false WHERE league = $1`, [league]);
    out[st.key] = { tweet: envoi.id };
    break;
  }
  return Object.keys(out).length ? out : 'rien à publier';
}

const NHL_COL = { g: ['goals', 'but'], a: ['assists', 'passe'], p: ['points', 'point'], sog: ['sog', 'tir'] };
async function xRecap(league, dry) {
  const today = usDate();
  let [row] = await sql.query(`SELECT p.day::text AS day, jsonb_agg(e) AS picks FROM x_cards p, jsonb_array_elements(p.picks) e WHERE p.league = $1 AND p.key <> 'algo' AND p.day < $2 AND NOT EXISTS (SELECT 1 FROM x_recaps r WHERE r.league = p.league AND r.day = p.day) GROUP BY p.day ORDER BY p.day DESC LIMIT 1`, [league, today]);
  if (!row) [row] = await sql.query(`SELECT p.day::text AS day, p.picks FROM x_posts p WHERE p.league = $1 AND p.picks IS NOT NULL AND p.day < $2 AND NOT EXISTS (SELECT 1 FROM x_recaps r WHERE r.league = p.league AND r.day = p.day) ORDER BY p.day DESC LIMIT 1`, [league, today]);
  if (!row) return 'rien à résumer';
  const items = [];
  for (const k of row.picks) {
    let g;
    if (league === 'nba') [g] = await sql.query(`SELECT pts, reb, ast, tpm, stl, blk FROM player_games WHERE game_id = $1 AND player_id = $2 AND minutes > 0`, [k.gid, k.pid]);
    else [g] = await sql.query(`SELECT goals, assists, points FROM nhl_player_games WHERE game_id = $1 AND player_id = $2`, [k.gid, k.pid]);
    if (!g) { items.push({ name: k.name, ok: null }); continue; }
    if (league === 'nba') { const v = STATS[k.stat].val(g); items.push({ name: k.name, ok: v >= k.thr, val: v, short: STATS[k.stat].short, unit: STATS[k.stat].short, thr: k.thr }); }
    else { const [col, w] = NHL_COL[k.stat]; const v = g[col]; items.push({ name: k.name, ok: v >= k.thr, val: v, short: v > 1 ? w + 's' : w, unit: k.thr > 1 ? w + 's' : w, thr: k.thr }); }
  }
  const played = items.filter((i) => i.ok !== null).length;
  if (played < 3) return { attente: 'résultats incomplets', played };
  const text = recapTweet(league, items);
  let png = null; try { png = await renderRecap(league, items, dayFR(row.day)); } catch (e) { console.error('bilan image', e); }
  if (dry) return { dry: true, day: row.day, text, bytes: png?.length };
  const envoi = await tweetUnique(`series:${league}:${row.day}`, text, { png, apres: (id) => sql.query(`INSERT INTO x_recaps (league, day, tweet_id, text) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [league, row.day, id, text]) });
  return envoi ? { tweet: envoi.id, text } : DEJA;
}
async function xNews(dry) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_news (key text PRIMARY KEY, tweet_id text, ts timestamptz DEFAULT now())`);
  const posted = await sql.query(`SELECT key, ts FROM x_news ORDER BY ts DESC`);
  const item = NEWS_LIST.find((n) => !posted.some((p) => p.key === n.key));
  if (!item) return 'rien en attente';
  const h = new Date().getUTCHours(), last = posted[0] ? Date.now() - new Date(posted[0].ts).getTime() : Infinity;
  const today = posted.filter((p) => Date.now() - new Date(p.ts).getTime() < 24 * 36e5).length;
  const png = await renderNews(item);
  const text = item.tweet.length <= 250 ? item.tweet + '\n#NBA #NHL' : item.tweet;
  if (dry) return { dry: true, next: item.key, bytes: png.length, text, attente_h: Math.max(0, 4 - last / 36e5) };
  if (h < (item.minUtc ?? 9) || h > 20) return 'hors créneau';
  if (last < 4 * 36e5) return 'trop tôt (espacement 4 h)';
  if (today >= 2) return 'quota du jour atteint (2)';
  const envoi = await tweetUnique(`nouveaute:${item.key}`, text, { png, apres: (id) => sql.query(`INSERT INTO x_news (key, tweet_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [item.key, id]) });
  return envoi ? { tweet: envoi.id, key: item.key } : DEJA;
}
// Tweet quotidien du Défi du soir (une fois par jour, avant les matchs) : donne envie de s'inscrire
const DEFI_TWEETS = [
  '🃏 Le Défi du soir est ouvert.\n\nChoisis ton niveau : Commun (Plus/Moins), Rare, Épique, Légendaire, ou Ultra légendaire si tu trouves le chiffre pile. Plus c\'est précis, plus la carte est rare.\n\n100 % gratuit, sans mise. Lien en bio 👇\n#TeamParieur #NBA #DéfiPickDuSoir',
  '🎯 Peux-tu trouver le chiffre exact ?\n\nDans le Défi du soir, un pronostic pile sur les points, rebonds ou passes d\'un joueur = carte Ultra légendaire.\n\nGratuit, sans mise, des pronostics chaque jour. Lien en bio 👇\n#TeamParieur #NBA #DéfiPickDuSoir',
  '🏀🏒 Ce soir : des pronostics NBA et NHL à poser sur le Défi du soir.\n\nPlus ta prédiction est serrée, plus ta carte est rare. Commun, Rare, Épique, Légendaire, Ultra.\n\nGratuit, sans mise. Lien en bio 👇\n#TeamParieur #NBA #DéfiPickDuSoir',
  '🃏 Une carte à collectionner par pronostic juste.\n\nTu annonces 10 rebonds ? En Rare, 7 à 13 rebonds suffisent. En Légendaire, la marge est bien plus serrée.\n\nLe Défi du soir est gratuit, sans mise. Lien en bio 👇\n#TeamParieur #NBA #DéfiPickDuSoir',
  '🔥 Qui va réussir son Ultra légendaire ce soir ?\n\nLe Défi du soir : pose tes pronostics avant le début des matchs, récupère tes cartes demain matin.\n\nGratuit, sans mise, sans e-mail. Lien en bio 👇\n#TeamParieur #NBA #DéfiPickDuSoir',
];
async function xDefi(dry) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_defi (day date PRIMARY KEY, tweet_id text, ts timestamptz DEFAULT now())`);
  const today = usDate();
  const [done] = await sql.query(`SELECT tweet_id FROM x_defi WHERE day = $1`, [today]);
  if (done) return 'déjà publié';
  const src = await nbaVisual();
  const nh = await nhlVisualSource().catch(() => null);
  if (src.day !== today && nh?.day !== today) return 'pas de match aujourd\'hui';
  const n = Math.floor(Date.parse(today) / 864e5);
  const text = DEFI_TWEETS[n % DEFI_TWEETS.length];
  const item = NEWS_LIST.find((x) => x.key.startsWith('defi-'));
  const png = await renderNews(item);
  if (dry) return { dry: true, text, bytes: png.length };
  const h = new Date().getUTCHours();
  if (h < 15 || h > 20) return 'hors créneau (15h-20h UTC)';
  const envoi = await tweetUnique(`defi:${today}`, text, { png, apres: (id) => sql.query(`INSERT INTO x_defi (day, tweet_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [today, id]) });
  return envoi ? { tweet: envoi.id } : DEJA;
}
// Rythme quotidien (déc. 2026), heure de Paris : Français de la nuit 9 h, réponse au sondage 10 h, top TTFL 17 h, lignes du soir 18 h, sondage 19 h,
// et le lundi le bilan de la semaine. #TeamParieur reste sur les lignes seulement : il apporte les vues mais aucune réaction (audit du 25 déc. 2026).
// Ne partent plus tout seuls, mais restent disponibles à la main : cartes de séries (/run?job=xcards-nba), bilan quotidien des lignes (/run?job=xalgorecap).
async function xTick() {
  await xTables();
  const out = {}, h = heureParis();
  const run = async (key, f) => { try { out[key] = await f(); } catch (e) { out[key] = { error: String(e).slice(0, 300) }; } };
  for (const [key, f] of [['collect', xCollect], ['collect_cards', xCollectCards], ['collect_autres', xCollectOthers], ['compte', () => xAccount(false)]]) await run(key, f);
  const series = (league) => async () => ((await sql.query(`SELECT enabled FROM x_config WHERE league = $1`, [league]))[0]?.enabled ? xRecap(league, false) : 'désactivé'); // solde des dernières cartes de séries
  // Un seul tweet par passage : dès qu'un tweet part, les suivants attendent la demi-heure d'après. D'abord ceux qui doivent sortir avant les matchs.
  for (const [key, heure, f] of [
    ['ttfl', 0, () => xTtfl(false)], ['lignes_nba', 0, () => xAlgo('nba', false)], // lignes NHL arrêtées (16 nov. 2026) : tirs cadrés non proposés en France
    ['sondage', 19, () => xPoll(false)], ['francais', 9, () => xFrench(false)], ['reponse_sondage', 10, () => xPollAnswer(false)], ['bilan_semaine', 11, () => xAlgoWeek(false)],
    ['bilan_series_nba', 9, series('nba')], ['bilan_series_nhl', 9, series('nhl')], ['news', 10, () => xNews(false)],
  ]) {
    if (h < heure) continue;
    await run(key, f);
    if (JSON.stringify(out[key] ?? null).includes('"tweet"')) break;
  }
  return out;
}

// Publication X du Top 5 du soir (une fois par jour et par ligue, activable dans x_config)
async function xPost(league, dry, slot) {
  await sql.query(`CREATE TABLE IF NOT EXISTS x_config (league text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false, test_once boolean NOT NULL DEFAULT false)`);
  await xTables();
  const [cfg] = await sql.query(`SELECT enabled, test_once FROM x_config WHERE league = $1`, [league]);
  if (!dry && !cfg?.enabled && !cfg?.test_once) return { skipped: 'publication désactivée' };
  const fresh = {};
  try { if (league === 'nba') { fresh.injuries = await syncInjuries(); fresh.trends = await buildTrends(); } else { fresh.injuries = await nhlInjuries(); fresh.trends = await nhlTrends(); } }
  catch (e) { fresh.error = String(e).slice(0, 200); }
  const src = league === 'nba' ? await nbaVisual() : await nhlVisualSource();
  if (src.day !== usDate()) return { skipped: `pas de match ${league} aujourd'hui (prochain : ${src.day})` };
  const now = Date.now();
  src.top = src.top.filter((r) => !r.start || new Date(r.start).getTime() > now);
  if (src.top.length < 3) return { skipped: 'moins de 3 séries avant le début des matchs' };
  const [done] = await sql.query(`SELECT tweet_id FROM x_posts WHERE league = $1 AND day = $2`, [league, src.day]);
  if (done && !dry) return { skipped: 'déjà publié', tweet: done.tweet_id };
  src.dateTxt = dayFR(src.day);
  const png = await renderPng(src, 'post');
  const text = tweetText(src);
  if (dry) return { dry: true, day: src.day, bytes: png.length, text, fresh };
  const envoi = await tweetUnique(`top5:${league}:${src.day}`, text, { png,
    apres: (id) => sql.query(`INSERT INTO x_posts (league, day, tweet_id, text, slot, picks) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`, [league, src.day, id, text, slot || null, JSON.stringify(src.top.map((r) => ({ name: r.name, cat: r.cat, pid: r.pid, stat: r.stat, thr: r.thr, gid: r.gid })))]) });
  if (!envoi) return { skipped: DEJA };
  if (cfg?.test_once) await sql.query(`UPDATE x_config SET test_once = false WHERE league = $1`, [league]);
  return { tweet: envoi.id, bytes: png.length, text };
}

// Fige les lignes des matchs à venir (ce soir) pour les pages match (résultat réel comparé à la ligne d'avant-match)
async function freezeLines() {
  const out = {};
  for (const lg of ['nba']) { try { out[lg] = await saveLines(lg); } catch (e) { out[lg] = { error: String(e) }; } }
  return out;
}

// Durées de conservation annoncées sur /confidentialite
async function menage() {
  await sql.query(`DELETE FROM page_views WHERE day < current_date - 395`);
  await sql.query(`UPDATE ideas SET vh = NULL WHERE vh IS NOT NULL AND ts < now() - interval '1 day'`);
  await sql.query(`DELETE FROM ideas WHERE ts < now() - interval '12 months'`);
  return { ok: true };
}

async function runJob(job, q) {
  const out = {};
  if (job === 'daily') {            // matin (heure FR) : calendrier, résultats de la nuit, absents, séries, lignes
    Object.assign(out, await etapes([['schedule', syncSchedule], ['boxscores', () => ingestPending(80)], ['injuries', syncInjuries], ['trends', () => buildTrends()], ['nhl', nhlDaily], ['lines', freezeLines], ['menage', menage]]));
    verifier(out);
  } else if (job === 'evening') {   // avant les matchs : absents à jour, séries et lignes recalculées
    Object.assign(out, await etapes([['injuries', syncInjuries], ['trends', () => buildTrends()], ['nhl', () => etapes([['injuries', nhlInjuries], ['trends', () => nhlTrends()]])], ['lines', freezeLines]]));
    verifier(out);
  }
  else if (job === 'lines') out.lines = await freezeLines();
  else if (job === 'nhlboot') Object.assign(out, await nhlBootstrap());
  else if (job === 'nhlback') { out.back = await nhlBackfill(+q.get('season'), +q.get('from'), +q.get('to')); out.trends = await nhlTrends(); }
  else if (job === 'nhldaily') out.nhl = await nhlDaily();
  else if (job === 'nhltrends') out.nhl = await nhlTrends(); else if (job === 'bootstrap') Object.assign(out, await bootstrap());
  else if (job === 'schedule') out.schedule = await syncSchedule();
  else if (job === 'boxscores') out.boxscores = await ingestPending(+q.get('limit') || 60);
  else if (job === 'backfill') out.backfill = await backfill(+q.get('season'), +q.get('from'), +q.get('to'));
  else if (job === 'injuries') out.injuries = await syncInjuries();
  else if (job === 'trends') out.trends = await buildTrends(q.get('date') || undefined);
  else if (job === 'pagecheck') {   // rend les pages principales et note leur taille (contrôle)
    const [j] = await sql.query(`SELECT slug FROM players ORDER BY last_game_date DESC NULLS LAST LIMIT 1`), [h] = await sql.query(`SELECT slug FROM nhl_players WHERE on_roster ORDER BY last_game_date DESC NULLS LAST LIMIT 1`);
    Object.assign(out, await controle(['/', '/algo', '/fiabilite', '/matchs-nba-ce-soir', '/joueurs', '/nhl/joueurs', '/classement', '/nhl/classement', '/nhl', '/equipe/celtics', '/nhl/equipe/kraken', ...(j ? [`/joueur/${j.slug}`] : []), ...(h ? [`/nhl/joueur/${h.slug}`] : [])]));
  }
  else if (job === 'xtick') { out.absences = await absencesFraiches(); out.x = await xTick(); out.maj = await majLignes(usDate(), absences).catch((e) => ({ error: String(e).slice(0, 300) })); } // toutes les 30 min en journée : absences à jour pour le site et les lignes de 18 h
  else if (/^xcards-(nba|nhl)$/.test(job)) out.cards = await xCards(job.slice(7), q.get('post') !== '1', q.get('set') || undefined);
  else if (job === 'xplan') { await xTables(); for (const lg of ['nba', 'nhl']) { const src = lg === 'nba' ? await nbaVisual() : await nhlVisualSource(); out[lg] = { day: src.day, first: src.top.map((r) => r.start).sort()[0], ...(await chooseSlot(lg, src)) }; } }
  else if (/^xrecap-(nba|nhl)$/.test(job)) { await xTables(); out.recap = await xRecap(job.slice(7), q.get('post') !== '1'); }
  else if (job === 'xpoll') { out.poll = await xPoll(q.get('post') !== '1'); }
  else if (job === 'xfr') { out.fr = await xFrench(q.get('post') !== '1', q.get('day')); }      // aperçu d'une autre date : &day=AAAA-MM-JJ
  else if (job === 'xttfl') { out.ttfl = await xTtfl(q.get('post') !== '1', q.get('day')); }
  else if (job === 'xaccount') { out.compte = await xAccount(q.get('post') !== '1'); }
  else if (job === 'xalgo') { out.algo = await xAlgo(q.get('league') === 'nhl' ? 'nhl' : 'nba', q.get('post') !== '1'); }
  else if (job === 'xalgoweek') { out.week = await xAlgoWeek(q.get('post') !== '1', q.get('force') === '1'); }
  else if (job === 'xalgorecap') { out.algo = await xAlgoRecap(q.get('league') === 'nhl' ? 'nhl' : 'nba', q.get('post') !== '1'); }
  else if (job === 'xpollanswer') { out.answer = await xPollAnswer(q.get('post') !== '1'); }
  else if (job === 'xdefi') { out.defi = await xDefi(q.get('post') !== '1'); }
  else if (job === 'cotes') out.cotes = await importCotes();
  else if (job === 'xnews') { out.news = await xNews(q.get('post') !== '1'); }
  else if (job === 'lineups') { const { syncLineups } = await import('../lib/lineups.js'); out.lineups = await syncLineups(sql); out.sample = await sql.query(`SELECT name, pct, starter FROM lineups WHERE pct <= 50 LIMIT 12`); }
  else if (job === 'xstats') { await xTables(); out.stats = await xStats(); out.collect = await xCollect(); }
  else if (job === 'xme') out.me = (await xMe(process.env)).data;
  else if (/^x(post|dry)-(nba|nhl)$/.test(job)) { const [, mode, lg] = job.match(/^x(post|dry)-(nba|nhl)$/); out.x = await xPost(lg, mode === 'dry'); }
  else throw new Error(`job inconnu : ${job}`);
  // Après les tweets : si le relevé des cotes traîne ou échoue, tout le reste est déjà fait. La cote d'une ligne arrive au passage qui suit sa publication.
  if (job === 'xtick') out.cotes = await importCotes().catch((e) => ({ error: String(e).slice(0, 300) }));
  return out;
}

// ---------- outils protégés (clé d'administration) ----------
async function audience() {
  const depuis = `FROM page_views WHERE NOT bot AND day >= current_date - 7 GROUP BY 1 ORDER BY vues DESC`;
  await sql.query(`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS src text`);
  const [days, pages, refs, campagnes] = await Promise.all([
    sql.query(`SELECT day::text, count(*)::int AS vues, count(DISTINCT ih)::int AS visiteurs FROM page_views WHERE NOT bot AND ih IS NOT NULL GROUP BY day ORDER BY day DESC LIMIT 14`),
    sql.query(`SELECT path, count(*)::int AS vues ${depuis} LIMIT 15`),
    sql.query(`SELECT coalesce(ref, 'direct') AS source, count(*)::int AS vues ${depuis} LIMIT 10`),
    sql.query(`SELECT src AS campagne, count(*)::int AS vues, count(DISTINCT ih)::int AS visiteurs FROM page_views WHERE NOT bot AND src IS NOT NULL AND day >= current_date - 30 GROUP BY 1 ORDER BY vues DESC LIMIT 20`),
  ]);
  return { days, pages, refs, campagnes };
}
const png = (corps, cache, h = {}) => new Response(corps, { headers: { 'content-type': 'image/png', 'cache-control': cache, ...h } });
const page = (corps) => new Response(corps, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const OUTILS = {
  '/run': async (q) => {
    const job = q.get('job') || 'daily';
    try { const out = await runJob(job, q); await log(job, true, out); return json({ ok: true, job, ...out }); } catch (e) {
      await log(job, false, { error: String(e), ...e.detail }).catch(() => {});
      return json({ ok: false, job, error: String(e), ...e.detail }, 500);
    }
  },
  '/stats': async () => json(await audience()),
  '/ideesdump': async () => json(await sql.query(`SELECT ts, idea, contact FROM ideas ORDER BY id DESC LIMIT 50`)),
  '/xpng': async (q) => { const src = q.get('league') === 'nhl' ? await nhlVisualSource() : await nbaVisual(); src.dateTxt = dayFR(src.day); return png(await renderPng(src, 'post'), 'no-store'); },
};

async function handle(request) {
  const url = new URL(request.url), q = url.searchParams, path = url.pathname.replace(/\/+$/, '') || '/', admin = isAdmin(request, q);

  // Déclencheurs planifiés Neon : POST /cron/<tâche>
  if (request.method === 'POST' && path.startsWith('/cron/')) {
    if (!request.headers.get('x-neon-trigger-invocation-id')) return json({ error: 'forbidden' }, 403);
    const job = path.slice(6);
    try {
      const out = await runJob(job, q);
      await log(job, true, out);
      console.log(`cron ${job} ok`, JSON.stringify(out));
      return json({ ok: true, job, ...out });
    } catch (e) {
      await log(job, false, { error: String(e), ...e.detail }).catch(() => {});
      console.error(`cron ${job} failed`, e);
      return json({ ok: false, error: String(e) }, 500);
    }
  }
  if (Object.hasOwn(OUTILS, path)) return admin ? OUTILS[path](q) : json({ error: 'unauthorized' }, 401);
  if (request.method === 'GET') {
    const m = path.match(/^\/carte\/(nba|nhl)\/([a-z0-9-]{2,60})\.png$/);
    if (m) {
      const corps = await carte(m[1], m[2], Object.hasOwn(STATS, q.get('stat') || '') || ['g', 'a', 'p'].includes(q.get('stat')) ? q.get('stat') : '');
      return corps ? png(corps, 'public, max-age=900', { 'content-disposition': `inline; filename="pickdusoir-${m[2]}.png"` }) : new Response('Pas de carte ce soir pour ce joueur.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (path === '/visuel') return page(await visualPage(url.origin, q));
    if (path === '/nhl/visuel') return page(await nhlVisual(url.origin, q));
  }
  return web(request, { admin });
}

export default {
  async fetch(request) {
    try { return enTetes(await handle(request)); } catch (e) { console.error('erreur', new URL(request.url).pathname, e); return enTetes(json({ error: 'erreur interne' }, 500)); }
  },
};
