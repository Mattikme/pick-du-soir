// Essaie le site construit (build.mjs). Adresses du site : pas de lien à filtre vers une fiche joueur, plan du site sans « ? », anciennes adresses redirigées. Fausse base, aucun réseau.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
Object.assign(process.env, { DATABASE_URL: 'postgres://test:test@ep-test.local.test/pds', CRON_SECRET: 'cle-de-test' });

// Les classements autorisés à garder un « ? » (choix du 26 déc. 2026) : chacun a son titre, son contenu et sa propre adresse officielle
const CLASSEMENTS = /^\/joueurs\?stat=(reb|ast|tpm|blk|stl)$/, CLASSEMENTS_NHL = /^\/nhl\/joueurs\?stat=(g|a)$/;

const NBA = { player_id: 1, name: 'Test Joueur', slug: 'test-joueur', team: 'BOS', position: 'G', mj: 20, min: 30, pts: 20, reb: 5, ast: 5, stl: 1, blk: 1, tpm: 2, ttfl: 30, tirs: 0.5, trois: 0.4, lf: 0.8, dernier: '2026-12-20' };
const NHL = { player_id: 2, name: 'Test Patineur', slug: 'test-patineur', team: 'SEA', position: 'C', mj: 20, g: 5, a: 6, p: 11, sog: 2, toi: 900, dernier: '2026-12-20' };
const jours = Array.from({ length: 12 }, (_, i) => `2026-12-${String(20 - i).padStart(2, '0')}`);
function lignes(q) {
  if (/max\(season\)/.test(q)) return [{ s: /nhl_games/.test(q) ? 20262027 : '2026-27' }];
  if (/AS mj/.test(q)) return [/nhl_/.test(q) ? NHL : NBA];
  if (/max\(g\.game_date\)/.test(q)) return [{ slug: /nhl_/.test(q) ? NHL.slug : NBA.slug, d: '2026-12-20' }];
  if (/WHERE (p\.)?slug = \$1/.test(q)) return [/nhl_/.test(q) ? NHL : { ...NBA, team_id: 1 }];
  if (/row_number\(\)/.test(q) && /player_id = \$1/.test(q)) return jours.map((d, i) => (/nhl_/.test(q)
    ? { d, opp: 'VGK', home: true, toi: 900, goals: i % 2, assists: 1, points: 1 + (i % 2), sog: 2, hs: 3, vs: 2, rn: i + 1 }
    : { d, opp: 'MIA', dom: 'BOS', ext: 'MIA', home: true, minutes: 30, pts: 15 + i, reb: 5, ast: 5, tpm: 2, stl: 1, blk: 1, fgm: 7, fga: 15, ttfl: 30, hs: 110, vs: 100, rn: i + 1 }));
  return [];
}
const vrai = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!String(url).endsWith('/sql')) throw new Error('aucun réseau pendant les tests');
  const b = JSON.parse(o.body);
  return new Response(JSON.stringify(b.queries ? { results: b.queries.map((q) => ({ rows: lignes(q.query) })) } : { rows: lignes(b.query) }));
};
const dossier = mkdtempSync(join(tmpdir(), 'pds-')), fichier = join(dossier, 'site.mjs');
after(() => { globalThis.fetch = vrai; rmSync(dossier, { recursive: true, force: true }); });
execFileSync(process.execPath, [join(import.meta.dirname, '../build.mjs'), `--sortie=${fichier}`]);
const site = (await import(pathToFileURL(fichier))).default;
const lire = (adresse) => site.fetch(new Request('https://www.pickdusoir.fr' + adresse, { headers: { 'x-admin-key': 'cle-de-test' } }));
const liens = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
const officielle = (html) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1].replace('https://www.pickdusoir.fr', '');

test('aucune page ne propose de lien avec « ? », sauf les classements choisis', async () => {
  for (const p of ['/', '/nhl', '/joueur/test-joueur', '/nhl/joueur/test-patineur', '/joueurs', '/joueurs?stat=reb', '/nhl/joueurs', '/nhl/joueurs?stat=g', '/classement', '/nhl/classement', '/equipe/celtics', '/nhl/equipe/kraken']) {
    const r = await lire(p), html = await r.text();
    assert.equal(r.status, 200, p);
    assert.deepEqual(liens(html).filter((h) => h.includes('?') && !CLASSEMENTS.test(h) && !CLASSEMENTS_NHL.test(h)), [], p);
    assert.equal(officielle(html), p, `adresse officielle de ${p}`);
  }
});

test('fiche joueur : les statistiques sont des boutons, et ?stat= garde la même adresse officielle', async () => {
  for (const [p, stat] of [['/joueur/test-joueur', 'reb'], ['/nhl/joueur/test-patineur', 'g']]) {
    const html = await (await lire(`${p}?stat=${stat}`)).text();
    assert.match(html, new RegExp(`<button type="button" role="tab" id="t-${stat}"`));
    assert.equal(officielle(html), p);
  }
});

test('plan du site : aucun « ? » en dehors des classements NBA', async () => {
  const xml = await (await lire('/sitemap.xml')).text(), urls = [...xml.matchAll(/<loc>https:\/\/www\.pickdusoir\.fr([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(urls.length > 60);
  assert.deepEqual(urls.filter((u) => u.includes('?') && !CLASSEMENTS.test(u)), []);
  assert.equal(new Set(urls).size, urls.length);
  for (const u of ['/nhl/joueurs', '/nhl/classement']) assert.ok(urls.includes(u), u);
  assert.match(xml, /<loc>https:\/\/www\.pickdusoir\.fr\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('les anciennes adresses NHL mènent directement aux nouvelles', async () => {
  for (const [de, vers] of [['/joueurs?sport=nhl', '/nhl/joueurs'], ['/joueurs?sport=nhl&stat=g', '/nhl/joueurs?stat=g'], ['/joueurs?sport=nhl&stat=p', '/nhl/joueurs'], ['/joueurs?sport=nba', '/joueurs'], ['/classement?l=nhl', '/nhl/classement'], ['/classement?l=nba', '/classement']]) {
    const r = await lire(de);
    assert.deepEqual([r.status, r.headers.get('location')], [301, vers], de);
  }
});
