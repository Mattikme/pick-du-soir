// Score final affiché le soir même : match fini, match en cours, source en panne ou trop lente. Aucun accès au réseau ni à la base.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ||= 'postgres://test:test@localhost/test';
const { phase, rendezVous, scoreDe } = await import('../lib/format.js');
const { ligneMatch } = await import('../lib/ui.js');

const equipe = (score) => ({ teamId: 1, teamTricode: 'XXX', score });
const partie = (gameId, gameStatus, hs, vs) => ({ gameId, gameStatus, homeTeam: equipe(hs), awayTeam: equipe(vs) });
const TABLEAU = { scoreboard: { gameDate: '2027-01-14', games: [partie('0022600075', 3, 112, 104), partie('0022600500', 2, 57, 61), partie('0022600501', 1, 0, 0)] } };
const ilYA = (h) => new Date(Date.now() - h * 36e5).toISOString();
const match = (gid, h, plus = {}) => ({ gid, d: '2027-01-14', home: 'SAS', away: 'NOP', start_utc: ilYA(h), done: false, hs: null, vs: null, ...plus });

// Charge lib/direct.js à neuf avec un faux réseau : chaque cas a sa propre mémoire d'une minute
let n = 0;
async function lire(ms, faux) {
  const vrai = globalThis.fetch, appels = [];
  globalThis.fetch = (url, o) => { appels.push(url); return faux(url, o); };
  try { const { scoresDuSoir } = await import(`../lib/direct.js?cas=${++n}`); return { ms: await scoresDuSoir(ms), appels }; } finally { globalThis.fetch = vrai; }
}
const repond = (corps, status = 200) => async () => new Response(JSON.stringify(corps), { status });

test('match fini : le score s\'affiche, m.done ne change pas', async () => {
  const { ms: [m], appels } = await lire([match('0022600075', 2.3)], repond(TABLEAU));
  assert.deepEqual([m.done, m.hs, scoreDe(m)], [false, null, { hs: 112, vs: 104 }]);
  assert.equal(appels.length, 1);
  assert.equal(phase(m), 'fini');
  assert.equal(rendezVous('nba', 'NOP', m, '2027-01-14'), 'Chez les Spurs : défaite 104-112');
  assert.equal(rendezVous('nba', 'SAS', m, '2027-01-14'), 'Contre les Pelicans : victoire 112-104');
  const html = ligneMatch('nba', m);
  assert.match(html, /Fini/);
  assert.match(html, /class="gagne">.*Spurs.*<b>112<\/b>/);
  assert.doesNotMatch(html, /score à venir|en cours/);
});

test('match en cours ou pas commencé : aucun score affiché', async () => {
  const { ms } = await lire([match('0022600500', 2), match('0022600501', -1), match('0022600999', 3.5)], repond(TABLEAU));
  assert.deepEqual(ms.map(scoreDe), [null, null, null]);
  assert.deepEqual(ms.map(phase), ['encours', 'avenir', 'attente']);
  assert.match(ligneMatch('nba', ms[0]), /en cours/);
});

test('rien à attendre : la source n\'est pas lue', async () => {
  const { appels, ms } = await lire([match('0022600075', 30), match('0022600075', 1), match('0022600075', 3, { done: true, hs: 99, vs: 98 })], repond(TABLEAU));
  assert.equal(appels.length, 0);
  assert.deepEqual([scoreDe(ms[0]), scoreDe(ms[1]), scoreDe(ms[2]).hs], [null, null, 99]);
});

test('source en panne, refusée ou illisible : « score à venir », sans erreur', async () => {
  for (const faux of [async () => { throw new Error('réseau coupé'); }, repond({}, 403), repond({}, 500), repond({ scoreboard: null }), async () => new Response('<html>')]) {
    const { ms: [m], appels } = await lire([match('0022600075', 4)], faux);
    assert.equal(scoreDe(m), null);
    assert.equal(appels.length, 1);
    assert.match(ligneMatch('nba', m), /score à venir/);
  }
});

test('source trop lente : abandon après 2 secondes', async () => {
  const garde = setTimeout(() => {}, 5000), debut = Date.now();
  const { ms: [m] } = await lire([match('0022600075', 4)], (url, { signal }) => new Promise((ok, ko) => { signal.addEventListener('abort', () => ko(signal.reason)); }));
  clearTimeout(garde);
  assert.equal(scoreDe(m), null);
  assert.ok(Date.now() - debut < 2600);
});
