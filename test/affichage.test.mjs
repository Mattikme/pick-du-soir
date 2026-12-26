// Textes et nombres affichés sur le site (lib/format.js, lib/ui.js). Lancer : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep-test.local.test/pds'; // aucune requête n'est faite ici
const { dateValide, fr1, fr1f, heureSoir, instantParis, leNom, minSec, nomStat, ordinal, phase, plur, quand, rendezVous, soirFR } = await import('../lib/format.js');
const { affiche, forme, raisons, sens } = await import('../lib/ui.js');

const texte = (html) => html.replace(/<[^>]+>/g, '');

test('les nombres s\'arrondissent comme à l\'école, avec une virgule', () => {
  assert.deepEqual([3.65, 1.005, 25, 0, -2.25].map(fr1), ['3,7', '1', '25', '0', '-2,3']);
  assert.deepEqual([3.65, 25, null].map(fr1f), ['3,7', '25,0', '–']);
});
test('un temps de jeu n\'affiche jamais 60 secondes', () => {
  assert.deepEqual([539.7, 1139.6, 61, 0].map(minSec), ['9:00', '19:00', '1:01', '0:00']);
});
test('accords et abréviations', () => {
  assert.deepEqual([ordinal(1), ordinal(2), plur(1, 'match'), plur(0, 'match'), plur(2, 'match'), nomStat('tpm', 1.5), nomStat('pts', 2)], ['1er', '2e', '1 match', '0 match', '2 matchs', 'panier à 3 points', 'points']);
  assert.deepEqual([leNom('nba', 'MIA'), leNom('nba', 'BOS'), leNom('nhl', 'COL')], ['le Heat', 'les Celtics', 'l\'Avalanche']);
});
test('une soirée américaine se lit en heure de Paris', () => {
  assert.equal(quand('2026-12-25', '2026-12-25T19:30:00Z', '2026-12-25'), 'ce soir à 20h30');
  assert.equal(quand('2026-12-25', '2026-12-26T01:00:00Z', '2026-12-25'), 'cette nuit à 2h00');
  assert.equal(quand('2026-12-31', '2027-01-01T00:00:00Z', '2026-12-25'), 'dans la nuit du 31 décembre au 1er janvier à 1h00');
  assert.equal(soirFR('2026-12-25', '2026-12-26T01:00:00Z'), 'nuit du vendredi 25 au samedi 26 décembre');
  assert.equal(new Date(instantParis('2026-07-01', 18)).toISOString(), '2026-07-01T16:00:00.000Z');
  assert.deepEqual([dateValide('2026-02-29'), dateValide('2028-02-29')], [false, true]);
});
test('une carte dit qui joue chez qui, et le jour d\'un match d\'après minuit', () => {
  assert.deepEqual([affiche({ team: 'DEN', opp: 'GSW', home: false }), affiche({ team: 'MIN', opp: 'OKC', home: true })], ['DEN chez GSW', 'MIN reçoit OKC']);
  assert.deepEqual([heureSoir('2026-12-25T19:30:00Z'), heureSoir('2026-12-26T03:30:00Z'), heureSoir(null)], ['20h30', 'sam.\u00a04h30', '']);
});
test('un match commencé n\'est plus annoncé', () => {
  const m = (h, plus = {}) => ({ d: '2026-12-25', home: 'BOS', away: 'MIA', start_utc: new Date(Date.now() + h * 36e5).toISOString(), done: false, hs: null, vs: null, ...plus });
  assert.deepEqual([phase(m(2)), phase(m(-1)), phase(m(-5)), phase(m(-5, { done: true, hs: 107, vs: 104 }))], ['avenir', 'encours', 'attente', 'fini']);
  assert.match(rendezVous('nba', 'BOS', m(2), '2026-12-25'), /^Reçoit le Heat /);
  assert.equal(rendezVous('nba', 'BOS', m(-1), '2026-12-25'), 'Contre le Heat : match en cours');
  assert.equal(rendezVous('nba', 'MIA', m(-5), '2026-12-25'), 'Chez les Celtics : score à venir');
});
test('une ligne, sa forme et ses raisons', () => {
  const r = { side: 'moins', line: 2.5, stat: 'tpm', l10: 0, n10: 10 };
  assert.equal(texte(sens(r)), 'Moins de 2,5 paniers à 3 points');
  assert.equal(texte(forme(r)), 'En dessous de 2,5 dans aucun de ses 10 derniers matchs.');
  const e = { accroche: null, raisons: [{ texte: 'Première raison.' }, { texte: 'Deuxième raison.' }], contre: { texte: 'Contre le Heat, moins de points.' } }, html = raisons(e, 0.674);
  assert.match(html, /^<p class="motif">Première raison\.<\/p><details><summary>Pourquoi 67 % \?/); // la première se lit sans rien ouvrir
  assert.match(html, /En sens inverse : contre le Heat/);
  assert.equal(raisons({ accroche: 'Presque pile ou face.', raisons: [], contre: null }, 0.52), '<p class="motif">Presque pile ou face.</p>'); // jamais de dépliant vide
  assert.equal(raisons(null), '');
});
