// Chargeur, seul code déployé dans la fonction Neon : le site est stocké en base (table code_bundle) et rechargé dès qu'une version est publiée.
// Version illisible : la précédente (« prev », gardée par publish.mjs) prend le relais. Base injoignable : le code déjà en mémoire continue de servir.
import { createSql } from '../lib/db.js';

const sql = createSql(process.env.DATABASE_URL);
let mod = null, ver = null, checked = 0;

async function charger(id) {
  const [r] = await sql.query(`SELECT code FROM code_bundle WHERE id = $1`, [id]);
  const m = (await import('data:text/javascript;base64,' + Buffer.from(r.code).toString('base64'))).default;
  if (typeof m?.fetch !== 'function') throw new Error(`version ${id} incomplète`);
  return m;
}

async function app() {
  if (mod && Date.now() - checked < 20000) return mod;
  checked = Date.now();
  let v;
  try { [{ version: v }] = await sql.query(`SELECT version FROM code_bundle WHERE id = 'main'`); } catch (e) { if (mod) return mod; throw e; }
  if (mod && v === ver) return mod;
  try { mod = await charger('main'); } catch (e) {
    console.error('version illisible', v, e);
    mod ||= await charger('prev');
  }
  ver = v; // une version illisible n'est pas réessayée : il faut en publier une autre
  return mod;
}

export default {
  async fetch(request) {
    try { return await (await app()).fetch(request); } catch (e) {
      console.error('chargement', e);
      return new Response('Le site est momentanément indisponible. Rechargez la page dans quelques minutes.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' } });
    }
  },
};
