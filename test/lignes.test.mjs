// Modèle des lignes : coéquipiers absents et phrases d'explication (lib/lignes.js, lib/pourquoi.js). Lancer : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep-test.local.test/pds'; // aucune requête n'est faite ici
const { absences, absencesDuSoir, debutSaison, evalStat, MODELS } = await import('../lib/lignes.js');
const { pourquoi } = await import('../lib/pourquoi.js');

const VAL = { pts: (r) => r.pts };
const match = (...l) => l.map(([pid, min, pts]) => ({ pid, min, pts }));
const PROCHE = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);

test('un absent compte pour la part des points qu\'il marque d\'habitude', () => {
  const m = Array.from({ length: 6 }, () => match([1, 34, 30], [2, 30, 20], [3, 20, 50]));
  PROCHE(absences(m, VAL, (p) => p === 1).parts.pts, 0.3);
  assert.deepEqual(absences(m, VAL, (p) => p === 1).manq, [1]);
  PROCHE(absences(m, VAL, () => false).parts.pts, 0);
});
test('un joueur absent depuis longtemps est déjà dans les moyennes ; son retour fait baisser la part des autres', () => {
  const avec = match([1, 34, 30], [2, 30, 70]), sans = match([2, 30, 100]);
  const m = [avec, avec, avec, sans, sans, sans]; // moyenne de l'équipe : 100 points ; le joueur 1 en marquait 30 et a manqué un match sur deux
  PROCHE(absences(m, VAL, (p) => p === 1).parts.pts, 0.15);
  PROCHE(absences(m, VAL, () => false).parts.pts, -0.15);
});
test('moins de 3 matchs dans la saison, ou joueur hors rotation : rien', () => {
  const m = Array.from({ length: 5 }, () => match([1, 34, 90], [2, 8, 10]));
  assert.equal(absences(m.slice(0, 2), VAL, () => true).parts.pts, 0);
  assert.equal(absences(m, VAL, (p) => p === 2).parts.pts, 0);
  assert.deepEqual(['2026-07-31', '2026-08-01', '2027-03-02'].map(debutSaison), ['2025-08-01', '2026-08-01', '2026-08-01']);
});
test('qui est absent ce soir', () => {
  const l = (pid, plus = {}, rns = [1, 2, 3, 4, 5]) => rns.map((rn) => ({ tm: 9, gid: 'g' + rn, rn, pid, name: 'J' + pid, min: 30, pts: 20, reb: 5, ast: 5, tpm: 2, parti: false, forfait: false, pct: null, ...plus }));
  const manq = (...r) => absencesDuSoir(r.flat().sort((a, b) => b.rn - a.rn))[9].manq;
  assert.deepEqual(manq(l(1), l(2, { forfait: true })), ['J2']);
  assert.deepEqual(manq(l(1), l(2, { pct: 50 })), ['J2']);
  assert.deepEqual(manq(l(1), l(2, {}, [4, 5, 6])), ['J2'], 'absent des 3 derniers matchs');
  assert.deepEqual(manq(l(1), l(2, { pct: 100 }, [4, 5, 6])), [], 'annoncé de retour');
  assert.deepEqual(manq(l(1), l(2, { parti: true })), [], 'parti ailleurs : compté, mais pas nommé');
  assert.ok(absencesDuSoir([...l(1), ...l(2, { parti: true })].sort((a, b) => b.rn - a.rn))[9].parts.pts > 0.4);
});
test('plus d\'absents : la probabilité de « Plus » monte, et la raison le dit', () => {
  const v = Array.from({ length: 40 }, (_, i) => 18 + (i % 5)), mins = v.map(() => 32), M = MODELS.nba;
  const e = (abs, manq) => evalStat(M, v, mins, 12.5, { home: true, rest: 2, oppr: 1, abs, manq });
  assert.ok(e(0.3).pPlus > e(0).pPlus && e(0).pPlus > e(-0.2).pPlus);
  const ligne = (abs, manq) => { const { pPlus, expl, line, proj } = e(abs, manq), side = pPlus >= 0.5 ? 'plus' : 'moins'; return { stat: 'pts', opp: 'BOS', side, line, proj, p: Math.max(pPlus, 1 - pPlus), vals: v.slice(-10), avg10: 20, l10: 5, n10: 10, ...expl }; };
  const r = pourquoi(ligne(0.5, ['Stephen Curry', 'Jimmy Butler III']), M).raisons.find((x) => x.cle === 'absents');
  assert.equal(r.texte, 'Son équipe a plus d\'absents que sur ses derniers matchs, sans Stephen Curry et Jimmy Butler III : il y a plus de ballons à prendre.');
  const vieille = ligne(0.5); delete vieille.f.abs;
  assert.equal(pourquoi(vieille, M), null, 'ligne enregistrée avec la première version');
});
