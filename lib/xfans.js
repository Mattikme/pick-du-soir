// Tweets pour les fans NBA (déc. 2026), sans ligne ni pari : « Les Français de la nuit » le matin, « Top TTFL » avant les matchs.
// Ici : les données (feuilles de match en base), les textes et les images. La publication est dans functions/index.js.
import { C, mix } from './xpost.js';
import { helpers, cadre, toPng, photo, prenomNom, xLen, isFrench, FR_PLAYERS, de } from './xcards.js';
export { ttflTop } from './ttfl-top.js';

const s = (n) => (n >= 2 ? 's' : ''); // en français, le pluriel commence à 2
const plain = (n) => String(n).trim();
// « les Bucks », « le Heat » : l'article change avec le surnom de l'équipe
export const club = (name) => (/^(Heat|Magic|Jazz|Thunder)$/.test(name) ? 'le ' : 'les ') + name;
const hour = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(/^0/, '').replace(':', 'h'); // 1h00, comme sur le site
// Raconté le lendemain matin : un match commencé avant 22 h à Paris (Noël, matinées US), c'était « hier soir », les autres « cette nuit »
export const nightOf = (iso) => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso))); return h >= 12 && h < 22 ? 'hier soir' : 'cette nuit'; };
const cap = (t) => t[0].toUpperCase() + t.slice(1);

// ---------- Les Français de la nuit ----------
// Les Français qui ont joué ce jour (date US), chacun avec ses matchs précédents de la saison (prev, du plus récent au plus ancien)
export async function frenchNight(sql, day) {
  const rows = await sql.query(
    `SELECT p.id AS pid, p.name, g.game_date::text AS day, g.start_utc, t.tricode AS team, o.name AS opp,
            CASE WHEN g.home_team_id = pg.team_id THEN g.home_score ELSE g.away_score END AS own, CASE WHEN g.home_team_id = pg.team_id THEN g.away_score ELSE g.home_score END AS other,
            pg.pts, pg.reb, pg.ast, pg.stl, pg.blk
     FROM player_games pg JOIN players p ON p.id = pg.player_id JOIN games g ON g.id = pg.game_id JOIN teams t ON t.id = pg.team_id JOIN teams o ON o.id = pg.opp_team_id
     WHERE p.slug = ANY($1) AND pg.minutes > 0 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre' AND g.game_date <= $2
       AND g.season = (SELECT season FROM games WHERE game_date = $2 AND game_type IS DISTINCT FROM 'pre' LIMIT 1)
     ORDER BY g.game_date DESC, g.id DESC`, [[...FR_PLAYERS].map((n) => n.replace(/\s+/g, '-')), day]);
  const by = new Map();
  for (const r of rows) { if (!by.has(r.pid)) by.set(r.pid, []); by.get(r.pid).push(r); }
  return [...by.values()].filter((g) => g[0].day === day).map(([r, ...prev]) => ({ ...r, win: r.own > r.other, when: nightOf(r.start_utc), prev }));
}

const impact = (r) => r.pts + r.reb + r.ast + r.stl + r.blk;
const run = (games, ok) => { const i = games.findIndex((g) => !ok(g)); return i < 0 ? games.length : i; }; // matchs de suite, du plus récent au plus ancien
// Les chiffres qui comptent, en toutes lettres : les points toujours, le reste seulement s'il est notable
const WORDS = { pts: 'point', reb: 'rebond', ast: 'passe', blk: 'contre', stl: 'interception' };
const NOTABLE = { reb: 5, ast: 5, blk: 3, stl: 3 };
const say = (r, k) => `${r[k]} ${WORDS[k]}${s(r[k])}`;
const statsOf = (r, max = 3) => ['pts', ...Object.keys(NOTABLE).filter((k) => r[k] >= NOTABLE[k])].slice(0, max).map((k) => say(r, k));
const join = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}` : a[0]);

// L'histoire de la nuit pour un joueur : { score, text }. La plus forte ouvre le tweet, pour ne pas répéter la même phrase chaque matin.
function story(r) {
  const n = r.name, w = r.when, all = join(statsOf(r)), out = [{ score: Math.min(70, impact(r)), text: `${all} pour ${n} ${w}.` }];
  const doubles = ['pts', 'reb', 'ast', 'blk', 'stl'].filter((k) => r[k] >= 10);
  if (doubles.length >= 3) out.push({ score: 98, text: `${doubles.length > 3 ? 'Quadruple' : 'Triple'}-double ${de(n)} ${w} : ${join(doubles.map((k) => say(r, k)))}.` });
  if (r.pts >= 40) out.push({ score: 100, text: `${r.pts} points pour ${n} ${w}.` });
  for (const t of [25, 20]) {
    const before = run(r.prev, (g) => g.pts >= t), now = before + 1;
    if (r.pts < t && before >= 8) { out.push({ score: 95, text: `${n} n'avait plus fini sous les ${t} points depuis ${before} matchs. ${cap(w)} : ${r.pts}.` }); break; }
    if (r.pts >= t && now >= 10 && now % 5 === 0) { out.push({ score: 85, text: `${now} matchs de suite à ${t} points ou plus pour ${n}. ${cap(w)} : ${all}.` }); break; }
  }
  if (r.prev.length >= 10 && r.pts >= 15 && r.pts > Math.max(...r.prev.map((g) => g.pts))) out.push({ score: 90, text: `${all} pour ${n} ${w}. Son record de points de la saison.` });
  if (r.blk >= 6) out.push({ score: 88, text: `${say(r, 'blk')} pour ${n} ${w}, avec ${say(r, 'pts')} et ${say(r, 'reb')}.` });
  return out.sort((a, b) => b.score - a.score)[0];
}
// Assez pour un tweet : au moins un Français à 15 (points + rebonds + passes + interceptions + contres). Vrai 58 nuits sur 60 à la mi-saison.
export const frWorth = (rows) => rows.some((r) => impact(r) >= 15);
// Le joueur mis en avant, puis les autres par points
export function frOrder(rows) {
  const best = [...rows].sort((a, b) => story(b).score - story(a).score || impact(b) - impact(a))[0];
  return [best, ...rows.filter((r) => r !== best).sort((a, b) => b.pts - a.pts || impact(b) - impact(a))];
}
export function frTweet(rows, { ask = false } = {}) {
  const [hero, ...rest] = frOrder(rows), others = rest.filter((r) => impact(r) >= 5);
  const head = `${story(hero).text} 🇫🇷`, result = `${hero.win ? 'Victoire' : 'Défaite'} contre ${club(hero.opp)}, ${hero.own}-${hero.other}.`;
  const end = ask && rest.length >= 2 ? '\n\nTon Français de la nuit ?' : '';
  for (let n = Math.min(5, others.length); n >= 0; n--) {
    const list = others.slice(0, n).map((r) => `${r.name} : ${statsOf(r).join(', ')}`).join('\n');
    for (const res of [`\n${result}`, '']) {
      const t = `${head}${res}${list ? `\n\n${n > 1 ? 'Les autres Français' : 'Aussi sur le parquet'} :\n${list}` : ''}${end}`;
      if (xLen(t) <= 280) return t;
    }
  }
  return head;
}

// ---------- Top TTFL du soir (classement : lib/ttfl-top.js) ----------
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
// tag : avec #TTFL ou non (un jour sur deux, pour mesurer son effet). ask : question, sinon le joueur le plus en forme.
export function ttflTweet(top, { tag = false, ask = true } = {}) {
  const heat = top.filter((r) => !r.doubt).map((r) => ({ r, last3: mean(r.vals.slice(-3)) })).sort((a, b) => (b.last3 - b.r.avg) - (a.last3 - a.r.avg))[0];
  const hot = heat && heat.last3 - heat.r.avg >= 4 ? `En forme : ${heat.r.name}, ${Math.round(heat.last3)} de moyenne sur ses 3 derniers matchs.` : '';
  for (const end of [ask ? '' : hot, 'Il te reste qui ?'].filter(Boolean)) for (const n of [5, 4, 3]) {
    const list = top.slice(0, n).map((r, i) => `${i + 1}. ${plain(r.name)}${isFrench(r.name) ? ' 🇫🇷' : ''} : ${Math.round(r.avg)} (${r.doubt ? 'incertain' : `pire : ${r.worst}`})`).join('\n');
    const t = `Top TTFL du soir, moyenne sur 10 matchs et pire score :\n\n${list}\n\n${end}${tag ? ' #TTFL' : ''}`;
    if (xLen(t) <= 280) return t;
  }
  return `Le top TTFL du soir est sur l'image.${tag ? ' #TTFL' : ''}`;
}

// ---------- images (1080 x 1350 ; cadre et charte communs dans lib/xcards.js) ----------
const W = 1080, P = 46, pw = W - 2 * P;
const drapeau = (x, y, h) => ['#3F6FE8', C.encre, '#E5404F'].map((c, i) => `<rect x="${x + i * h * 0.5}" y="${y}" width="${h * 0.5}" height="${h}" fill="${c}"/>`).join('');
const rangee = (y, h, equipe, premier) => `<rect x="${P}" y="${y}" width="${pw}" height="${h}" rx="14" fill="${C.carte}"${premier ? ` stroke="${C.marque}" stroke-width="3"` : ''}/><rect x="${P + 14}" y="${y + 14}" width="8" height="${h - 28}" rx="4" fill="${equipe}"/>`;

// rows : frOrder(frenchNight()) ; fond(tricode) -> couleur de l'équipe ; portrait : photo du joueur mis en avant (facultative)
export function buildFrSvg(rows, dateTxt, fond, M, portrait) {
  const h = helpers(M), { T, width, fit } = h, [hero, ...rest] = rows, others = rest.slice(0, 14);
  const o = cadre(h, { date: dateTxt, sur: `NBA · ${rows.length} joueur${s(rows.length)}`, titre: 'Les Français de la nuit', note: 'Stats : NBA.com' });
  o.push(drapeau(W - P - 66, 158, 44));
  // le joueur mis en avant
  const y = 240, ph = 410, [prenom, nom] = prenomNom(hero.name), col = fond(hero.team), ombre = mix(col, C.nuit, 0.5);
  o.push(`<defs><clipPath id="hc"><rect x="${P}" y="${y}" width="${pw}" height="${ph}" rx="24"/></clipPath>
<linearGradient id="hf" x1="0" y1="0" x2="1" y2="0"><stop offset=".46" stop-color="${ombre}"/><stop offset=".74" stop-color="${ombre}" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#hc)"><rect x="${P}" y="${y}" width="${pw}" height="${ph}" fill="${col}"/>${T(hero.team, W - P - 10, y + 10, 380, 'bsd', 900, 370, C.encre, { anchor: 'end', op: 0.12 })}`);
  if (portrait) o.push(`<image x="${W - P - 505}" y="${y + ph - 404}" width="553" height="404" preserveAspectRatio="xMidYMax meet" href="${portrait}"/>`);
  o.push(`<rect x="${P}" y="${y}" width="${pw}" height="${ph}" fill="url(#hf)"/></g>`);
  o.push(T(prenom, P + 32, y + 22, 40, 'bri', 600, 32, C.encre), T(nom, P + 30, y + 56, 104, 'bsd', 900, fit(nom, 600, 104, 50), C.encre));
  const mot = hero.win ? 'Victoire' : 'Défaite', mw = width(mot, 'bsd', 800, 27) + 30;
  o.push(`<rect x="${P + 32}" y="${y + 172}" width="${mw}" height="42" rx="21" ${hero.win ? `fill="${C.encre}"` : `fill="none" stroke="${C.encre}" stroke-width="2.5"`}/>`, T(mot, P + 47, y + 172, 41, 'bsd', 800, 27, hero.win ? C.nuit : C.encre),
    T(`contre ${club(hero.opp)}, ${hero.own}-${hero.other}`, P + 32 + mw + 14, y + 172, 42, 'bri', 600, 27, C.encre));
  let x = P + 32;
  for (const [k, w] of [['pts', 'point'], ['reb', 'rebond'], ['ast', 'passe'], ['blk', 'contre'], ['stl', 'interception']].filter(([k], i) => i < 2 || hero[k] >= (k === 'ast' ? 1 : 2))) {
    const v = String(hero[k]), lab = w + s(hero[k]), large = Math.max(width(v, 'bsd', 900, 132), width(lab, 'bri', 600, 26));
    if (x + large > 640) break; // au-delà, le texte passerait sur la photo
    o.push(T(v, x - 2, y + 230, 124, 'bsd', 900, 132, C.encre), T(lab, x, y + 352, 34, 'bri', 600, 26, C.encre));
    x += large + 38;
  }
  // les autres, par points
  const top = y + ph + 16, cols = [['pts', 716, 'pts'], ['reb', 812, 'reb'], ['pas', 904, 'ast'], ['ctr', 992, 'blk']];
  let end = top;
  if (others.length) {
    const rh = Math.min(82, Math.floor((1268 - top - 34) / others.length)), two = rh >= 66;
    cols.forEach(([lab, cx]) => o.push(T(lab, cx, top, 30, 'bri', 600, 22, C.gris, { anchor: 'middle' })));
    others.forEach((r, k) => {
      const ry = top + 34 + k * rh, haut = rh - (rh > 50 ? 8 : 4);
      o.push(rh > 50 ? rangee(ry, haut, fond(r.team)) : `<rect x="${P}" y="${ry}" width="${pw}" height="${haut}" rx="10" fill="${C.carte}"/><rect x="${P + 14}" y="${ry + 9}" width="8" height="${haut - 18}" rx="4" fill="${fond(r.team)}"/>`);
      o.push(T(r.name, P + 40, ry + (two ? 5 : 0), two ? 38 : haut, 'bsd', 900, fit(r.name, 560, two ? 35 : Math.min(36, haut * 0.68), 20), C.encre));
      if (two) o.push(T(`${r.win ? 'Victoire' : 'Défaite'} contre ${club(r.opp)}, ${r.own}-${r.other}`, P + 40, ry + 42, 26, 'bri', 600, 20, C.gris));
      cols.forEach(([, cx, key], i) => o.push(T(String(r[key]), cx, ry, haut, 'bsd', i ? 800 : 900, Math.min(i ? 38 : 48, haut * 0.68), i ? C.gris : C.encre, { anchor: 'middle' })));
    });
    end = top + 34 + others.length * rh;
  }
  // peu de Français cette nuit : la place sert à montrer la forme du joueur mis en avant
  const hist = [hero, ...hero.prev].slice(0, 10).reverse();
  if (1262 - end >= 300 && hist.length >= 5) {
    const cy = end + 22, base = 1218, th = cy + 60, max = Math.max(...hist.map((g) => g.pts), 10), gap = 14, bw = (pw - gap * (hist.length - 1)) / hist.length;
    o.push(T(`${nom} : ses ${hist.length} derniers matchs, en points`, P, cy, 36, 'bsd', 900, 34, C.encre));
    hist.forEach((g, k) => {
      const now = k === hist.length - 1, bh = Math.max(6, (g.pts / max) * (base - th - 46)), bx = P + k * (bw + gap);
      o.push(`<rect x="${bx.toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="${now ? C.marque : C.trait}"/>`, T(String(g.pts), bx + bw / 2, base - bh - 46, 44, 'bsd', 900, 40, now ? C.encre : C.gris, { anchor: 'middle' }));
      if (now || !k) o.push(T(now ? hero.when : `${+g.day.slice(8)}/${g.day.slice(5, 7)}`, now ? W - P : bx + bw / 2, base + 8, 30, 'bri', 600, 21, C.gris, { anchor: now ? 'end' : 'middle' }));
    });
  }
  return o.join('\n') + '</svg>';
}

// top : ttflTop()
export function buildTtflSvg(top, dateTxt, fond, M) {
  const h = helpers(M), { T, width, fit } = h, list = top.slice(0, 10), y0 = 270, rh = Math.min(100, Math.floor((1272 - y0) / list.length)), haut = rh - 8;
  const o = cadre(h, { date: dateTxt, sur: 'NBA · ce soir', titre: 'Top TTFL du soir', note: 'Stats : NBA.com. Non officiel, sans lien avec TrashTalk.' });
  const max = Math.max(...list.flatMap((r) => r.vals), 60), bx = 614, bw = 18, gap = 6, cx = W - P - 74;
  o.push(T('Absents annoncés retirés', P, 234, 30, 'bri', 600, 20, C.gris), T('10 derniers scores, le pire en blanc', bx + 10 * (bw + gap) - gap, 234, 30, 'bri', 600, 20, C.gris, { anchor: 'end' }), T('moyenne', cx, 234, 30, 'bri', 600, 20, C.gris, { anchor: 'middle' }));
  list.forEach((r, k) => {
    const y = y0 + k * rh, first = k === 0, fr = isFrench(r.name), ns = fit(r.name, fr ? 420 : 462, 42, 24);
    o.push(rangee(y, haut, fond(r.team), first), T(String(k + 1), P + 54, y, haut, 'bsd', 900, 44, first ? C.marque : C.gris, { anchor: 'middle' }));
    o.push(T(r.name, P + 88, y + 10, 46, 'bsd', 900, ns, C.encre));
    if (fr) o.push(drapeau(P + 88 + width(r.name, 'bsd', 900, ns) + 14, y + 23, 22));
    o.push(T(`${r.team} ${r.home ? 'contre' : 'chez'} ${club(r.opp)} · ${hour(r.start_utc)}`, P + 88, y + 54, 28, 'bri', 600, 21, C.gris));
    const pire = r.vals.indexOf(r.worst);
    r.vals.forEach((v, i) => { const bh = Math.max(3, (Math.max(v, 0) / max) * (haut - 26)); o.push(`<rect x="${bx + i * (bw + gap)}" y="${(y + haut - 13 - bh).toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="3" fill="${i === pire ? C.encre : C.trait}"/>`); });
    o.push(T(String(Math.round(r.avg)), cx, y + 3, 54, 'bsd', 900, 54, first ? C.marque : C.encre, { anchor: 'middle' }));
    o.push(r.doubt ? `<rect x="${cx - 52}" y="${y + haut - 34}" width="104" height="26" rx="6" fill="${C.encre}"/>${T('incertain', cx, y + haut - 34, 25, 'bri', 600, 19, C.nuit, { anchor: 'middle' })}` : T(`pire : ${r.worst}`, cx, y + haut - 34, 26, 'bri', 600, 20, C.gris, { anchor: 'middle' }));
  });
  return o.join('\n') + '</svg>';
}

export async function renderFr(rows, dateTxt, fond, fetchBytes, wasmBytes) {
  const portrait = await photo([`https://cdn.nba.com/headshots/nba/latest/1040x760/${rows[0].pid}.png`], fetchBytes);
  return toPng((M) => buildFrSvg(rows, dateTxt, fond, M, portrait), fetchBytes, wasmBytes);
}
export const renderTtfl = (top, dateTxt, fond, fetchBytes, wasmBytes) => toPng((M) => buildTtflSvg(top, dateTxt, fond, M), fetchBytes, wasmBytes);
