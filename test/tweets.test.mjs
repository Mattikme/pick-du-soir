// Textes des tweets automatiques : longueur, noms complets, français correct, aucun mot qui pousse à parier.
// Lancer : npm test (rien n'est publié, pas de base ni de réseau).
import test from 'node:test';
import assert from 'node:assert/strict';
import { algoTweet, weekTweet, pollTweet, pollAnswerTweet, pollRanges, rangeText, xLen } from '../lib/xcards.js';
import { frTweet, frOrder, frWorth, ttflTweet, club, nightOf } from '../lib/xfans.js';

process.env.DATABASE_URL ||= 'postgres://u:p@ep-test.local.test/pds'; // aucune requête n'est faite ici
const { NEWS_LIST } = await import('../lib/site.js');

const INCITE = /\b(mise[sz]?|miser|cote[s]?|gagne[rz]?|gains?|rentable|garanti|bookmaker|parie[rz]?)\b/i;
const check = (t) => {
  assert.ok(xLen(t) <= 280, `${xLen(t)} caractères : ${t}`);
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
    for (const c of cards) assert.ok(t.includes(c.name), t);
    assert.match(t, cards === CARDS ? /\nJalen Brunson : plus de 24,5 points\nAmen Thompson : moins de 13,5 rebonds \+ passes\nAlex Sarr 🇫🇷 : / : /\nVictor Wembanyama 🇫🇷 : plus de 24,5 points\n/);
  }
  for (let i = 0; i + 6 <= firsts.length; i++) assert.equal(new Set(firsts.slice(i, i + 6)).size, 6, 'la première phrase ne revient pas avant six jours');
});

test('lignes du soir : si un prénom doit sauter, ce n\'est pas celui des noms courants', () => {
  const cards = [{ name: 'Kentavious Caldwell-Pope', stat: 'tpm', side: 'plus', thr: 12.5 }, { name: 'Nickeil Alexander-Walker', stat: 'pra', side: 'moins', thr: 28.5 }, { name: 'Shai Gilgeous-Alexander', stat: 'pr', side: 'moins', thr: 38.5 }, { name: 'Amen Thompson', stat: 'ra', side: 'plus', thr: 15.5 }];
  const t = algoTweet({ league: 'nba', cards }, history(148, 103), '2026-12-21');
  check(t); assert.match(t, /\nAmen Thompson : /); assert.doesNotMatch(t, /Nickeil/);
});

test('lignes du soir : le score affiché compte toujours les ratés', () => {
  const rows = history(148, 103), heads = Array.from({ length: 6 }, (_, i) => algoTweet({ league: 'nba', cards: CARDS }, rows, plusDays('2026-12-21', i)).split('\n')[0]);
  const scores = heads.filter((h) => /\d/.test(h) && !h.startsWith('En moyenne') && !h.startsWith('Laquelle'));
  assert.ok(scores.length >= 3);
  for (const h of scores) assert.match(h, /148 depuis le 14 novembre|Depuis le 14 novembre : 103 sur 148/);
});

test('lignes du soir : pas de score tant qu\'il y a moins de 20 lignes vérifiées', () => {
  for (let i = 0; i < 6; i++) assert.doesNotMatch(algoTweet({ league: 'nba', cards: CARDS }, history(12, 9), plusDays('2026-12-21', i)), /justes|ratées|sur \d+/);
});

// ---------- bilan de la semaine ----------
test('bilan de la semaine : dates en français et plus gros raté', () => {
  const miss = { name: 'Alex Sarr', stat: 'pts', side: 'plus', thr: 14.5, val: 2, ok: false }, small = { name: 'Rudy Gobert', stat: 'reb', side: 'plus', thr: 11.5, val: 11, ok: false };
  const t = weekTweet([small, miss], { ok: 15, n: 20 }, { ok: 103, n: 148 }, '2026-12-14', '2026-12-20', '2026-11-14');
  check(t);
  assert.match(t, /^Du 14 au 20 décembre : 15 lignes justes sur 20\.\n/);
  assert.match(t, /Le plus gros raté : Alex Sarr 🇫🇷, annoncé à plus de 14,5 points\. Il a fini à 2\./);
  assert.match(t, /Depuis le 14 novembre : 103 sur 148\./);
  assert.match(weekTweet([], { ok: 9, n: 9 }, { ok: 103, n: 148 }, '2026-12-28', '2027-01-03', '2026-11-14'), /^Du 28 décembre au 3 janvier : /);
  assert.match(weekTweet([], { ok: 9, n: 9 }, { ok: 103, n: 148 }, '2027-02-01', '2027-02-07', '2026-11-14'), /^Du 1er au 7 février : /);
});

// ---------- sondage ----------
test('sondage : quatre tranches qui se suivent, 25 caractères au plus', () => {
  for (let avg = 6; avg <= 38; avg += 0.7) {
    const { text, options, ranges } = pollTweet({ name: 'Shai Gilgeous-Alexander', opp: 'les Trail Blazers', avg, vals: [22, 31, 19] });
    check(text);
    assert.equal(options.length, 4); assert.equal(new Set(options).size, 4);
    for (const o of options) assert.ok([...o].length <= 25, o);
    for (let v = 0; v <= 70; v++) assert.ok(options.includes(rangeText(ranges, v)), `${v} points hors des tranches ${ranges}`);
  }
  assert.deepEqual(pollRanges(31.6), [25, 30, 35]);
  assert.match(pollTweet({ name: 'Victor Wembanyama', opp: 'les Knicks', avg: 31, vals: [...Array(17).fill(28), 21] }).text, /Il n'est plus passé sous les 25 points depuis 17 matchs\./);
  assert.match(pollTweet({ name: 'Victor Wembanyama', opp: 'les Knicks', avg: 31, vals: Array(60).fill(28) }).text, /Il tourne à 31 points/, 'début de la série inconnu : on ne donne pas de longueur');
});

test('réponse au sondage : pourcentage seulement s\'il y a assez de votes', () => {
  const ranges = [25, 30, 35], votes = (a) => ['Moins de 25', '25 à 29', '30 à 34', '35 et plus'].map((label, i) => ({ label, votes: a[i] }));
  assert.match(pollAnswerTweet({ name: 'Victor Wembanyama', val: 31, ranges, votes: votes([2, 3, 10, 5]) }), /« 30 à 34 »\. 50 % d'entre vous l'avaient dit\.$/);
  assert.match(pollAnswerTweet({ name: 'Victor Wembanyama', val: 31, ranges, votes: votes([1, 0, 1, 0]) }), /« 30 à 34 »\.$/);
  assert.match(pollAnswerTweet({ name: 'Victor Wembanyama', val: 12, ranges, votes: votes([0, 3, 10, 5]) }), /« Moins de 25 »\. Personne ne l'avait dit\.$/);
  assert.match(pollAnswerTweet({ name: 'Anthony Edwards', val: 1, ranges, votes: null, when: 'cette nuit' }), /^Réponse : 1 point pour Anthony Edwards cette nuit\./);
  assert.equal(pollAnswerTweet({ name: 'Anthony Edwards', val: null, ranges, votes: null, when: 'cette nuit' }), "Sondage annulé : Anthony Edwards n'a finalement pas joué cette nuit.");
  assert.equal(pollAnswerTweet({ name: 'Victor Wembanyama', val: null, ranges, votes: null, reporte: true }), 'Sondage annulé : le match de Victor Wembanyama 🇫🇷 est reporté.');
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
test('top TTFL : longueur, joueurs incertains, #TTFL au choix', () => {
  const vals = [40, 42, 38, 45, 41, 39, 44, 60, 62, 64], top = ['Shai Gilgeous-Alexander', 'Giannis Antetokounmpo', 'Karl-Anthony Towns', 'Victor Wembanyama', 'Shaedon Sharpe'].map((name, i) => ({ name, avg: 47.5 - i, worst: 38, best: 64, vals, doubt: i === 2 }));
  for (const tag of [true, false]) for (const ask of [true, false]) {
    const t = ttflTweet(top, { tag, ask }); check(t);
    assert.equal(t.includes('#TTFL'), tag); assert.equal(t.includes('Il te reste qui ?'), ask);
    assert.match(t, /3\. Karl-Anthony Towns : 46 \(incertain\)/);
    if (!ask) assert.match(t, /En forme : .+, 62 de moyenne sur ses 3 derniers matchs\./);
  }
});

test('articles des équipes', () => assert.deepEqual(['Bucks', 'Heat', 'Jazz', 'Magic', 'Thunder', '76ers'].map(club), ['les Bucks', 'le Heat', 'le Jazz', 'le Magic', 'le Thunder', 'les 76ers']));

// ---------- nouveautés ----------
test('le prochain tweet de nouveauté tient dans la limite et ne pousse pas à parier', () => {
  const { tweet } = NEWS_LIST[0];
  check(tweet);
  assert.ok(tweet.length > 250, 'plus court, les mots-clés seraient ajoutés une deuxième fois (functions/index.js, xNews)');
});
