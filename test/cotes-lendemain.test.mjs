// Rattrapage du lendemain (lib/cotes-lendemain.js) : base et OddsPapi imités. Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep.test.local/db';
const { completerCotes } = await import('../lib/cotes-lendemain.js');

const suite = (...e) => e.map(([date, price]) => ({ createdAt: date, price, active: true })), tot = '2027-01-09T17:00:00Z';
const ligne = (pid, name, side = 'plus') => ({ day: '2027-01-09', pid, name, stat: 'pts', thr: '20.5', side, publiee: '2027-01-09 17:00:08+00', debut: '2027-01-10 01:00:00+00', dom: 'Nuggets', ext: 'Nets' });
const MARCHES = [[1, 19.5], [2, 20.5], [3, 21.5]].map(([marketId, handicap]) => ({ sportId: 11, playerProp: true, period: 'result', marketId, marketType: 'playertotals-points', handicap, outcomes: [{ outcomeId: marketId * 10, outcomeName: 'Over' }] }));
const JOUEURS = [[1, 'Exacte, Cote'], [2, 'Estimee, Cote'], [3, 'Rien, Du Tout']].map(([playerId, playerName]) => ({ playerId, playerName }));
// ce que PMU affichait : pour le joueur 1 la ligne exacte, pour le 2 les deux seuils voisins, pour le 3 rien
const PMU = { 1: { 2: 1.7 }, 2: { 1: 1.25, 3: 1 / 0.6 }, 3: {} };
function decor(lignes, { panne = false } = {}) {
  const journal = [];
  globalThis.fetch = async (u, o) => {
    assert.match(String(u), /\/sql$/, 'aucun autre appel réseau que la base'); const { query, params } = JSON.parse(o.body);
    if (/^(INSERT|UPDATE)/.test(query)) journal.push([query.split(' ').slice(0, 3).join(' ').replace(' SET', ''), ...params]);
    return Response.json({ rows: /information_schema/.test(query) ? [{ n: 4 }] : /g\.status = 3/.test(query) ? lignes : [] });
  };
  const lire = async (chemin, p) => {
    journal.push(['lu', chemin]); if (panne) throw new Error('OddsPapi /v4/fixtures : HTTP 401');
    if (chemin === '/fixtures') return p.tournamentId === 132 ? [{ fixtureId: 'f', startTime: '2027-01-10T01:10:00Z', participant1Id: 5, participant2Id: 6, participant1Name: 'Denver Nuggets', participant2Name: 'Brooklyn Nets' }] : {};
    if (chemin === '/markets') return MARCHES; if (chemin === '/players') return { participants: { 5: { players: JOUEURS } } };
    if (!p.bookmakers.includes('pmu')) return {};
    return { bookmakers: { pmu: { markets: Object.fromEntries(Object.entries(PMU[p.playerId]).map(([m, cote]) => [m, { outcomes: { [m * 10]: { players: { [p.playerId]: suite([tot, cote]) } } } }])) } } };
  };
  return { journal, lire, ecrits: () => journal.filter(([x]) => x !== 'lu') };
}

test('sans clé, rien ne se passe', async () => {
  globalThis.fetch = async () => assert.fail('aucun appel attendu');
  assert.ok((await completerCotes({ cle: '' })).inactif);
});

test('ligne exacte retrouvée : cote enregistrée ; sinon cote estimée, rangée à part ; sinon l\'essai est noté', async () => {
  const d = decor([ligne(1, 'Cote Exacte'), ligne(2, 'Cote Estimee'), ligne(3, 'Du Tout Rien')]), r = await completerCotes({ lire: d.lire });
  assert.deepEqual({ ...r, manque: r.manque.length }, { cherchees: 3, exactes: 1, estimees: 1, manque: 1 }); assert.match(r.manque[0], /^Du Tout Rien/);
  assert.deepEqual(d.ecrits(), [['INSERT INTO algo_estimations', '2027-01-09', 1, null, null], ['INSERT INTO algo_estimations', '2027-01-09', 2, null, null], ['INSERT INTO algo_estimations', '2027-01-09', 3, null, null],
    ['UPDATE algo_picks', '2027-01-09', 1, 1.7, 'PMU', '2027-01-09T17:05:08.000Z', 'historique'], ['INSERT INTO algo_estimations', '2027-01-09', 2, 1.43, '2027-01-09T17:05:08.000Z']]);
});

test('l\'essai est noté avant le premier appel : une panne ne fait pas recommencer toutes les 30 minutes', async () => {
  const d = decor([ligne(1, 'Cote Exacte')], { panne: true });
  await assert.rejects(completerCotes({ lire: d.lire }), /HTTP 401/); assert.equal(d.journal[0][0], 'INSERT INTO algo_estimations'); assert.equal(d.ecrits().length, 1);
});

test('rien à compléter : aucun appel à OddsPapi', async () => { const d = decor([]); assert.deepEqual(await completerCotes({ lire: d.lire }), { cherchees: 0 }); assert.equal(d.journal.length, 0); });
