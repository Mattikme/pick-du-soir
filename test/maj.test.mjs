// Vérification de 22 h 30 : nouvelle estimation des lignes publiées (lib/maj.js, lib/ui.js). Lancer : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep-test.local.test/pds'; // aucune requête n'est faite ici
const { recalcul } = await import('../lib/maj.js');
const { carteLigne, majTexte } = await import('../lib/ui.js');

test('la nouvelle probabilité est toujours celle du côté publié', () => {
  const board = [{ player_id: 1, lines: [{ stat: 'pts', line: 20.5, side: 'plus', p: 0.7 }, { stat: 'reb', line: 5.5, side: 'plus', p: 0.6 }] }, { player_id: 2, lines: [{ stat: 'ast', line: 4.5, side: 'moins', p: 0.58 }] }];
  const r = recalcul([{ pid: 1, stat: 'pts', line: 20.5, side: 'plus' }, { pid: 2, stat: 'ast', line: 4.5, side: 'plus' }, { pid: 3, stat: 'pts', line: 11.5, side: 'plus' }, { pid: 1, stat: 'pts', line: 22.5, side: 'plus' }], board);
  assert.deepEqual(r.map((x) => x.p && Math.round(x.p * 100)), [70, 42, null, null]);
});
test('la phrase n\'apparaît que si l\'estimation bouge d\'au moins 3 points', () => {
  assert.equal(majTexte({ p: 0.64, maj_at: 1, maj_p: 0.62 }), '');
  assert.equal(majTexte({ p: 0.64, maj_at: 1, maj_p: null, inj: 'Out' }), '');
  assert.match(majTexte({ p: 0.64, maj_at: 1, maj_p: null }), /à vérifier/);
  assert.equal(majTexte({ p: 0.64 }), '');
  assert.equal(majTexte({ p: 0.64, maj_at: 1, maj_p: 0.58 }), 'Avec les dernières absences connues, l\'estimation passe de 64 à 58 %.');
  assert.match(majTexte({ p: 0.6, maj_at: 1, maj_p: 0.46 }), /penche maintenant de l'autre côté/);
});
test('la carte garde le pourcentage de 18 h, et l\'absence du joueur passe avant', () => {
  const r = { name: 'Alex Sarr', slug: 'alex-sarr', player_id: 1, team: 'WAS', opp: 'BOS', home: true, start_utc: '2026-12-27T01:00:00Z', stat: 'pts', line: 20.5, side: 'plus', p: 0.64, proj: 22, vals: [20, 25, 18], adv: ['BOS', 'MIA', 'NYK'], l10: 1, n10: 3, maj_at: '2026-12-26T21:30:00Z', maj_p: 0.71 };
  const html = carteLigne(r);
  assert.match(html, /22 h 30/); assert.match(html, /de 64 à 71 %/); assert.match(html, /64/);
  const absent = carteLigne({ ...r, inj: 'Out' });
  assert.match(absent, /Blessure annoncée après la publication/); assert.doesNotMatch(absent, /22 h 30/);
});
