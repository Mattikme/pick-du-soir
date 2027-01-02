// Retrouve après coup la cote des lignes publiées, dans l'historique d'OddsPapi, et écrit lib/cotes-historique.js : la cote exacte des soirs d'avant le relevé de Paris Hub,
// la cote estimée de toutes les lignes que personne ne proposait à l'identique, et l'erreur de cette estimation. Méthode : lib/cotes-marche.js.
// Les soirs suivants, lib/cotes-lendemain.js fait le même travail chaque matin : ce script ne sert que pour reprendre le passé.
// DATABASE_URL=... ODDSPAPI_KEY=... node etude/cotes.mjs 2026-11-14 2027-01-01
// Compte gratuit : 4 requêtes sur les 250 du mois (l'historique ne compte pas), un appel toutes les 3 s, environ 20 min pour 180 lignes. Reprise possible : réponses gardées dans etude/data/cotes/.
import fs from 'fs';
import crypto from 'crypto';
import { createSql } from '../lib/db.js';
import { chercherCote, clientOddsPapi, estimer, mots, offresA, reference } from '../lib/cotes-marche.js';

const DEPUIS = '2026-12-25'; // premier soir relevé par Paris Hub (lib/cotes.js)
const DOSSIER = new URL('./data/cotes/', import.meta.url), fichier = (nom) => new URL(crypto.createHash('sha1').update(nom).digest('hex') + '.json', DOSSIER);
fs.mkdirSync(DOSSIER, { recursive: true });
const lire = clientOddsPapi(process.env.ODDSPAPI_KEY, { garde: { lire: (nom) => (fs.existsSync(fichier(nom)) ? fs.readFileSync(fichier(nom), 'utf8') : null), ecrire: (nom, t) => fs.writeFileSync(fichier(nom), t) } });

const [du, au] = process.argv.slice(2), sql = createSql(process.env.DATABASE_URL);
const lignes = await sql.query(`SELECT a.day::text AS day, a.pid, a.name, a.stat, a.thr, a.side, a.odds_src = 'direct' AS relevee, c.posted_at AS publiee, g.start_utc AS debut, h.name AS dom, v.name AS ext
  FROM algo_picks a JOIN games g ON g.id = a.gid JOIN teams h ON h.id = g.home_team_id JOIN teams v ON v.id = g.away_team_id JOIN x_cards c ON c.league = a.league AND c.day = a.day AND c.key = 'algo'
  WHERE a.league = 'nba' AND a.side IS NOT NULL AND a.day BETWEEN $1 AND $2 ORDER BY a.day, a.rank`, [du, au]);
const ref = await reference(lire, du, au), exactes = {}, estimees = {}, controle = [], manque = [], approches = new Set(), heure = (t) => t.slice(0, 16) + 'Z';
for (const l of lignes) {
  const r = await chercherCote(lire, ref, l), k = `${l.day}-${l.pid}`;
  if (r.joueur && mots(r.joueur).sort().join() !== mots(l.name).sort().join()) approches.add(`${l.name} = ${r.joueur}`);
  if (r.exacte) {
    // Erreur de l'estimation : on cache ce seuil chez les opérateurs qui le proposaient, et on l'estime avec le reste
    const offres = offresA(r.cotes, Date.parse(r.exacte.le)), qui = new Set(offres.filter((o) => o.side === l.side && o.thr === Number(l.thr)).map((o) => o.book)), e = estimer(offres.filter((o) => !(o.thr === Number(l.thr) && qui.has(o.book))), l);
    if (e) controle.push(e / r.exacte.cote - 1);
  }
  if (l.relevee) continue;
  if (r.exacte && l.day < DEPUIS) exactes[k] = [r.exacte.cote, r.exacte.book, heure(r.exacte.le)];
  else if (r.exacte) manque.push(`${l.day} ${l.name} : cote exacte ${r.exacte.cote} (${r.exacte.book}) absente du relevé de Paris Hub`);
  else if (r.estimee) estimees[k] = [r.estimee.cote, heure(r.estimee.le)];
  else manque.push(`${l.day} ${l.name} : ${r.manque}`);
}
const moyenne = (a) => a.reduce((x, y) => x + y, 0) / a.length, pour100 = (x) => Math.round(x * 1000) / 10, ecart = pour100(moyenne(controle.map(Math.abs)));
const objet = (o) => `{\n${Object.entries(o).map(([k, v]) => `  '${k}': ${JSON.stringify(v).replace(/"/g, "'")},`).join('\n')}\n}`;
fs.writeFileSync(new URL('../lib/cotes-historique.js', import.meta.url), `// Généré par etude/cotes.mjs : ne pas modifier à la main.
// Ligne proposée à l'identique : jour-joueur → [meilleure cote, opérateur, heure du relevé]
export default ${objet(exactes)};
// Ligne que personne ne proposait à l'identique : jour-joueur → [cote estimée, heure des cotes qui ont servi]
export const ESTIMEES = ${objet(estimees)};
// Erreur de l'estimation, mesurée sur les lignes qui ont une vraie cote, cachée exprès : nombre de lignes, écart moyen en pour cent
export const CONTROLE = { lignes: ${controle.length}, ecart: ${ecart} };
`);
console.log(`${lignes.length} lignes : ${lignes.filter((l) => l.relevee).length} relevées en direct, ${Object.keys(exactes).length} cotes exactes, ${Object.keys(estimees).length} estimées.
Contrôle de l'estimation sur ${controle.length} vraies cotes : écart moyen ${ecart} %, sens moyen ${pour100(moyenne(controle))} %.
Rien pour : ${manque.join(' ; ') || 'aucune'}.\nJoueurs reconnus par un prénom abrégé, à vérifier : ${[...approches].join(', ') || 'aucun'}`);
