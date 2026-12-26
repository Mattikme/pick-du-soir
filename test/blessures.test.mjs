// Traduction des brèves blessures et statut pour une soirée. Exemples réels du relevé du 25 décembre 2026. Lancer : node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { absentsDe, injuryFR, motif, statutPour } from '../lib/injury-fr.js';

const VEN = '2026-12-25', SAM = '2026-12-26', LE25 = Date.parse('2026-12-25T15:00:00Z');
const statut = (status, detail, ymd) => statutPour(status, detail, ymd, LE25);

test('durées : fourchettes, minimums et durées vagues', () => {
  const cas = [
    ["Wiggins has been diagnosed with left Achilles tendinitis and will be re-evaluated in 10-14 days, Brad Rowland of the Locked On Podcast Network reports.", "Tendon d'Achille gauche : sera réévalué dans 10 à 14 jours."],
    ["Traore will be re-evaluated in approximately 8-10 weeks due to a right hamstring strain, Michael Scotto of HoopsHype.com reports.", 'Élongation aux ischio-jambiers droits : sera réévalué dans environ 8 à 10 semaines.'],
    ["Peterson is expected to miss one to two weeks with a strained groin, Tim MacMahon of ESPN.com reports.", "Élongation à l'aine : absent 1 à 2 semaines."],
    ["Cunningham (knee) will miss at least two more weeks, per Shams Charania of ESPN.", 'Genou : absent au moins 2 semaines.'],
    ["Fox is expected to miss several weeks due to a right hamstring strain, Shams Charania of ESPN reports.", 'Élongation aux ischio-jambiers droits : absent plusieurs semaines.'],
    ["Embiid will be re-evaluated in one week due to a left ankle sprain/bone bruise, Kris Rhim of ESPN reports.", 'Entorse à la cheville gauche : sera réévalué dans 1 semaine.'],
    ["Newell underwent surgery Tuesday for a plantar plate tear in his left great toe, and he will be re-evaluated in approximately four months.", 'Plaque plantaire gauche : opéré, sera réévalué dans environ 4 mois.'],
  ];
  for (const [en, fr] of cas) assert.equal(injuryFR(en, 'Out'), fr);
});

test('fin de saison, retour visé et articles des équipes', () => {
  const cas = [
    ["Bitadze was diagnosed with a ruptured left pectoral tendon and will miss the remainder of the 2026-27 campaign, Jason Beede of the Orlando Sentinel reports.", 'Déchirure au pectoral gauche : absent pour toute la saison.'],
    ["Edwards (knee) is aiming for a mid-to-late January return, Shams Charania of ESPN reports.", 'Genou : retour visé en janvier.'],
    ["Leonard (knee) will be sidelined until at least the All-Star break after undergoing arthroscopic surgery to address swelling.", "Genou : absent au moins jusqu'à la pause du All-Star Game."],
    ["Diabate (concussion) is out for Wednesday's game against the Magic.", 'Commotion cérébrale : forfait pour le match de mercredi contre le Magic.'],
    ["Black (ankle) is listed as out for Wednesday's game against Dallas.", 'Cheville : forfait pour le match de mercredi contre Dallas.'],
    ["Morant (nose) is out for Wednesday's game against the Celtics.", 'Nez : forfait pour le match de mercredi contre les Celtics.'],
  ];
  for (const [en, fr] of cas) assert.equal(injuryFR(en, 'Out'), fr);
  assert.equal(injuryFR('', 'Out'), '');
});

test("statut d'une soirée : une absence annoncée pour un autre jour reste à confirmer", () => {
  const forfait = "Beringer (knee) has been ruled out for Friday's game against Oklahoma City.";
  assert.equal(statut('Out', forfait, VEN), 'absent');
  assert.equal(statut('Out', forfait, SAM), 'confirmer');
  assert.equal(statut('Out', "Green (abdomen) is probable for Friday's game against the Nuggets.", VEN), 'probable'); // le relevé disait encore « Out »
  assert.equal(statut('Out', "DiVincenzo (Achilles) is listed as questionable for Friday's game against Oklahoma City.", VEN), 'doute');
  assert.equal(statut('Day-To-Day', "White won't return to Wednesday's game against the Magic due to a left groin injury.", SAM), 'doute');
  assert.equal(statut('Out', 'Fox is expected to miss several weeks due to a right hamstring strain.', SAM), 'absent'); // absence longue : pas de jour à vérifier
  assert.equal(statut('Out', 'Newell underwent surgery Tuesday for a plantar plate tear in his left great toe.', SAM), 'absent'); // le jour est celui de l'opération
  assert.equal(statut('Out', null, SAM), 'absent');
});

test('match lointain : seules les absences en mois sont sûres', () => {
  const PARIS = '2027-01-14'; // un jeudi, dans trois semaines
  assert.equal(statut('Out', "Vassell (knee) has been ruled out for Thursday's game against the Jazz.", PARIS), 'confirmer');
  assert.equal(statut('Day-To-Day', 'Wembanyama (ankle) is day-to-day.', PARIS), 'confirmer');
  assert.equal(statut('Out', 'Sochan will miss the remainder of the season with a torn left ACL.', PARIS), 'absent');
});

test("absents d'une équipe : les absences sûres d'abord", () => {
  const j = (id, name, team, status, detail) => [id, { player_id: id, name, slug: name.toLowerCase(), team, status, detail }];
  const bl = new Map([j(1, 'Aaron', 'BOS', 'Day-To-Day', "Aaron is questionable for Friday's game against the Heat."), j(2, 'Abe', 'BOS', 'Out', "Abe (knee) is out for Friday's game against the Heat."), j(3, 'Moe', 'MIA', 'Out', null)]);
  const r = absentsDe(bl, 'BOS', VEN, LE25);
  assert.deepEqual(r.map((x) => [x.name, x.statut]), [['Abe', 'absent'], ['Aaron', 'doute']]);
  assert.equal(r[0].raison, 'Genou : forfait pour le match de vendredi contre le Heat.');
});

test("motif : on ne répète pas ce que dit l'étiquette", () => {
  const doncic = "Doncic (quad) has been ruled out for Friday's game against the 76ers.";
  assert.equal(motif(doncic, 'Out', VEN), 'Quadriceps.');
  assert.equal(motif(doncic, 'Out', SAM), 'Quadriceps : forfait pour le match de vendredi contre les 76ers.');
  assert.equal(motif('Fox is expected to miss several weeks due to a right hamstring strain.', 'Out', VEN), 'Élongation aux ischio-jambiers droits : absent plusieurs semaines.');
  assert.equal(motif("Porzingis won't play Friday.", 'Out', VEN), '');
  assert.equal(motif(null, 'Out', VEN), '');
});
