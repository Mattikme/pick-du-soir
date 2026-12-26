// Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep.test.local/db'; // base et réseau imités plus bas
const { derniereCote, noterCloture } = await import('../lib/cloture.js');

const debut = '2026-12-27 00:00:00+00', offre = (bookmaker, cote) => ({ bookmaker, cote });
const entree = (offres, lu_le = '2026-12-26T23:52:01+00:00') => ({ lu_le, offres, premiere: { cote: 1.42, bookmaker: 'Betclic', le: '2026-12-26T17:04:01+00:00' } });

test('la dernière cote est la meilleure des opérateurs agréés, au dernier relevé d\'avant-match', () => {
  assert.deepEqual(derniereCote(entree([offre('PMU', 1.17), offre('Pinnacle', 1.4), offre('Betclic', 1.25), offre('Unibet', '1.9'), offre('Vbet', 0), null]), debut),
    { cote: 1.25, book: 'Betclic', offres: [{ book: 'Betclic', cote: 1.25 }, { book: 'PMU', cote: 1.17 }], le: '2026-12-26T23:52:01.000Z' });
  assert.deepEqual(derniereCote(entree([]), debut), { cote: null, book: null, offres: [], le: '2026-12-26T23:52:01.000Z' }, 'ligne retirée partout');
});

test('un relevé fait pendant le match, ou illisible, est refusé', () => {
  for (const e of [entree([offre('PMU', 1.2)], '2026-12-27T00:00:00Z'), entree([offre('PMU', 1.2)], 'hier'), entree([offre('PMU', 1.2)], null), entree('x'), { offres: [] }, null, undefined, 'x']) assert.equal(derniereCote(e, debut), null);
});

function decor(lignes, registre) {
  const vu = { ecrit: [], lus: 0, requetes: [] };
  globalThis.fetch = async (u, o) => {
    if (!String(u).endsWith('/sql')) { vu.lus++; return new Response(JSON.stringify({ lignes: registre })); }
    const { query, params } = JSON.parse(o.body); vu.requetes.push(query);
    if (/INSERT|UPDATE|DELETE|ALTER/.test(query)) vu.ecrit.push({ query, params });
    return new Response(JSON.stringify({ rows: /LEFT JOIN algo_cloture/.test(query) ? lignes : [] }));
  };
  return vu;
}

test('chaque ligne est notée une fois, dans sa propre table ; une ligne sans relevé attend', async () => {
  const vu = decor([{ day: '2026-12-26', pid: 7, start_utc: debut }, { day: '2026-12-26', pid: 8, start_utc: debut }], { '2026-12-26-7': entree([offre('Betclic', 1.25)]) });
  assert.deepEqual(await noterCloture(), { notees: 1, sans_releve: 1 });
  assert.equal(vu.ecrit.length, 1); assert.match(vu.ecrit[0].query, /INSERT INTO algo_cloture .* ON CONFLICT DO NOTHING/);
  assert.deepEqual(vu.ecrit[0].params.slice(0, 4).map(String), ['2026-12-26', '7', '1.25', 'Betclic']);
});

test('sans match commencé à noter, le registre n\'est pas lu', async () => {
  const vu = decor([], {});
  assert.deepEqual(await noterCloture(), { notees: 0 }); assert.equal(vu.lus, 0); assert.equal(vu.ecrit.length, 0);
});
