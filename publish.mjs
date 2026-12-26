// Met le site en ligne : dist/index.mjs (construit par build.mjs) est copié dans la table code_bundle, que functions/loader.js relit toutes les 20 secondes.
//   node publish.mjs <fichier contenant l'adresse de la base>   essaie les pages, garde la version en ligne sous « prev », puis publie
//   node publish.mjs <fichier> --essai                          essaie les pages, ne publie rien
//   node publish.mjs <fichier> --retour                         remet en ligne la version « prev »
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createSql } from './lib/db.js';

const [fichier, option] = process.argv.slice(2), base = fs.readFileSync(fichier, 'utf8').trim(), sql = createSql(base), racine = import.meta.dirname;
const version = new Date().toISOString();

if (option === '--retour') {
  const [r] = await sql.query(`UPDATE code_bundle m SET version = $1, code = p.code, updated_at = now() FROM code_bundle p WHERE m.id = 'main' AND p.id = 'prev' RETURNING p.version`, [`${version}-retour`]);
  if (!r) throw new Error('aucune version précédente');
  console.log('version précédente remise en ligne :', r.version);
  process.exit(0);
}

// ---------- essai : les pages principales doivent s'afficher avec les vraies données ----------
const PAGES = { '/': 'Pick du Soir', '/algo': 'plus ou moins', '/fiabilite': 'réussies', '/matchs-nba-ce-soir': 'Matchs NBA', '/francais-nba': 'Français', '/blesses-nba-ce-soir': 'Blessés', '/ttfl-ce-soir': 'TTFL', '/nba-paris-manchester': 'Manchester', '/joueurs': 'Joueurs', '/classement': 'Classement', '/nhl': 'NHL', '/nhl/joueurs': 'Stats des joueurs NHL', '/nhl/classement': 'Classement NHL', '/a-propos': 'À propos', '/sitemap.xml': '<urlset' };
Object.assign(process.env, { DATABASE_URL: base, CRON_SECRET: randomUUID() }); // clé jetable : elle évite seulement la page d'attente
const site = (await import(new URL('./dist/index.mjs', import.meta.url))).default, rates = [];
for (const [page, texte] of Object.entries(PAGES)) {
  const r = await site.fetch(new Request('https://www.pickdusoir.fr' + page, { headers: { 'x-admin-key': process.env.CRON_SECRET, 'user-agent': 'Mozilla/5.0 (essai avant publication)', 'accept-language': 'fr' } })), corps = await r.text();
  if (r.status !== 200 || !corps.toLowerCase().includes(texte.toLowerCase())) rates.push(`${page} (${r.status}, ${corps.length} caractères)`);
}
if (rates.length) { console.error('Pages en erreur, rien n\'est publié :', rates.join(', ')); process.exit(1); }
console.log(`${Object.keys(PAGES).length} pages essayées, toutes correctes`);
if (option === '--essai') process.exit(0);

// ---------- publication ----------
const code = fs.readFileSync(new URL('./dist/index.mjs', import.meta.url), 'utf8');
await sql.query(`CREATE TABLE IF NOT EXISTS code_bundle (id text PRIMARY KEY, version text NOT NULL, code text NOT NULL, updated_at timestamptz DEFAULT now())`);
await sql.transaction([
  sql.q(`INSERT INTO code_bundle (id, version, code) SELECT 'prev', version, code FROM code_bundle WHERE id = 'main' ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, code = EXCLUDED.code, updated_at = now()`),
  sql.q(`INSERT INTO code_bundle (id, version, code) VALUES ('main', $1, $2) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, code = EXCLUDED.code, updated_at = now()`, [version, code]),
]);
console.log('publié', version, code.length, 'octets');

// Copie des sources dans Neon (tar.gz en base64), à chaque publication
await sql.query(`CREATE TABLE IF NOT EXISTS code_src (id text PRIMARY KEY, version text NOT NULL, data text NOT NULL, updated_at timestamptz DEFAULT now())`);
const tgz = execFileSync('tar', ['czf', '-', '--exclude=etude/data', 'lib', 'functions', 'assets', 'etude', 'migrations', '.github', 'package.json', 'package-lock.json', 'build.mjs', 'publish.mjs', 'README.md', 'vercel.json'], { cwd: racine, maxBuffer: 1 << 28 }).toString('base64');
await sql.query(`INSERT INTO code_src (id, version, data) VALUES ('main', $1, $2) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()`, [version, tgz]);
console.log('sources sauvegardées', tgz.length, 'octets');
process.exit(0);
