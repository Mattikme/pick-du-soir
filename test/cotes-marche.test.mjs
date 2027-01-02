// Cote exacte ou cote estimée d'une ligne, à partir des cotes des opérateurs (lib/cotes-marche.js). Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { chercherCote, clientOddsPapi, coteOuEstimation, cotesDuJoueur, estimer, lexique, mots, trouverJoueur } from '../lib/cotes-marche.js';

const PUBLIEE = Date.parse('2026-12-01T17:00:00Z'), min = (m) => PUBLIEE + m * 6e4, iso = (m) => new Date(min(m)).toISOString();
// c('PMU', 'plus', 20.5, [minute, cote, active], …) : ce que l'opérateur a affiché au fil du temps
const c = (book, side, thr, ...suite) => ({ book, side, thr, suite: suite.map(([m, cote, active = true]) => [min(m), cote, active]) });
const chercher = (cotes, ligne, debut = 400) => coteOuEstimation(cotes, ligne, PUBLIEE, min(debut));
const plus = { side: 'plus', thr: '20.5' }, moins = { side: 'moins', thr: '20.5' };
const proche = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a} au lieu de ${b}`);

// ---------- cote exacte ----------
test('cote exacte : la plus haute en vigueur au premier passage après la publication', () => {
  const cotes = [c('Unibet', 'plus', 20.5, [-300, 1.5], [-10, 1.6], [60, 1.9]), c('PMU', 'plus', 20.5, [-300, 1.75], [-5, 1.75, false]), c('Winamax', 'plus', 20.5, [20, 2])];
  assert.deepEqual(chercher(cotes, plus), { exacte: { cote: 1.6, book: 'Unibet', le: iso(5) } }); // ni la hausse d'après, ni la cote retirée, ni l'opérateur arrivé plus tard
});

test('cote exacte : sans offre à la publication, le premier passage qui en trouve une avant le match', () => {
  const cotes = [c('PMU', 'plus', 20.5, [42, 1.7]), c('Unibet', 'plus', 20.5, [44, 1.75])];
  assert.deepEqual(chercher(cotes, plus), { exacte: { cote: 1.75, book: 'Unibet', le: iso(45) } });
  assert.ok(chercher(cotes, plus, 40).manque, 'une cote ouverte après le début du match ne compte pas');
  assert.ok(chercher([], plus).manque);
});

test('cote exacte : même tardive, elle passe avant une estimation', () => {
  const echelle = [c('Unibet', 'plus', 19.5, [-60, 1.25]), c('Unibet', 'plus', 21.5, [-60, 1.6])];
  assert.ok(chercher(echelle, plus).estimee); assert.equal(chercher([...echelle, c('PMU', 'plus', 20.5, [200, 1.3])], plus).exacte.cote, 1.3);
});

// ---------- cote estimée ----------
const o = (book, side, thr, cote) => ({ book, side, thr, cote });
test('« Plus » absent : en ligne droite entre les seuils voisins de chaque opérateur, puis la moyenne des opérateurs', () => {
  const unibet = [o('Unibet', 'plus', 19.5, 1 / 0.8), o('Unibet', 'plus', 21.5, 1 / 0.6)], pmu = [o('PMU', 'plus', 18.5, 1 / 0.9), o('PMU', 'plus', 22.5, 1 / 0.7)];
  proche(estimer(unibet, plus), 1 / 0.7); proche(estimer(pmu, plus), 1 / 0.8); proche(estimer([...unibet, ...pmu], plus), (1 / 0.7 + 1 / 0.8) / 2);
});

test('« Plus » absent : rien hors des seuils proposés, ni entre deux seuils trop éloignés', () => {
  assert.equal(estimer([o('Unibet', 'plus', 21.5, 1.5), o('Unibet', 'plus', 22.5, 1.7)], plus), null);
  assert.equal(estimer([o('Unibet', 'plus', 15.5, 1.1), o('Unibet', 'plus', 25.5, 3)], plus), null);
  assert.equal(estimer([o('Unibet', 'plus', 19.5, 1.3), o('PMU', 'plus', 21.5, 1.5)], plus), null, 'deux opérateurs ne font pas une échelle');
});

test('« Moins » absent : le « Plus » du même seuil, avec la marge que l\'opérateur prend ce soir-là', () => {
  const offres = [o('bet365', 'plus', 20.5, 2.5), o('bet365', 'plus', 18.5, 1.9), o('bet365', 'moins', 18.5, 1.8)], marge = 1 / 1.9 + 1 / 1.8 - 1;
  proche(estimer(offres, moins), 1 / (1 + marge - 0.4));
  proche(estimer([o('PMU', 'plus', 20.5, 2.5)], moins), 1 / (1.25 - 0.4)); // un seul côté affiché : sa marge habituelle
  assert.equal(estimer([o('bwin', 'plus', 20.5, 2.5)], moins), null, 'marge jamais mesurée : pas d\'estimation');
});

test('« Moins » presque certain : pas de cote inventée', () => {
  assert.equal(estimer([o('PMU', 'plus', 20.5, 10)], moins), 1, 'jamais sous 1');
  assert.ok(chercher([c('PMU', 'plus', 20.5, [-60, 10])], moins).manque);
});

test('estimation : au premier passage possible, arrondie au centime', () => {
  const cotes = [c('Unibet', 'plus', 19.5, [-60, 1.25]), c('Unibet', 'plus', 21.5, [31, 1 / 0.6]), c('PMU', 'plus', 19.5, [200, 1.1]), c('PMU', 'plus', 21.5, [200, 1.2])];
  assert.deepEqual(chercher(cotes, plus), { estimee: { cote: 1.43, le: iso(35) } });
});

// ---------- lecture d'OddsPapi ----------
const issue = (outcomeId, outcomeName) => ({ outcomeId, outcomeName }), marche = (marketId, marketType, handicap, ...outcomes) => ({ sportId: 11, playerProp: true, period: 'result', marketId, marketType, handicap, outcomes });
const MARCHES = [marche(1, 'playertotals-points', 20.5, issue(11, 'Over'), issue(12, 'Under')), marche(3, 'players-points', 0, issue(31, '20+'), issue(32, '21+')), marche(4, 'playertotals-rebounds', 20.5, issue(41, 'Over')),
  { ...marche(5, 'playertotals-points', 10.5, issue(51, 'Over')), period: 'p1' }, { ...marche(6, 'playertotals-points', 20.5, issue(61, 'Over')), sportId: 12 }];
const suite = (...e) => e.map(([m, price, active = true]) => ({ createdAt: iso(m), price, active }));
const reponse = (book, m, i, pid, ...e) => ({ bookmakers: { [book]: { markets: { [m]: { outcomes: { [i]: { players: { [pid]: suite(...e) } } } } } } } });

test('marchés : « 21+ points » et « plus de 20,5 points » sont le même pari, le reste n\'en est pas', () => {
  const sens = lexique(MARCHES);
  assert.deepEqual([...sens], [['1|11', { stat: 'pts', side: 'plus', thr: 20.5 }], ['1|12', { stat: 'pts', side: 'moins', thr: 20.5 }], ['3|31', { stat: 'pts', side: 'plus', thr: 19.5 }], ['3|32', { stat: 'pts', side: 'plus', thr: 20.5 }], ['4|41', { stat: 'reb', side: 'plus', thr: 20.5 }]]);
  const lu = cotesDuJoueur(reponse('unibet.fr', 3, 32, 7, [10, 1.9], [-5, 1.8]), sens, 7, 'pts');
  assert.deepEqual(lu, [{ book: 'Unibet', side: 'plus', thr: 20.5, suite: [[min(-5), 1.8, true], [min(10), 1.9, true]] }], 'dans l\'ordre du temps');
  assert.deepEqual(cotesDuJoueur(reponse('unibet.fr', 3, 32, 7, [0, 1.8]), sens, 8, 'pts'), [], 'un autre joueur');
  assert.deepEqual(cotesDuJoueur(reponse('unibet.fr', 3, 32, 7, [0, 1.8]), sens, 7, 'reb'), [], 'une autre stat');
  assert.deepEqual(cotesDuJoueur(reponse('draftkings', 3, 32, 7, [0, 1.8]), sens, 7, 'pts'), [], 'un opérateur non agréé en France n\'est jamais lu');
});

test('noms des joueurs', () => {
  assert.deepEqual(mots('Jokic, Nikola'), mots('Nikola Jokić')); assert.deepEqual(mots('Porter Jr., Michael'), mots('Michael Porter Jr.')); assert.deepEqual(mots("Fox, De'Aaron"), mots("De'Aaron Fox"));
  const j = (playerId, playerName) => ({ playerId, playerName }), sarr = [j(1, 'Sarr, Alexandre')], curry = [j(2, 'Curry, Stephen'), j(3, 'Curry, Seth')], id = (...a) => trouverJoueur(...a)?.playerId ?? null;
  assert.equal(id('Alex Sarr', sarr, sarr), 1); assert.equal(id('S. Curry', curry, curry), null, 'deux candidats : personne');
  assert.equal(id('Stephen Curry', curry, curry), 2); assert.equal(id('Inconnu Total', curry, curry), null);
  const jalen = [j(4, 'Williams, Jalen')]; assert.equal(id('Jaylin Williams', jalen, jalen), null, 'un coéquipier au même nom n\'est pas lui');
});

test('recherche : le bon match, le bon joueur, et des appels limités aux opérateurs agréés', async () => {
  const match = (fixtureId, a, b, startTime) => ({ fixtureId, participant1Id: 1, participant2Id: 2, participant1Name: a, participant2Name: b, startTime });
  const ref = { matchs: [match('hier', 'Brooklyn Nets', 'Denver Nuggets', '2026-11-30T23:30:00Z'), match('bon', 'Brooklyn Nets', 'Denver Nuggets', '2026-12-01T23:30:00Z'), match('autre', 'Charlotte Hornets', 'Denver Nuggets', '2026-12-01T23:30:00Z')],
    sens: lexique(MARCHES), effectif: (id) => (id === 2 ? [{ playerId: 7, playerName: 'Murray, Jamal' }] : []), ligue: [{ playerId: 7, playerName: 'Murray, Jamal' }] };
  const ligne = { name: 'Jamal Murray', stat: 'pts', ...plus, publiee: '2026-12-01 17:00:00+00', debut: '2026-12-01 23:40:00+00', dom: 'Nuggets', ext: 'Nets' }, appels = [];
  const lire = async (chemin, p) => { appels.push([chemin, p]); return p.bookmakers.includes('pmu') ? reponse('pmu', 1, 11, 7, [-10, 1.7]) : {}; };
  const r = await chercherCote(lire, ref, ligne);
  assert.deepEqual([r.joueur, r.exacte], ['Murray, Jamal', { cote: 1.7, book: 'PMU', le: iso(5) }]);
  assert.ok(appels.every(([chemin, p]) => chemin === '/historical-odds' && p.fixtureId === 'bon' && p.playerId === 7 && p.bookmakers.split(',').length <= 3));
  assert.match((await chercherCote(lire, ref, { ...ligne, ext: 'Spurs' })).manque, /match/); assert.match((await chercherCote(lire, ref, { ...ligne, name: 'Inconnu Total' })).manque, /joueur/);
});

test('appels : la clé ne sort ni dans une erreur, ni dans le cache ; une panne passagère est retentée, « rien » est une réponse', async (t) => {
  const garde = new Map(), client = () => clientOddsPapi('SECRET', { pause: 0, reprise: 0, garde: { lire: (n) => garde.get(n), ecrire: (n, x) => garde.set(n, x) } }), rep = (x, status) => new Response(x, { status }); let suite;
  t.mock.method(globalThis, 'fetch', async (u) => { assert.equal(new URL(u).searchParams.get('apiKey'), 'SECRET'); const r = suite.shift(); if (r instanceof Error) throw r; return r; });
  suite = [new Error('réseau'), rep('{"a":1}', 200)]; assert.deepEqual(await client()('/x', { p: 1 }), { a: 1 });
  suite = []; assert.deepEqual(await client()('/x', { p: 1 }), { a: 1 }, 'déjà lue : aucun appel');
  suite = [rep('', 404)]; assert.deepEqual(await client()('/vide', {}), {});
  suite = [rep('clé SECRET refusée', 401)]; await assert.rejects(client()('/y', {}), (e) => /HTTP 401/.test(e.message) && !/SECRET/.test(e.message)); // un refus ne se retente pas
  suite = [429, 503, 500].map((x) => rep('trop de demandes', x)); await assert.rejects(client()('/y', {}), /HTTP 500/); assert.equal(suite.length, 0);
  assert.doesNotMatch(JSON.stringify([...garde]), /SECRET/);
});
