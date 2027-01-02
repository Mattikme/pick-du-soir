// Lancer avec : node --test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'postgres://u:p@ep.test.local/db'; // lib/jobs.js crée son client à l'import ; la base et le réseau sont imités plus bas
const { coteRetenue, agree, simuler, semaines, simulationBloc, simulationHtml, importCotes, cotesSoir, cotesPubliees, cotesOn, demande, equilibre, N_MIN, DEPUIS } = await import('../lib/cotes.js');
const { default: HISTORIQUE, ESTIMEES, CONTROLE } = await import('../lib/cotes-historique.js');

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
  const piege = { valueOf: 1, toString: 1 }; // un objet qui ne se convertit ni en nombre ni en texte
  for (const p of [premiere(piege), premiere(1.8, piege), premiere(1.8, 'PMU', piege), premiere([1.8]), premiere(1.8, ['PMU'])]) assert.equal(coteRetenue(p, soir), null);
});

test('les noms des opérateurs agréés sont reconnus sous leurs écritures courantes', () => {
  assert.equal(agree('winamax.fr'), 'Winamax'); assert.equal(agree('DAZN Bet'), 'DAZN Bet'); assert.equal(agree('constructor'), null);
});

// ---------- écriture en base ----------
// Base et réseau imités : on regarde ce qu'importCotes écrit
function decor({ lignes = [], enBase = [], bilan = [], colonnes = 4, registre }) {
  const vu = { ecrit: [], lus: [], delais: [], requetes: [] };
  globalThis.fetch = async (u, o) => {
    const rep = (x, status = 200) => (x instanceof Response ? x : new Response(typeof x === 'string' ? x : JSON.stringify(x), { status }));
    if (!String(u).endsWith('/sql')) { vu.lus.push(new URL(u).hostname); vu.delais.push(o?.signal instanceof AbortSignal); return rep(...[registre(String(u))].flat()); }
    const { query, params } = JSON.parse(o.body); vu.requetes.push(query);
    if (/UPDATE/.test(query)) vu.ecrit.push({ query, params });
    return rep({ rows: /information_schema/.test(query) ? [{ n: colonnes }] : /JOIN x_cards/.test(query) ? lignes : /WHERE a\.odds IS NOT NULL OR e\.odds IS NOT NULL/.test(query) ? enBase : /LEFT JOIN player_games/.test(query) ? bilan : [] });
  };
  return vu;
}
const publiee = (day, pid) => ({ day, pid, posted_at: `${day} 17:00:08+00`, start_utc: `${day} 23:30:00+00` });
const passage = (day, cote, bookmaker) => premiere(cote, bookmaker, `${day}T17:02:01+00:00`);

test('import : la cote du registre est écrite, sans jamais remplacer une cote déjà là', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const vu = decor({ lignes: [publiee('2027-01-10', 7), publiee('2027-01-10', 8), publiee('2027-01-10', 9)], registre: () => ({ lignes: { '2027-01-10-7': passage('2027-01-10', 1.7, 'Betclic'), '2027-01-10-8': passage('2027-01-10', 1.9, 'Pinnacle') } }) });
  assert.deepEqual(await importCotes(), { historique: 0, direct: 1, estimee: 0, sans_cote: 2 });
  assert.deepEqual(vu.ecrit.map((e) => e.params), [['2027-01-10', 7, 1.7, 'Betclic', '2027-01-10T17:02:01.000Z', 'direct']]);
  assert.match(vu.ecrit[0].query, /AND odds IS NULL/);
});

test('import : première adresse en panne, la seconde répond ; les deux en panne, une erreur et rien d\'écrit', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const lignes = [publiee('2027-01-10', 7)], bon = { lignes: { '2027-01-10-7': passage('2027-01-10', 1.7, 'PMU') } };
  let vu = decor({ lignes, registre: (u) => (u.includes('gitlab') ? ['Rate limit exceeded', 429] : bon) });
  assert.equal((await importCotes()).direct, 1); assert.equal(vu.lus.length, 2);
  assert.deepEqual(vu.delais, [true, true], 'chaque lecture a un délai');
  vu = decor({ lignes, registre: () => ['<html>', 200] });
  await assert.rejects(importCotes(), /cotes illisibles/); assert.equal(vu.ecrit.length, 0);
});

test('import : une réponse valide mais sans lignes, ou un fichier énorme, fait essayer la seconde adresse', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const lignes = [publiee('2027-01-10', 7)], bon = { lignes: { '2027-01-10-7': passage('2027-01-10', 1.7, 'PMU') } };
  let envoye = 0; // un corps sans fin, par morceaux de 1 Mo
  const sansFin = () => new Response(new ReadableStream({ pull(c) { envoye++; c.enqueue(new Uint8Array(1e6)); } }));
  for (const premier of [() => ({ message: 'maintenance' }), () => ({ lignes: null }), () => ({ lignes: [] }), () => 'null', sansFin]) {
    const vu = decor({ lignes, registre: (u) => (u.includes('gitlab') ? premier() : bon) });
    assert.equal((await importCotes()).direct, 1, String(premier)); assert.equal(vu.lus.length, 2);
  }
  assert.ok(envoye < 10, `coupé après ${envoye} Mo`);
});

test('import : les cotes retrouvées après coup sont écrites comme telles, sans interroger personne', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const [cle, [cote, book, le]] = Object.entries(HISTORIQUE)[0], day = cle.slice(0, 10), pid = +cle.slice(11);
  const vu = decor({ lignes: [publiee(day, pid), publiee(day, 1)] });
  assert.deepEqual(await importCotes(), { historique: 1, direct: 0, estimee: 0, sans_cote: 1 });
  assert.deepEqual(vu.ecrit.map((e) => e.params), [[day, pid, cote, book, le, 'historique']]); assert.equal(vu.lus.length, 0);
});

test('import : une cote estimée est rangée à part, jamais avec les cotes relevées, et n\'est écrite qu\'une fois', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const [cle, [cote, le]] = Object.entries(ESTIMEES)[0], day = cle.slice(0, 10), pid = +cle.slice(11);
  let vu = decor({ lignes: [publiee(day, pid)] });
  assert.deepEqual(await importCotes(), { historique: 0, direct: 0, estimee: 1, sans_cote: 1 });
  assert.equal(vu.ecrit.length, 1); assert.match(vu.ecrit[0].query, /^INSERT INTO algo_estimations/); assert.match(vu.ecrit[0].query, /WHERE algo_estimations\.odds IS NULL$/); assert.deepEqual(vu.ecrit[0].params, [day, pid, cote, le]);
  vu = decor({ lignes: [{ ...publiee(day, pid), estimee: true }] });
  assert.equal((await importCotes()).estimee, 0); assert.equal(vu.ecrit.length, 0);
});

test('historique : cotes estimées plausibles, pour des lignes sans cote relevée, à une heure d\'après la publication', () => {
  const e = Object.entries(ESTIMEES); assert.ok(e.length > 0); assert.ok(CONTROLE.lignes > 30 && CONTROLE.ecart > 0 && CONTROLE.ecart < 10);
  for (const [cle, [cote, le]] of e) { assert.match(cle, /^20\d\d-\d\d-\d\d-\d+$/); assert.ok(cote >= 1.01 && cote <= 20, cle); assert.equal(HISTORIQUE[cle], undefined, cle); assert.ok(Date.parse(le) >= Date.parse(cle.slice(0, 10) + 'T16:00:00Z'), cle); }
});

test('historique : cotes plausibles, opérateurs agréés, relevées avant le premier soir en direct', () => {
  const e = Object.entries(HISTORIQUE); assert.ok(e.length > 0);
  for (const [cle, [cote, book, le]] of e) {
    assert.match(cle, /^20\d\d-\d\d-\d\d-\d+$/); assert.ok(cote >= 1.01 && cote <= 20, cle); assert.equal(agree(book), book, cle);
    assert.ok(cle.slice(0, 10) < DEPUIS && Date.parse(le) >= Date.parse(cle.slice(0, 10) + 'T16:00:00Z'), cle);
  }
});

test('colonnes des cotes : créées si elles manquent, avec un nouvel essai après un échec, sans toucher aux autres tables', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-11T18:00:00Z') });
  const neuf = await import('../lib/cotes.js?neuf'); t.mock.method(console, 'error', () => {});
  const vu = decor({ colonnes: 0, enBase: [enregistree()] }), marche = globalThis.fetch;
  globalThis.fetch = async (u, o) => { if (/ALTER TABLE/.test(o?.body)) throw new Error('verrou'); return marche(u, o); };
  assert.equal(await neuf.cotesOn(), false, 'colonnes refusées : pages sans cote');
  globalThis.fetch = marche; t.mock.timers.setTime(Date.parse('2027-01-12T18:00:00Z'));
  assert.equal(await neuf.cotesOn(), true);
  assert.equal(vu.requetes.filter((q) => /ALTER TABLE algo_picks ADD COLUMN IF NOT EXISTS odds numeric/.test(q)).length, 1);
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
  const c = await cotesSoir(), l = { game_id: 'g1', player_id: 7, stat: 'tpm', line: 2.5, side: 'plus', p: 0.64 };
  assert.equal(c(l), '<span class="prix">Meilleure cote relevée à 18h02 : <b>1,80</b> (Betclic)<span class="demande">Cette cote demande <b>56 %</b> de réussite pour finir à l\'équilibre. Estimation : <b>64 %</b>.</span></span>');
  assert.equal(c.valeur(l), 1.8); assert.equal(c.valeur({ ...l, line: 3.5 }), null);
  for (const autre of [{ line: 3.5 }, { side: 'moins' }, { stat: 'pts' }, { game_id: 'g2' }, { player_id: 8 }]) assert.equal(c({ ...l, ...autre }), '');
  const r = await cotesPubliees();
  assert.deepEqual(r('2027-01-10', 'Jamal Murray'), { texte: '1,80', book: 'Betclic', src: 'direct' }); assert.equal(r('2027-01-11', 'Jamal Murray'), null); assert.equal(r('2027-01-10', 'Autre Joueur'), null);
});

test('affichage : une cote estimée n\'apparaît jamais sur les lignes du soir, et porte son nom dans les résultats', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-02-01T20:00:00Z') });
  decor({ enBase: [enregistree({ odds: 1.3, odds_book: null, odds_src: 'estimee' })] });
  const c = await cotesSoir(), l = { game_id: 'g1', player_id: 7, stat: 'tpm', line: 2.5, side: 'plus', p: 0.64 };
  assert.equal(c(l), ''); assert.equal(c.valeur(l), null);
  assert.deepEqual((await cotesPubliees())('2027-01-10', 'Jamal Murray'), { texte: '1,30', book: null, src: 'estimee' });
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

test('simulation : cotes relevées et cotes estimées comptées ensemble, mais aussi chacune à part', () => {
  const s = simuler([{ ...ligne('2026-12-20', true, 1.5), src: 'direct' }, { ...ligne('2026-12-20', false, 1.8), src: 'historique' }, { ...ligne('2026-12-21', true, 1.3), src: 'estimee' }, ligne('2026-12-21', true, null)]);
  assert.equal(s.n, 3); assert.ok(Math.abs(s.solde + 0.2) < 1e-9); assert.equal(s.sans, 1); assert.equal(s.apresCoup, 1);
  assert.deepEqual([s.relevees.n, s.relevees.ok, s.estimees.n, s.estimees.ok], [2, 1, 1, 1]); assert.ok(Math.abs(s.relevees.solde + 0.5) < 1e-9 && Math.abs(s.estimees.solde - 0.3) < 1e-9);
});

const jour = (i) => new Date(Date.UTC(2026, 10, 14 + i)).toISOString().slice(0, 10), serie = (k, ok, odds = 1.6) => Array.from({ length: k }, (_, i) => ligne(jour(i), ok(i), odds));
test('pas de solde affiché avant le nombre minimum de lignes', () => {
  const n = (k) => simulationBloc(simuler(serie(k, (i) => i % 3 > 0)));
  assert.equal(n(N_MIN - 1), ''); assert.match(n(N_MIN), /Simulation sans argent réel/); assert.equal(simulationBloc(simuler([])), '');
});

test('le texte suit le résultat, pertes comprises', () => {
  const bloc = (ok, odds) => simulationBloc(simuler(serie(60, ok, odds)));
  assert.match(bloc((i) => i % 3 > 0, 1.5), /ne prouve donc rien/); assert.match(bloc(() => true, 1.9), /sans garantir la suite/);
  const perdu = bloc(() => false, 1.6); assert.match(perdu, /en dessous de zéro/); assert.match(perdu, /cette perte est trop forte/); assert.match(perdu, /−60,0/); assert.doesNotMatch(perdu, /NaN|Infinity|null|undefined/);
});

test('le texte sépare les cotes relevées des cotes estimées, et n\'en parle pas quand il n\'y en a pas', () => {
  const bloc = (src) => simulationBloc(simuler(serie(60, (i) => i % 3 > 0, 1.5).map((r, i) => ({ ...r, src: src(i) }))));
  const mixte = bloc((i) => (i < 40 ? 'direct' : 'estimee')); assert.match(mixte, /Relevées<\/th><td class="n">26\/40</); assert.match(mixte, /Estimées<\/th><td class="n">14\/20</); assert.match(mixte, new RegExp(`${CONTROLE.lignes} lignes`));
  const sans = bloc(() => 'direct'); assert.doesNotMatch(sans, /stimée/); assert.match(sans, /la cote la plus haute/);
});

test('page Résultats : la simulation porte sur les lignes jouées du bilan, avec la cote de la même ligne', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-03-01T18:00:00Z') });
  const lignes = Array.from({ length: 42 }, (_, i) => ({ day: jour(i), rank: 1, pid: 7, gid: `g${i}`, name: 'Jamal Murray', stat: 'pts', line: 20.5, p: 0.6, side: 'plus', slug: 'jamal-murray', minutes: i === 40 ? 0 : 30, pts: i % 2 ? 25 : 15, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, lu: true }));
  decor({ bilan: lignes, enBase: lignes.filter((_, i) => i !== 41).map((l) => enregistree({ day: l.day, gid: l.gid, odds: 2 })) });
  const h = await simulationHtml(); // 42 lignes : 40 jouées avec une cote (20 réussies), une non jouée, une sans cote
  assert.match(h, /20<i>\/40<\/i> <small>50 %/); assert.match(h, /Solde fictif<\/dt><dd>0 <small>unité/); assert.match(h, /1 ligne jouée sur 41 ne compte pas ici/);
});

// La page Résultats embarque des styles et des polices, que Node ne sait pas lire seul : on l'assemble comme build.mjs, sans ces fichiers
const { build } = await import('esbuild');
const assemblage = await build({ stdin: { contents: `export * from './lib/pages-resultats.js'; export { cotesPubliees } from './lib/cotes.js';`, resolveDir: `${import.meta.dirname}/..` }, bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'sans-fichiers', setup: (b) => { b.onLoad({ filter: /[\\/]assets[\\/]/ }, () => ({ contents: '', loader: 'text' })); } }] });
const resultatsPage = await import(`data:text/javascript;base64,${Buffer.from(assemblage.outputFiles[0].text).toString('base64')}`);

test('page Résultats et CSV : cote sur chaque ligne, rien tant qu\'elle peut encore arriver, « Pas de cote » ensuite', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-04-02T17:10:00Z') }); // 19h10 à Paris : les lignes du 2 avril attendent leur match
  const l = (day, pid, name, o = {}) => ({ day, rank: pid, pid, gid: `g${day}`, name, stat: 'pts', line: 20.5, p: 0.6, side: 'plus', slug: name.toLowerCase().replace(' ', '-'), minutes: 30, pts: 25, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, lu: true, ...o }), attend = { minutes: null, pts: null, lu: false };
  const lignes = [l('2027-04-02', 1, 'Avec Cote', attend), l('2027-04-02', 2, 'Sans Cote', attend), l('2027-04-01', 1, 'Avec Cote'), l('2027-04-01', 2, 'Sans Cote'), l('2027-04-01', 3, 'Cote Estimee')];
  decor({ bilan: lignes, enBase: [enregistree({ day: '2027-04-02', pid: 1, name: 'Avec Cote' }), enregistree({ day: '2027-04-01', pid: 1, name: 'Avec Cote', odds: 1.95, odds_book: 'PMU', odds_src: 'historique' }), enregistree({ day: '2027-04-01', pid: 3, name: 'Cote Estimee', odds: 1.3, odds_book: null, odds_src: 'estimee' })] });
  const h = await resultatsPage.resultats({ cotes: await resultatsPage.cotesPubliees() }), soirs = h.split('class="soiree"').slice(1).map((s) => [...s.split('</details>')[0].matchAll(/<span class="cote">(.*?)<\/span>/g)].map((m) => m[1]));
  assert.deepEqual(soirs, [['Cote <b>1,80</b>'], ['Cote <b>1,95</b>', 'Pas de cote', 'Cote estimée <b>1,30</b>']]);
  const [tete, ...csv] = (await resultatsPage.historiqueCsv()).trim().split('\r\n'); assert.match(tete, /;meilleure cote;opérateur;cote relevée$/);
  assert.deepEqual(csv.map((x) => x.split(';').slice(-3)).sort(), [['', '', ''], ['', '', ''], ['1,30', '', 'non, estimée'], ['1,80', 'Betclic', 'le soir même'], ['1,95', 'PMU', 'après coup']]);
});

test('ce que la cote demande : 1 divisé par la cote, face à la dernière estimation connue', () => {
  assert.deepEqual([1.53, 1.42, 2, 1.01].map(equilibre), [65, 70, 50, 99]);
  const lu = (r) => demande(1.53, r).replace(/<[^>]+>/g, ''), seul = 'Cette cote demande 65 % de réussite pour finir à l\'équilibre.', soir = '2026-12-26T21:30:00Z';
  assert.equal(lu({ p: 0.7 }), `${seul} Estimation : 70 %.`);
  assert.equal(lu({ p: 0.7, maj_at: soir, maj_p: 0.62 }), `${seul} Estimation : 62 %.`, 'estimation de 22 h 30');
  assert.equal(lu({ p: 0.7, maj_at: soir, maj_p: 0.69 }), `${seul} Estimation : 70 %.`, 'écart de moins de 3 points : la carte garde 70 %');
  assert.equal(lu({ p: 0.7, maj_at: soir, maj_p: null }), seul);
  assert.equal(lu({ p: 0.7, inj: 'Out' }), seul);
});

test('lire une ligne : l\'exemple du soir, avec ou sans cote', async () => {
  const { lireLigne } = await import('../lib/lire-ligne.js');
  const r = { name: 'Ausar Thompson', side: 'moins', line: 8.5, stat: 'reb', p: 0.7, proj: 7 }, a = lireLigne(r, 1.53);
  assert.deepEqual(a.map(([t]) => t), ['Moins de 8,5 rebonds', '70 % estimé', 'Projection 7', 'Cote 1,53', 'La cote demande 65 %', 'Estimation et cote']);
  assert.match(a[0][1], /finit à 8 rebonds ou moins/); assert.match(a[1][1], /environ 30 seraient manquées/); assert.match(a[3][1], /ajoute 0,53 unité fictive,/);
  assert.match(lireLigne({ ...r, side: 'plus', line: 4.5, stat: 'ast' }, null)[0][1], /finit à 5 passes ou plus/);
  assert.equal(lireLigne(r, null).length, 3);
});
