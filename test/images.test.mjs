// Images des tweets : rien de vide ni de mal calculé, et les couleurs réservées du site seulement à leur place.
// Polices remplacées par des largeurs fixes : ni réseau, ni rendu PNG.
import test from 'node:test';
import assert from 'node:assert/strict';
import { C } from '../lib/xpost.js';
import { buildCardsSvg, buildWeekSvg, buildRecapSvg, semaineTxt } from '../lib/xcards.js';
import { buildFrSvg, buildTtflSvg } from '../lib/xfans.js';

const police = { family: 'Police', asc: 0.95, desc: -0.25, adv: () => 0.45 };
const M = { bsd800: police, bsd900: police, bsd900x: police, bri600: police, bri800: police, bri800x: police };
const RESERVEES = { plus: C.plus, moins: C.moins, ok: C.ok, ko: C.ko };
// Vérifie l'image et rend les couleurs réservées qu'elle utilise
const lire = (svg) => {
  assert.doesNotMatch(svg, /undefined|NaN|null|\[object|Infinity/);
  assert.match(svg, /Stats : N(BA|HL)\.com/, 'source citée');
  assert.doesNotMatch(svg, />[^<]*(raté|pire|tombée)/i, 'ton positif (demande de MATT, 26 déc. 2026)');
  assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length, 'balises refermées');
  for (const [, x] of svg.matchAll(/<text x="(-?[\d.]+)"/g)) assert.ok(x >= 0 && x <= 1080, `texte hors de l'image : ${x}`);
  return Object.keys(RESERVEES).filter((k) => svg.includes(RESERVEES[k]));
};
const fond = () => '#334155';

const carte = (side, o = {}) => ({ name: 'Luka Dončić', league: 'nba', team: 'LAL', c1: '#552583', match: 'chez le Jazz · 3h00', line: `${side === 'moins' ? 'Moins' : 'Plus'} de 9,5 passes`, side, thr: 9.5, prob: 0.64, proj: 8.8, avg: 9.2, l10: 6, n10: 10, hist: [9, 12, 8, 5, 7, 14, 10, 9, 9, 0], ...o });
const lignes = (cards, o) => buildCardsSvg({ league: 'nba', title: 'Plus ou moins ?', dateTxt: 'samedi 26 décembre', cards, ...o }, M);

test('lignes du soir : jaune pour Plus, bleu pour Moins, jamais les couleurs des résultats', () => {
  assert.deepEqual(lire(lignes([carte('plus'), carte('plus'), carte('plus'), carte('plus')])), ['plus']);
  assert.deepEqual(lire(lignes([carte('moins'), carte('moins'), carte('moins')])), ['moins']);
  const svg = lignes([carte('plus'), carte('moins'), carte('plus', { hist: null, avg: null, proj: null }), carte('moins', { hist: [0, 0, 0, 0, 0], thr: 0.5 })], { bilan: { ok: 103, n: 148, depuis: '14 nov.' } });
  assert.deepEqual(lire(svg), ['plus', 'moins']);
  assert.match(svg, />103\/148</); assert.match(svg, /18\+ · Stats : NBA\.com, estimations maison\. Pas un conseil de pari\./);
});

test('bilans : une case cochée ou barrée par ligne', () => {
  const jours = [{ label: 'lundi 21', marks: [true, false, true, true] }, { label: 'mardi 22', marks: [false] }], svg = buildWeekSvg(jours, { ok: 3, n: 5 }, { ok: 103, n: 148 }, semaineTxt('2026-12-21', '2026-12-27'), M);
  assert.deepEqual(lire(svg), ['ok', 'ko']);
  assert.equal(svg.split('M5.5 10.5l3 3 6-7').length - 1, 3); assert.equal(svg.split('M6.5 6.5l7 7').length - 1, 2);
  assert.match(svg, />Du 21 au 27 décembre</);
  for (const n of [1, 4, 14]) lire(buildRecapSvg('nba', Array.from({ length: n }, (_, i) => ({ name: 'Alex Sarr', ok: [true, false, null][i % 3], val: 12, short: 'points', thr: 10, unit: 'points' })), 'mardi 22 décembre', M, undefined, { ok: 103, n: 148 }));
  assert.match(buildRecapSvg('nba', [{ name: 'Alex Sarr', ok: null }], 'mardi 22 décembre', M), />n&#39;a pas joué<|>n'a pas joué<|>n&apos;a pas joué</);
  assert.match(buildRecapSvg('nba', [{ name: 'Alex Sarr', ok: null, motif: 'résultat à venir' }], 'mardi 22 décembre', M), />résultat à venir</);
});

const fr = (o = {}) => ({ pid: 1, name: 'Victor Wembanyama', team: 'SAS', opp: 'Knicks', own: 110, other: 102, win: true, when: 'cette nuit', day: '2026-12-23', pts: 31, reb: 12, ast: 4, blk: 5, stl: 2, prev: Array.from({ length: 12 }, (_, i) => ({ pts: 20 + i, day: '2026-12-01' })), ...o });
test('Français et top TTFL : de 1 à 15 joueurs, sans les couleurs réservées', () => {
  for (const n of [1, 2, 5, 9, 15]) assert.deepEqual(lire(buildFrSvg(Array.from({ length: n }, (_, i) => fr({ win: i % 2 === 0 })), semaineTxt('2026-12-31', '2027-01-01'), fond, M, null)), []);
  assert.deepEqual(lire(buildFrSvg([fr({ win: false, pts: 0, reb: 0, ast: 0, blk: 0, stl: 0, prev: [] })], 'nuit du 23 au 24 décembre', fond, M, 'data:image/png;base64,AAAA')), []);
  const r = (o) => ({ name: 'Victor Wembanyama', team: 'SAS', opp: 'Hawks', home: true, start_utc: '2026-12-27T00:00:00Z', avg: 55, worst: -3, vals: [60, 58, -3, 41, 70, 55, 50, 49, 44, 40], doubt: false, ...o });
  const svg = buildTtflSvg([r(), ...Array.from({ length: 9 }, () => r({ name: 'Kentavious Caldwell-Pope', doubt: true, home: false }))], 'samedi 26 décembre', fond, M);
  assert.deepEqual(lire(svg), []);
  assert.match(svg, /contre les Hawks · 1h00/); assert.match(svg, />incertain</);
});
