// Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep.test.local/db'; // lib/jobs.js crée son client à l'import ; aucun appel n'est fait ici
const { coteRetenue, agree, simuler, semaines, simulationBloc, N_MIN } = await import('../lib/cotes.js');

const soir = { publiee: '2026-12-25 17:00:08+00', debut: '2026-12-26 01:00:00+00' };
const premiere = (cote, bookmaker = 'Unibet', le = '2026-12-25T17:05:01+00:00') => ({ premiere: { cote, bookmaker, le } });
const ligne = (day, ok, odds, o = {}) => ({ day, ok, odds, side: 'plus', ...o });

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

test('simulation : une unité par ligne, les lignes sans cote ne comptent pas', () => {
  const s = simuler([ligne('2026-12-20', true, 1.5), ligne('2026-12-20', false, 2), ligne('2026-12-21', false, 1.8), ligne('2026-12-22', true, 2.1), ligne('2026-12-22', true, null), { day: '2026-12-22', ok: true, odds: 3, side: null }]);
  assert.equal(s.jouees, 5); assert.equal(s.reussies, 3); assert.equal(s.n, 4); assert.equal(s.ok, 2); assert.equal(s.sans, 1);
  assert.ok(Math.abs(s.solde - (0.5 - 1 - 1 + 1.1)) < 1e-9);
  assert.ok(Math.abs(s.baisse - 1.5) < 1e-9, 'du plus haut (0) au plus bas (−1,5)');
  assert.ok(Math.abs(s.moyenne - 1.85) < 1e-9); assert.equal(s.seuil, 2); assert.ok(Math.abs(s.equilibre - 5 / 3) < 1e-9);
  assert.ok(Math.abs(s.fixe(s.equilibre)) < 1e-9, 'solde nul à la cote d\'équilibre');
  assert.deepEqual(s.jours.map((j) => j.day), ['2026-12-20', '2026-12-21', '2026-12-22']);
});

test('les semaines commencent le lundi et leurs soldes font le total', () => {
  const s = simuler([ligne('2026-12-20', true, 1.5), ligne('2026-12-21', false, 1.8), ligne('2026-12-27', true, 2)]), w = semaines(s.jours);
  assert.deepEqual(w.map((x) => [x.day, x.n]), [['2026-12-14', 1], ['2026-12-21', 2]]);
  assert.ok(Math.abs(w.reduce((a, x) => a + x.solde, 0) - s.solde) < 1e-9); assert.equal(w[1].cumul, s.solde);
});

test('pas de solde affiché avant le nombre minimum de lignes', () => {
  const jour = (i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10), n = (k) => Array.from({ length: k }, (_, i) => ligne(jour(i), i % 3 > 0, 1.6));
  assert.match(simulationBloc(simuler(n(N_MIN - 1))), /Quelle cote faudrait-il/); assert.match(simulationBloc(simuler(n(N_MIN))), /Simulation à cotes réelles/);
  assert.equal(simulationBloc(simuler([])), '');
});

const { coteALaPublication, mots, trouverJoueur } = await import('../etude/cotes.mjs');
const T = Date.parse('2026-12-01T17:00:00Z'), min = (m) => T + m * 6e4;

test('historique : la plus haute cote en vigueur au premier passage après la publication', () => {
  const series = { 'Unibet|1': [[min(-300), 1.5, true], [min(-10), 1.6, true], [min(60), 1.9, true]], 'PMU|1': [[min(-300), 1.55, true], [min(-5), 1.55, false]], 'Winamax|2': [[min(20), 2, true]] };
  assert.deepEqual(coteALaPublication(series, T, min(400)), { cote: 1.6, book: 'Unibet', le: min(5) }); // ni la hausse d'après, ni la cote retirée, ni l'opérateur arrivé plus tard
});

test('historique : sans cote à la publication, on prend le premier passage qui en trouve une avant le match', () => {
  const s = { 'PMU|1': [[min(42), 1.7, true]], 'Unibet|1': [[min(44), 1.75, true]] };
  assert.deepEqual(coteALaPublication(s, T, min(400)), { cote: 1.75, book: 'Unibet', le: min(45) });
  assert.equal(coteALaPublication(s, T, min(40)), null, 'une cote ouverte après le début du match ne compte pas');
  assert.equal(coteALaPublication({}, T, min(400)), null);
});

test('historique : noms des joueurs', () => {
  assert.deepEqual(mots('Jokic, Nikola'), mots('Nikola Jokić')); assert.deepEqual(mots('Porter Jr., Michael'), mots('Michael Porter Jr.')); assert.deepEqual(mots("Fox, De'Aaron"), mots("De'Aaron Fox"));
  const j = (playerId, playerName) => ({ playerId, playerName }), sarr = j(1, 'Sarr, Alexandre'), curry = [j(2, 'Curry, Stephen'), j(3, 'Curry, Seth')];
  assert.equal(trouverJoueur('Alex Sarr', [sarr], [sarr]), 1); assert.equal(trouverJoueur('S. Curry', curry, curry), null, 'deux candidats : personne');
  assert.equal(trouverJoueur('Stephen Curry', curry, curry), 2); assert.equal(trouverJoueur('Inconnu Total', curry, curry), null);
});
