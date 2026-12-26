// Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep.test.local/db'; // lib/jobs.js crée son client à l'import ; la base et le réseau sont imités plus bas
const { coteRetenue, agree, simuler, semaines, simulationBloc, simulationHtml, importCotes, cotesSoir, cotesPubliees, cotesOn, N_MIN } = await import('../lib/cotes.js');

const soir = { publiee: '2026-12-25 17:00:08+00', debut: '2026-12-26 01:00:00+00' };
const premiere = (cote, bookmaker = 'Unibet', le = '2026-12-25T17:05:01+00:00') => ({ premiere: { cote, bookmaker, le } });
const ligne = (day, ok, odds) => ({ day, ok, odds });

test('une cote plausible, chez un opérateur agréé, entre la publication et le match est gardée', () => {
  assert.deepEqual(coteRetenue(premiere(1.62, 'PMU'), soir), { cote: 1.62, book: 'PMU', le: '2026-12-25T17:05:01.000Z' });
  assert.ok(coteRetenue(premiere(1.62, 'PMU', '2026-12-25T16:59:50Z'), soir), 'passage commencé juste avant la publication');
});

test('tout le reste est refusé', () => {
  for (const c of [1, 0, -2, 21, NaN, null, undefined, '<b>2</b>', Infinity]) assert.equal(coteRetenue(premiere(c), soir), null, String(c));
  for (const b of ['Pinnacle', '1xBet', '', null, 'Unibet<script>']) assert.equal(coteRetenue(premiere(1.8, b), soir), null, String(b));
  for (const le of ['2026-12-25T16:30:00Z', '2026-12-26T01:00:00Z', 'hier', null]) assert.equal(coteRetenue(premiere(1.8, 'PMU', le), soir), null, String(le));
  for (const x of [null, undefined, {}, { premiere: null }, 'x']) assert.equal(coteRetenue(x, soir), null);
});

test('les noms des opérateurs agréés sont reconnus sous leurs écritures courantes', () => {
  assert.equal(agree('winamax.fr'), 'Winamax'); assert.equal(agree('DAZN Bet'), 'DAZN Bet'); assert.equal(agree('constructor'), null);
});

// ---------- écriture en base ----------
// Base et réseau imités : on regarde ce qu'importCotes écrit
function decor({ lignes = [], enBase = [], bilan = [], registre }) {
  const vu = { ecrit: [], lus: [] };
  globalThis.fetch = async (u, o) => {
    const rep = (x, status = 200) => new Response(typeof x === 'string' ? x : JSON.stringify(x), { status });
    if (!String(u).endsWith('/sql')) { vu.lus.push(new URL(u).hostname); return rep(...[registre(String(u))].flat()); }
    const { query, params } = JSON.parse(o.body);
    if (/UPDATE/.test(query)) vu.ecrit.push({ query, params });
    return rep({ rows: /information_schema/.test(query) ? [{ n: 4 }] : /JOIN x_cards/.test(query) ? lignes : /WHERE odds IS NOT NULL/.test(query) ? enBase : /LEFT JOIN player_games/.test(query) ? bilan : [] });
  };
  return vu;
}
const publiee = (day, pid) => ({ day, pid, posted_at: `${day} 17:00:08+00`, start_utc: `${day} 23:30:00+00` });
const passage = (day, cote, bookmaker) => premiere(cote, bookmaker, `${day}T17:02:01+00:00`);

test('import : la cote du registre est écrite, sans jamais remplacer une cote déjà là', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const vu = decor({ lignes: [publiee('2027-01-10', 7), publiee('2027-01-10', 8), publiee('2027-01-10', 9)], registre: () => ({ lignes: { '2027-01-10-7': passage('2027-01-10', 1.7, 'Betclic'), '2027-01-10-8': passage('2027-01-10', 1.9, 'Pinnacle') } }) });
  assert.deepEqual(await importCotes(), { historique: 0, direct: 1, sans_cote: 2 });
  assert.deepEqual(vu.ecrit.map((e) => e.params), [['2027-01-10', 7, 1.7, 'Betclic', '2027-01-10T17:02:01.000Z', 'direct']]);
  assert.match(vu.ecrit[0].query, /AND odds IS NULL/);
});

test('import : première adresse en panne, la seconde répond ; les deux en panne, une erreur et rien d\'écrit', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const lignes = [publiee('2027-01-10', 7)], bon = { lignes: { '2027-01-10-7': passage('2027-01-10', 1.7, 'PMU') } };
  let vu = decor({ lignes, registre: (u) => (u.includes('gitlab') ? ['Rate limit exceeded', 429] : bon) });
  assert.equal((await importCotes()).direct, 1); assert.equal(vu.lus.length, 2);
  vu = decor({ lignes, registre: () => ['<html>', 200] });
  await assert.rejects(importCotes(), /cotes illisibles/); assert.equal(vu.ecrit.length, 0);
});

test('import : après une longue panne, les anciennes lignes sont encore remplies, mais à elles seules elles n\'interrogent plus personne', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const registre = () => ({ lignes: { '2026-12-26-7': passage('2026-12-26', 1.7, 'PMU') } });
  let vu = decor({ lignes: [publiee('2026-12-26', 7)], registre });
  assert.equal((await importCotes()).sans_cote, 1); assert.equal(vu.lus.length, 0);
  vu = decor({ lignes: [publiee('2026-12-26', 7), publiee('2027-01-10', 8)], registre });
  assert.equal((await importCotes()).direct, 1); assert.equal(vu.ecrit[0].params[0], '2026-12-26');
});

const enregistree = (o = {}) => ({ day: '2027-01-10', pid: 7, name: 'Jamal Murray', gid: 'g1', stat: 'tpm', line: 2.5, side: 'plus', odds: 1.8, odds_book: 'Betclic', odds_at: '2027-01-10 17:02:01+00', odds_src: 'direct', ...o });
test('affichage : la cote n\'apparaît que sur la ligne publiée, à l\'identique', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-02-01T18:00:00Z') }); // une autre date vide la mémoire de 4 minutes
  decor({ enBase: [enregistree()] });
  const c = await cotesSoir(), l = { game_id: 'g1', player_id: 7, stat: 'tpm', line: 2.5, side: 'plus' };
  assert.equal(c(l), '<span class="prix">Meilleure cote <b>1,80</b> chez Betclic, relevée à 18h02</span>');
  for (const autre of [{ line: 3.5 }, { side: 'moins' }, { stat: 'pts' }, { game_id: 'g2' }, { player_id: 8 }]) assert.equal(c({ ...l, ...autre }), '');
  const r = await cotesPubliees();
  assert.deepEqual(r('2027-01-10', 'Jamal Murray'), { texte: '1,80', book: 'Betclic', src: 'direct' }); assert.equal(r('2027-01-11', 'Jamal Murray'), null); assert.equal(r('2027-01-10', 'Autre Joueur'), null);
});

test('affichage : sans cote, ou base en panne, les pages restent sans cote', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-02-02T18:00:00Z') });
  decor({}); assert.equal(await cotesPubliees(), null); assert.equal((await cotesSoir())({ game_id: 'g1' }), ''); assert.equal(await cotesOn(), false);
  t.mock.timers.setTime(Date.parse('2027-02-03T18:00:00Z')); t.mock.method(console, 'error', () => {});
  globalThis.fetch = async () => { throw new Error('base injoignable'); };
  assert.equal(await cotesPubliees(), null); assert.equal(await cotesOn(), false);
});

// ---------- simulation ----------
test('simulation : une unité par ligne, les lignes sans cote ne comptent pas', () => {
  const s = simuler([ligne('2026-12-20', true, 1.5), ligne('2026-12-20', false, 2), ligne('2026-12-21', false, 1.8), ligne('2026-12-22', true, 2.1), ligne('2026-12-22', true, null), ligne('2026-12-22', true, undefined)]);
  assert.equal(s.n, 4); assert.equal(s.ok, 2); assert.equal(s.sans, 2);
  assert.ok(Math.abs(s.solde - (0.5 - 1 - 1 + 1.1)) < 1e-9);
  assert.ok(Math.abs(s.moyenne - 1.85) < 1e-9); assert.equal(s.basse, 1.5); assert.equal(s.haute, 2.1);
  assert.deepEqual(s.jours.map((j) => [j.day, j.ok, j.n]), [['2026-12-20', 1, 2], ['2026-12-21', 0, 1], ['2026-12-22', 1, 1]]);
});

test('simulation : la plus forte baisse se mesure depuis le plus haut, pas depuis zéro', () => {
  const s = simuler([ligne('2026-12-18', true, 3), ligne('2026-12-19', false, 1.5), ligne('2026-12-20', false, 1.5), ligne('2026-12-21', true, 1.5), ligne('2026-12-22', false, 1.5)]);
  assert.ok(Math.abs(s.baisse - 2.5) < 1e-9); assert.ok(Math.abs(s.solde + 0.5) < 1e-9); // +2, +1, 0, +0,5, −0,5
});

test('les semaines commencent le lundi et leurs soldes font le total', () => {
  const s = simuler([ligne('2026-12-20', true, 1.5), ligne('2026-12-21', false, 1.8), ligne('2026-12-27', true, 2)]), w = semaines(s.jours);
  assert.deepEqual(w.map((x) => [x.day, x.n]), [['2026-12-14', 1], ['2026-12-21', 2]]);
  assert.ok(Math.abs(w.reduce((a, x) => a + x.solde, 0) - s.solde) < 1e-9); assert.equal(w[1].cumul, s.solde);
});

const jour = (i) => new Date(Date.UTC(2026, 10, 14 + i)).toISOString().slice(0, 10), serie = (k, ok, odds = 1.6) => Array.from({ length: k }, (_, i) => ligne(jour(i), ok(i), odds));
test('pas de solde affiché avant le nombre minimum de lignes', () => {
  const n = (k) => simulationBloc(simuler(serie(k, (i) => i % 3 > 0)));
  assert.equal(n(N_MIN - 1), ''); assert.match(n(N_MIN), /Simulation à cotes réelles/); assert.equal(simulationBloc(simuler([])), '');
});

test('le texte suit le résultat, pertes comprises', () => {
  const bloc = (ok, odds) => simulationBloc(simuler(serie(60, ok, odds)));
  assert.match(bloc((i) => i % 3 > 0, 1.5), /ne prouve donc rien/); assert.match(bloc(() => true, 1.9), /sans garantir la suite/);
  const perdu = bloc(() => false, 1.6); assert.match(perdu, /cette perte dépasse/); assert.match(perdu, /−60,0/); assert.doesNotMatch(perdu, /NaN|Infinity|null|undefined/);
});

test('page Résultats : la simulation porte sur les lignes jouées du bilan, avec la cote de la même ligne', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-03-01T18:00:00Z') });
  const lignes = Array.from({ length: 42 }, (_, i) => ({ day: jour(i), rank: 1, pid: 7, gid: `g${i}`, name: 'Jamal Murray', stat: 'pts', line: 20.5, p: 0.6, side: 'plus', slug: 'jamal-murray', minutes: i === 40 ? 0 : 30, pts: i % 2 ? 25 : 15, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, lu: true }));
  decor({ bilan: lignes, enBase: lignes.filter((_, i) => i !== 41).map((l) => enregistree({ day: l.day, gid: l.gid, odds: 2 })) });
  const h = await simulationHtml(); // 42 lignes : 40 jouées avec une cote (20 réussies), une non jouée, une sans cote
  assert.match(h, /20<i>\/40<\/i> <small>50 %/); assert.match(h, /Solde fictif<\/dt><dd>0 <small>unité/); assert.match(h, /1 ligne jouée sur 41 n'a pas de cote/);
});

// ---------- historique (etude/cotes.mjs) ----------
const { coteALaPublication, mots, trouverJoueur, parisDe } = await import('../etude/cotes.mjs');
const T = Date.parse('2026-12-01T17:00:00Z'), min = (m) => T + m * 6e4;

test('historique : la plus haute cote en vigueur au premier passage après la publication', () => {
  const series = { 'Unibet|1': [[min(-300), 1.5, true], [min(-10), 1.6, true], [min(60), 1.9, true]], 'PMU|1': [[min(-300), 1.75, true], [min(-5), 1.75, false]], 'Winamax|2': [[min(20), 2, true]] };
  assert.deepEqual(coteALaPublication(series, T, min(400)), { cote: 1.6, book: 'Unibet', le: min(5) }); // ni la hausse d'après, ni la cote retirée, ni l'opérateur arrivé plus tard
});

test('historique : sans cote à la publication, on prend le premier passage qui en trouve une avant le match', () => {
  const s = { 'PMU|1': [[min(42), 1.7, true]], 'Unibet|1': [[min(44), 1.75, true]] };
  assert.deepEqual(coteALaPublication(s, T, min(400)), { cote: 1.75, book: 'Unibet', le: min(45) });
  assert.equal(coteALaPublication(s, T, min(40)), null, 'une cote ouverte après le début du match ne compte pas');
  assert.equal(coteALaPublication({}, T, min(400)), null);
});

test('historique : seulement les paris identiques à la ligne', () => {
  const o = (outcomeId, outcomeName) => ({ outcomeId, outcomeName });
  const marches = [{ marketId: 1, marketType: 'playertotals-points', handicap: 20.5, outcomes: [o(11, 'Over'), o(12, 'Under')] }, { marketId: 2, marketType: 'playertotals-points', handicap: 21.5, outcomes: [o(21, 'Over'), o(22, 'Under')] },
    { marketId: 3, marketType: 'players-points', handicap: 0, outcomes: [o(31, '20+'), o(32, '21+'), o(33, '22+')] }, { marketId: 4, marketType: 'playertotals-rebounds', handicap: 20.5, outcomes: [o(41, 'Over'), o(42, 'Under')] }];
  assert.deepEqual(parisDe({ stat: 'pts', thr: '20.5', side: 'plus' }, marches).map((x) => x.issue), [11, 32]);
  assert.deepEqual(parisDe({ stat: 'pts', thr: '20.5', side: 'moins' }, marches).map((x) => x.issue), [12]);
});

test('historique : noms des joueurs', () => {
  assert.deepEqual(mots('Jokic, Nikola'), mots('Nikola Jokić')); assert.deepEqual(mots('Porter Jr., Michael'), mots('Michael Porter Jr.')); assert.deepEqual(mots("Fox, De'Aaron"), mots("De'Aaron Fox"));
  const j = (playerId, playerName) => ({ playerId, playerName }), sarr = [j(1, 'Sarr, Alexandre')], curry = [j(2, 'Curry, Stephen'), j(3, 'Curry, Seth')], id = (...a) => trouverJoueur(...a)?.playerId ?? null;
  assert.equal(id('Alex Sarr', sarr, sarr), 1); assert.equal(id('S. Curry', curry, curry), null, 'deux candidats : personne');
  assert.equal(id('Stephen Curry', curry, curry), 2); assert.equal(id('Inconnu Total', curry, curry), null);
  const jalen = [j(4, 'Williams, Jalen')]; assert.equal(id('Jaylin Williams', jalen, jalen), null, 'un coéquipier au même nom n\'est pas lui');
});
