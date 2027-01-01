// Textes des tweets automatiques : longueur, noms complets, français correct, hashtags, ton positif, aucun mot qui pousse à parier.
// Lancer : npm test (rien n'est publié, pas de base ni de réseau).
import test from 'node:test';
import assert from 'node:assert/strict';
import { algoTweet, resultsTweet, weekTweet, recapTweet, nbaTags, pollTweet, pollAnswerTweet, pollRanges, rangeText, xLen } from '../lib/xcards.js';
import { frTweet, frOrder, frWorth, ttflTweet, club, nightOf } from '../lib/xfans.js';

const INCITE = /\b(mise[sz]?|miser|cote[s]?|gagne[rz]?|gains?|rentable|garanti|bookmaker|parie[rz]?)\b/i;
// demande de MATT (26 déc. 2026) : un tweet ne dit jamais qu'une ligne va manquer ou a manqué, et chaque tweet a ses hashtags
const NEGATIF = /(?<!\p{L})(rat(e|er|é|ée)s?|pires?|échec|échoué|perdue?s?|tombée?s?|enlèves|convainc le moins)(?!\p{L})/iu;
const check = (t) => {
  assert.ok(xLen(t) <= 280, `${xLen(t)} caractères : ${t}`);
  assert.doesNotMatch(t.replace(/ratés compris/gi, ''), NEGATIF); // « ratés compris » : transparence, permis
  assert.match(t, /#NBA(?!\p{L})/u, `sans hashtag : ${t}`);
  assert.ok((t.match(/#/g) || []).length <= 2, t);
  assert.doesNotMatch(t.replace('Stats, pas un conseil de pari.', ''), INCITE);
  assert.doesNotMatch(t, /undefined|null|NaN|\[object/);
};
const plusDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

// ---------- lignes du soir ----------
const CARDS = [{ name: 'Jalen Brunson', stat: 'pts', side: 'plus', thr: 24.5 }, { name: 'Amen Thompson', stat: 'ra', side: 'moins', thr: 13.5 }, { name: 'Alex Sarr', stat: 'pr', side: 'plus', thr: 17.5 }, { name: 'Alperen Sengun', stat: 'reb', side: 'moins', thr: 10.5 }];
// quatre stats différentes (nbaLines n'en garde qu'une de chaque), avec des noms parmi les plus longs de la ligue
const LONG = [
  { name: 'Shai Gilgeous-Alexander', stat: 'pra', side: 'plus', thr: 41.5 }, { name: 'Karl-Anthony Towns', stat: 'pr', side: 'moins', thr: 38.5 },
  { name: 'Victor Wembanyama', stat: 'pts', side: 'plus', thr: 24.5 }, { name: 'Alperen Sengun', stat: 'ra', side: 'moins', thr: 15.5 },
];
const history = (n, ok, start = '2026-11-14') => Array.from({ length: n }, (_, i) => ({ league: 'nba', side: 'plus', ok: i < ok, day: plusDays(start, Math.floor(i / 4)), name: 'Alex Sarr', stat: 'pts', thr: 11.5, val: i < ok ? 14 : 6 }));

test('lignes du soir : noms complets, stats en toutes lettres et mention légale, tous les jours', () => {
  const firsts = [];
  for (let i = 0; i < 12; i++) for (const cards of [CARDS, LONG]) {
    const t = algoTweet({ league: 'nba', cards }, history(148, 103, plusDays('2026-11-14', i)), plusDays('2026-12-21', i)); // la dernière soirée comptée est toujours celle de la veille
    check(t);
    if (cards === CARDS) firsts.push(t.split('\n')[0].replace(/\d+(er)? (novembre|décembre)|\d+/g, 'N'));
    assert.match(t, /Stats, pas un conseil de pari\./); assert.match(t, /#TeamParieur/);
    for (const c of cards) assert.ok(t.includes(c === LONG[0] ? 'Gilgeous-Alexander' : c.name), t); // les deux hashtags restent : au pire, le nom le plus long perd son prénom
    assert.match(t, cards === CARDS ? /\nJalen Brunson : plus de 24,5 points\nAmen Thompson : moins de 13,5 rebonds \+ passes\nAlex Sarr 🇫🇷 : / : /\nVictor Wembanyama 🇫🇷 : plus de 24,5 points\n/);
  }
  for (let i = 0; i + 6 <= firsts.length; i++) assert.equal(new Set(firsts.slice(i, i + 6)).size, 6, 'la première phrase ne revient pas avant six jours');
});

test('lignes du soir : si un prénom doit sauter, ce n\'est pas celui des noms courants', () => {
  const cards = [{ name: 'Kentavious Caldwell-Pope', stat: 'tpm', side: 'plus', thr: 12.5 }, { name: 'Nickeil Alexander-Walker', stat: 'pra', side: 'moins', thr: 28.5 }, { name: 'Shai Gilgeous-Alexander', stat: 'pr', side: 'moins', thr: 38.5 }, { name: 'Amen Thompson', stat: 'ra', side: 'plus', thr: 15.5 }];
  const t = algoTweet({ league: 'nba', cards }, history(148, 103), '2026-12-21');
  check(t); assert.match(t, /\nAmen Thompson : /); assert.doesNotMatch(t, /Nickeil/);
});

test('lignes du soir : le score affiché est toujours le score complet', () => {
  const rows = history(148, 103), heads = Array.from({ length: 6 }, (_, i) => algoTweet({ league: 'nba', cards: CARDS }, rows, plusDays('2026-12-21', i)).split('\n')[0]);
  const scores = heads.filter((h) => /\d{2}/.test(h));
  assert.equal(scores.length, 2);
  for (const h of scores) assert.match(h, /^(103 lignes justes sur 148 depuis le 14 novembre|Depuis le 14 novembre : 103 lignes justes sur 148)\.$/);
});

test('lignes du soir : pas de score tant qu\'il y a moins de 20 lignes vérifiées', () => {
  for (let i = 0; i < 6; i++) assert.doesNotMatch(algoTweet({ league: 'nba', cards: CARDS }, history(12, 9), plusDays('2026-12-21', i)), /justes|sur \d+/);
});

// ---------- résultats de la veille ----------
const juge = (name, stat, side, thr, val) => ({ name, stat, side, thr, val, ok: side === 'plus' ? val > thr : val < thr });
const NOEL = [juge('Jamal Murray', 'tpm', 'plus', 2.5, 5), juge('Bam Adebayo', 'pr', 'moins', 30.5, 17), juge('Davion Mitchell', 'pts', 'moins', 14.5, 4), juge('Rudy Gobert', 'reb', 'plus', 10.5, 13)]; // les vraies lignes du 25 déc. 2026

test('résultats de la veille : le score du soir et le total complet en tête, puis chaque ligne', () => {
  const t = resultsTweet(NOEL, { ok: 107, n: 152 }, '2026-11-14');
  check(t);
  assert.equal(t, `Résultats d'hier : 4/4 🔥
Depuis le 14 novembre : 107/152.

✅ Jamal Murray : 5 paniers à 3 pts (plus de 2,5)
✅ Bam Adebayo : 17 points + rebonds (moins de 30,5)
✅ Davion Mitchell : 4 points (moins de 14,5)
✅ Rudy Gobert 🇫🇷 : 13 rebonds (plus de 10,5)

#NBA #TeamParieur`);
});

test('résultats de la veille : aucune ligne cachée, même un mauvais soir ou avec un absent', () => {
  const t = resultsTweet([{ name: 'Josh Giddey', stat: 'pa', side: 'plus', thr: 17.5, motif: 'n\'a pas joué' }, juge('Immanuel Quickley', 'tpm', 'plus', 2.5, 1), juge('Trey Murphy III', 'reb', 'moins', 5.5, 2), juge('Klay Thompson', 'pts', 'plus', 12.5, 6)], { ok: 62, n: 88 }, '2026-11-14');
  check(t);
  assert.match(t, /^Résultats d'hier : 1\/3\nDepuis le 14 novembre : 62\/88\.\n/); assert.match(t, /\n✅ Trey Murphy III : 2 rebonds \(moins de 5,5\)\n❌ Immanuel Quickley : 1 panier à 3 pts \(plus de 2,5\)\n❌ Klay Thompson : 6 points \(plus de 12,5\)\n➖ Josh Giddey n'a pas joué\n/);
  assert.doesNotMatch(resultsTweet(NOEL.map((r) => ({ ...r, ok: false })), { ok: 0, n: 4 }, '2026-11-14'), /🔥/);
  const long = [juge('Shai Gilgeous-Alexander', 'pra', 'plus', 41.5, 1), juge('Karl-Anthony Towns', 'pr', 'moins', 38.5, 1), juge('Victor Wembanyama', 'pa', 'plus', 34.5, 40), juge('Kentavious Caldwell-Pope', 'ra', 'moins', 15.5, 12)], l = resultsTweet(long, { ok: 1000, n: 1500 }, '2026-11-14');
  check(l); assert.equal((l.match(/[✅❌]/gu) || []).length, 4, l); assert.match(l, /1000\/1500/);
});

// ---------- bilan de la semaine ----------
test('bilan de la semaine : dates en français et plus belle ligne', () => {
  const rows = [juge('Alex Sarr', 'pts', 'plus', 14.5, 2), juge('Dylan Harper', 'ast', 'moins', 4.5, 0), juge('Ja Morant', 'ast', 'plus', 4.5, 13), juge('Rudy Gobert', 'reb', 'plus', 11.5, 12)];
  const t = weekTweet(rows, { ok: 15, n: 20 }, { ok: 103, n: 148 }, '2026-12-14', '2026-12-20', '2026-11-14');
  check(t);
  assert.match(t, /^Du 14 au 20 décembre : 15 lignes justes sur 20\.\n/);
  assert.match(t, /La plus belle : Ja Morant, annoncé à plus de 4,5 passes\. Il a fini à 13\./, 'un joueur au-dessus de sa ligne passe avant un « moins de »');
  assert.match(t, /Depuis le 14 novembre : 103 sur 148\./);
  for (const [from, to, debut] of [['2026-12-28', '2027-01-03', 'Du 28 décembre au 3 janvier : '], ['2027-02-01', '2027-02-07', 'Du 1er au 7 février : ']]) { const v = weekTweet([], { ok: 0, n: 9 }, { ok: 103, n: 148 }, from, to, '2026-11-14'); check(v); assert.ok(v.startsWith(debut), v); }
});

test('hashtags : la ligue, puis l\'équipe du joueur', () => {
  assert.equal(nbaTags('SAS'), '#NBA #GoSpursGo'); assert.equal(nbaTags(null), '#NBA');
  for (const t of 'ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ')) assert.match(nbaTags(t), /^#NBA #[A-Za-z]{4,16}$/, t);
  assert.doesNotMatch(recapTweet('nba', [{ name: 'Alex Sarr', ok: false, val: 2, short: 'points' }, { name: 'Rudy Gobert', ok: true, val: 13, short: 'rebonds' }]), NEGATIF);
});

// ---------- sondage ----------
test('sondage : quatre tranches qui se suivent, 25 caractères au plus', () => {
  for (let avg = 6; avg <= 38; avg += 0.7) {
    const { text, options, ranges } = pollTweet({ name: 'Shai Gilgeous-Alexander', opp: 'les Trail Blazers', avg, vals: [22, 31, 19] });
    assert.match(text, /#NBA #TeamParieur$/);
    check(text);
    assert.equal(options.length, 4); assert.equal(new Set(options).size, 4);
    for (const o of options) assert.ok([...o].length <= 25, o);
    for (let v = 0; v <= 70; v++) assert.ok(options.includes(rangeText(ranges, v)), `${v} points hors des tranches ${ranges}`);
  }
  assert.deepEqual(pollRanges(31.6), [25, 30, 35]);
  assert.match(pollTweet({ name: 'Victor Wembanyama', opp: 'les Knicks', avg: 31, vals: [...Array(17).fill(28), 21] }).text, /Il reste sur 17 matchs de suite à 25 points ou plus\./);
  assert.match(pollTweet({ name: 'Victor Wembanyama', opp: 'les Knicks', avg: 31, vals: Array(60).fill(28) }).text, /Il tourne à 31 points/, 'début de la série inconnu : on ne donne pas de longueur');
});

test('réponse au sondage : pourcentage seulement s\'il y a assez de votes', () => {
  const ranges = [25, 30, 35], votes = (a) => ['Moins de 25', '25 à 29', '30 à 34', '35 et plus'].map((label, i) => ({ label, votes: a[i] }));
  const rep = (o) => { const t = pollAnswerTweet({ team: 'SAS', ranges, votes: null, ...o }); check(t); assert.match(t, /#NBA #GoSpursGo$/); return t; };
  assert.match(rep({ name: 'Victor Wembanyama', val: 31, votes: votes([2, 3, 10, 5]) }), /« 30 à 34 »\. Bien vu pour 50 % d'entre vous !\n/);
  assert.match(rep({ name: 'Victor Wembanyama', val: 31, votes: votes([1, 0, 1, 0]) }), /« 30 à 34 »\.\n/);
  assert.match(rep({ name: 'Victor Wembanyama', val: 12, votes: votes([0, 3, 10, 5]) }), /« Moins de 25 »\.\n/);
  assert.match(rep({ name: 'Anthony Edwards', val: 1, when: 'cette nuit' }), /^Réponse : 1 point pour Anthony Edwards cette nuit\./);
  assert.match(rep({ name: 'Anthony Edwards', val: null, when: 'cette nuit' }), /^Anthony Edwards n'a finalement pas joué cette nuit\. Rendez-vous au prochain sondage !/);
  assert.match(rep({ name: 'Victor Wembanyama', val: null, reporte: true }), /^Le match de Victor Wembanyama 🇫🇷 est reporté\./);
});

// ---------- les Français de la nuit ----------
const game = (pts, more = {}) => ({ pts, reb: 4, ast: 2, stl: 1, blk: 0, ...more });
const fr = (name, stats, more = {}) => ({ pid: 1, name, team: 'SAS', opp: 'Nets', own: 94, other: 90, win: true, when: 'cette nuit', prev: [], ...game(0), ...stats, ...more });

test('Français de la nuit : 280 caractères au plus, même avec 11 joueurs', () => {
  const names = ['Victor Wembanyama', 'Zaccharie Risacher', 'Guerschon Yabusele', 'Bilal Coulibaly', 'Maxime Raynaud', 'Tidjane Salaün', 'Moussa Diabaté', 'Ousmane Dieng', 'Joan Beringer', 'Sidy Cissoko', 'Rayan Rupert'];
  const rows = names.map((n, i) => fr(n, { pts: 30 - i, reb: 12, ast: 11, blk: 3, stl: 3 }));
  for (const ask of [true, false]) { const t = frTweet(rows, { ask }); check(t); assert.match(t, /^Triple-double de Victor Wembanyama cette nuit/); assert.equal(t.includes('?'), ask); }
  assert.equal(frOrder(rows).length, 11);
});

test('Français de la nuit : la phrase raconte ce qui sort de l\'ordinaire', () => {
  const serie = Array.from({ length: 17 }, () => game(28));
  assert.match(frTweet([fr('Victor Wembanyama', { pts: 22 }, { prev: serie })]), /^Victor Wembanyama n'avait plus fini sous les 25 points depuis 17 matchs\. Cette nuit : 22\. 🇫🇷/);
  assert.match(frTweet([fr('Victor Wembanyama', { pts: 27, reb: 11 }, { prev: serie.concat(game(28), game(28)) })]), /^20 matchs de suite à 25 points ou plus pour Victor Wembanyama\./);
  assert.match(frTweet([fr('Rudy Gobert', { pts: 21 }, { prev: Array.from({ length: 12 }, () => game(12)) })]), /Son record de points de la saison\./);
  assert.match(frTweet([fr('Alex Sarr', { pts: 14, reb: 12, blk: 10 })]), /^Triple-double d'Alex Sarr cette nuit : 14 points, 12 rebonds et 10 contres\./);
  assert.match(frTweet([fr('Victor Wembanyama', { pts: 24, reb: 12, ast: 10, blk: 10 })]), /^Quadruple-double de Victor Wembanyama cette nuit : /);
  assert.match(frTweet([fr('Alex Sarr', { pts: 9, reb: 6, blk: 7 }, { win: false, opp: 'Heat' })]), /^7 contres pour Alex Sarr cette nuit, avec 9 points et 6 rebonds\. 🇫🇷\nDéfaite contre le Heat, 94-90\./);
});

test('Français de la nuit : « hier soir » pour un match commencé avant 22 h à Paris', () => {
  assert.equal(nightOf('2026-12-25T17:00:00Z'), 'hier soir');   // Noël, 18 h à Paris
  assert.equal(nightOf('2027-01-17T15:30:00Z'), 'hier soir');   // Manchester, 16 h 30
  assert.equal(nightOf('2026-12-26T00:30:00Z'), 'cette nuit');  // 1 h 30
  assert.equal(nightOf('2026-12-25T22:00:00Z'), 'cette nuit');  // 23 h
  assert.match(frTweet([fr('Victor Wembanyama', { pts: 42 }, { when: 'hier soir' })]), /^42 points pour Victor Wembanyama hier soir\. 🇫🇷/);
});

test('Français de la nuit : pas de tweet pour une soirée vide', () => {
  assert.equal(frWorth([]), false);
  assert.equal(frWorth([fr('Pacôme Dadiet', { pts: 2, reb: 1, ast: 1, stl: 0 })]), false);
  assert.equal(frWorth([fr('Pacôme Dadiet', { pts: 2 }), fr('Rudy Gobert', { pts: 8, reb: 14 })]), true);
});

// ---------- top TTFL ----------
test('top TTFL : longueur, joueurs incertains, question un jour sur deux', () => {
  const vals = [40, 42, 38, 45, 41, 39, 44, 60, 62, 64], top = ['Shai Gilgeous-Alexander', 'Giannis Antetokounmpo', 'Karl-Anthony Towns', 'Victor Wembanyama', 'Shaedon Sharpe'].map((name, i) => ({ name, avg: 47.5 - i, worst: 38, best: 64, vals, doubt: i === 2 }));
  for (const ask of [true, false]) {
    const t = ttflTweet(top, { ask }); check(t);
    assert.match(t, / #TTFL #NBA$/); assert.equal(t.includes('Il te reste qui ?'), ask);
    assert.match(t, /3\. Karl-Anthony Towns \(incertain\) : 46\n/); assert.match(t, /1\. Shai Gilgeous-Alexander : 48 \(mini : 38\)/);
    if (!ask) assert.match(t, /En forme : .+ \(62 de moyenne sur 3 matchs\)\./);
  }
});

test('articles des équipes', () => assert.deepEqual(['Bucks', 'Heat', 'Jazz', 'Magic', 'Thunder', '76ers'].map(club), ['les Bucks', 'le Heat', 'le Jazz', 'le Magic', 'le Thunder', 'les 76ers']));
