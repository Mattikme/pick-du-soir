// Pages pour les fans : répartition des Français, chiffres mis en avant, ville des matchs. Lancer : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep-test.local.test/pds'; // aucune requête n'est faite ici
const { fortes, repartir, total } = await import('../lib/fans.js');
const { LIEUX, lieuDe } = await import('../lib/lieux.js');

const matchs = [{ gid: '1', home: 'MIL', away: 'MIN', hs: 96, vs: 104, done: true }, { gid: '2', home: 'BKN', away: 'SAS', hs: 90, vs: 94, done: true }];
const stats = (player_id, gid, team, minutes, pts, reb = 0, ast = 0) => ({ player_id, gid, team, minutes, pts, reb, ast, stl: 0, blk: 0 });

test('nuit des Français : ont joué, pas entrés en jeu, au repos', () => {
  const joueurs = [{ player_id: 1, name: 'Dieng', team: 'MIL' }, { player_id: 2, name: 'Gobert', team: 'MIN' }, { player_id: 3, name: 'Traore', team: 'BKN' }, { player_id: 4, name: 'Batum', team: 'LAC' }, { player_id: 5, name: 'Beringer', team: 'MIN' }];
  const r = repartir(joueurs, matchs, [stats(1, '1', 'MIL', 23, 0, 1, 4), stats(2, '1', 'MIN', 40, 23, 18, 3), stats(5, '1', 'MIN', 0, 0)]);
  assert.deepEqual(r.joues.map((x) => x.name), ['Gobert', 'Dieng']); // du match le plus complet au moins complet
  assert.deepEqual(r.sans.map((x) => x.name), ['Traore', 'Beringer']); // absent de la feuille, ou feuille à 0 minute
  assert.deepEqual(r.repos.map((x) => x.name), ['Batum']);
  const [g, d] = r.joues;
  assert.deepEqual([g.dom, g.opp, g.pour, g.contre], [false, 'MIL', 104, 96]);
  assert.deepEqual([d.dom, d.opp, d.pour, d.contre], [true, 'MIN', 96, 104]);
});

test('joueur transféré depuis : le match reste celui de son ancienne équipe', () => {
  const r = repartir([{ player_id: 9, name: 'Rupert', team: 'PHI' }], matchs, [stats(9, '2', 'BKN', 12, 5)]);
  assert.deepEqual([r.joues[0].team, r.joues[0].opp, r.joues[0].pour], ['BKN', 'SAS', 90]);
});

test('chiffres mis en avant : les points, puis les deux meilleures autres stats, sans les zéros', () => {
  assert.deepEqual(fortes({ pts: 25, reb: 16, ast: 0, stl: 2, blk: 2 }), [['pts', 25], ['reb', 16], ['blk', 2]]);
  assert.deepEqual(fortes({ pts: 8, reb: 0, ast: 0, stl: 0, blk: 0 }), [['pts', 8]]);
  assert.equal(total({ pts: 25, reb: 16, ast: 0, stl: 2, blk: 2 }), 45);
});

test('ville du match : terrains neutres, États et noms français', () => {
  assert.equal(lieuDe({ gid: '0022600075', home: 'SAS' }), 'Paris');
  assert.equal(lieuDe({ gid: '0022600076', home: 'NOP' }), 'Manchester');
  assert.equal(lieuDe({ gid: '1', home: 'SAS' }), 'San Antonio');
  assert.equal(lieuDe({ gid: '1', home: 'GSW' }), 'San Francisco');
  assert.equal(lieuDe({ gid: '1', home: 'NOP' }), 'La Nouvelle-Orléans');
  assert.ok(Object.keys(LIEUX).every((id) => /^00226\d{5}$/.test(id))); // identifiants de la saison régulière 2026-27
});
