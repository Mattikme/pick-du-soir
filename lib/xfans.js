// Tweets pour les fans NBA (déc. 2026), sans ligne ni pari : « Les Français de la nuit » le matin, « Top TTFL » avant les matchs.
// Ici : les données (feuilles de match en base), les textes et les images. La publication est dans functions/index.js.
import { Resvg } from '@resvg/resvg-wasm';
import { loadRenderer, mix } from './xpost.js';
import { helpers, xLen, isFrench, FR_PLAYERS } from './xcards.js';
export { ttflTop } from './ttfl-top.js';

const s = (n) => (n >= 2 ? 's' : ''); // en français, le pluriel commence à 2
const plain = (n) => String(n).trim();
const de = (n) => (/^[AEIOUÉ]/i.test(n) ? `d'${n}` : `de ${n}`); // « triple-double d'Alex Sarr »
// « les Bucks », « le Heat » : l'article change avec le surnom de l'équipe
export const club = (name) => (/^(Heat|Magic|Jazz|Thunder)$/.test(name) ? 'le ' : 'les ') + name;
const hour = (iso) => { const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return p.minute === '00' ? (Number(p.hour) ? `${Number(p.hour)} h` : 'minuit') : `${Number(p.hour)} h ${p.minute}`; };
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

// ---------- images (1080 x 1350) ----------
const W = 1080, H = 1350, P = 46, ACC = '#FF8A57', BG = '#0B0D1A', SOFT = '#AAB0CC', GREEN = '#4ADE80';
const flag = (x, y, h) => ['#2F5BE0', '#FFFFFF', '#E5484D'].map((c, i) => `<rect x="${x + i * h * 0.5}" y="${y}" width="${h * 0.5}" height="${h}" fill="${c}"/>`).join('');
function frame({ T, width }, dateTxt, kicker, title, tag, foot) {
  const tw = width(title, 'bsd', 900, 84), pill = width(tag, 'bsd', 800, 22, 1.5) + 28;
  return [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="g1" cx=".9" cy="0" r=".95"><stop offset="0" stop-color="#FF6B2C" stop-opacity=".30"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="1" r=".85"><stop offset="0" stop-color="#7C3AED" stop-opacity=".20"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${BG}"/><rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>
<circle cx="62" cy="54" r="15" fill="${ACC}"/>`,
    T('PICK DU SOIR', 88, 34, 40, 'bsd', 800, 30, '#FFFFFF', { ls: 2 }), T(String(dateTxt || '').toUpperCase(), W - P, 34, 40, 'bsd', 800, 24, SOFT, { ls: 1.6, anchor: 'end' }),
    T(kicker, P, 82, 30, 'bsd', 800, 24, ACC, { ls: 4 }), T(title, P, 114, 86, 'bsd', 900, 84, '#FFFFFF'),
    tag && P + tw + 22 + pill <= W - P ? `<rect x="${P + tw + 22}" y="138" width="${pill}" height="38" rx="19" fill="${ACC}" fill-opacity=".16" stroke="${ACC}" stroke-opacity=".6"/>${T(tag, P + tw + 22 + pill / 2, 138, 38, 'bsd', 800, 22, ACC, { ls: 1.5, anchor: 'middle' })}` : '',
    T(foot, P, 1290, 40, 'bri', 600, 21, SOFT, { op: 0.9 }), T('PICKDUSOIR.FR', W - P, 1290, 40, 'bsd', 800, 24, ACC, { anchor: 'end', ls: 1.2 })];
}
const fit = (width, txt, max, size, min) => { while (width(txt, 'bsd', 900, size) > max && size > min) size -= 2; return size; };

// rows : frOrder(frenchNight()) ; colors(tricode) -> [couleur 1, couleur 2] ; photo : data URI du joueur mis en avant (facultatif)
export function buildFrSvg(rows, dateTxt, colors, M, photo) {
  const h = helpers(M), { T, width } = h, [hero, ...rest] = rows, others = rest.slice(0, 14), [c1, c2] = colors(hero.team);
  const o = frame(h, dateTxt, 'NBA · CETTE NUIT', 'LES FRANÇAIS DE LA NUIT', '', 'Source : feuilles de match NBA.');
  o.push(flag(W - P - 60, 136, 40));
  // le joueur mis en avant
  const y = 220, ph = 416, pw = W - 2 * P, dark = mix(c1, BG, 0.42);
  o.push(`<defs><clipPath id="hc"><rect x="${P}" y="${y}" width="${pw}" height="${ph}" rx="28"/></clipPath>
<linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(c1, BG, 0.62)}"/><stop offset="1" stop-color="${mix(c1, BG, 0.95)}"/></linearGradient>
<linearGradient id="hf" x1="0" y1="0" x2="1" y2="0"><stop offset=".40" stop-color="${dark}"/><stop offset=".72" stop-color="${dark}" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#hc)"><rect x="${P}" y="${y}" width="${pw}" height="${ph}" fill="url(#hg)"/>`);
  for (let k = 0; k < 6; k++) o.push(`<polygon points="${520 + k * 100},${y + ph} ${560 + k * 100},${y + ph} ${760 + k * 100},${y} ${720 + k * 100},${y}" fill="${k % 2 ? c2 : '#FFFFFF'}" opacity="${k % 2 ? 0.14 : 0.05}"/>`);
  o.push(T(hero.team, W - P - 14, y + 20, 380, 'bsd', 900, photo ? 330 : 380, '#FFFFFF', { anchor: 'end', op: photo ? 0.1 : 0.16 }));
  if (photo) o.push(`<image x="${W - P - 540}" y="${y + ph - 404}" width="553" height="404" preserveAspectRatio="xMidYMax meet" href="${photo}"/>`);
  o.push(`<rect x="${P}" y="${y}" width="${pw}" height="${ph}" fill="url(#hf)"/></g>`);
  const parts = plain(hero.name).split(/\s+/), last = parts.slice(1).join(' ').toUpperCase() || plain(hero.name).toUpperCase();
  o.push(T(parts.length > 1 ? parts[0] : '', P + 34, y + 26, 40, 'bri', 600, 32, '#FFFFFF', { op: 0.92 }), T(last, P + 32, y + 62, 100, 'bsd', 900, fit(width, last, 600, 98, 50), '#FFFFFF'));
  const word = hero.win ? 'VICTOIRE' : 'DÉFAITE', ww = width(word, 'bsd', 900, 24, 1) + 28, vs = `contre ${club(hero.opp)}, ${hero.own}-${hero.other}`;
  o.push(`<rect x="${P + 34}" y="${y + 176}" width="${ww}" height="38" rx="19" fill="${hero.win ? GREEN : '#FFFFFF'}" fill-opacity="${hero.win ? 1 : 0.85}"/>`, T(word, P + 48, y + 176, 38, 'bsd', 900, 24, BG, { ls: 1 }), T(vs, P + 34 + ww + 14, y + 176, 38, 'bri', 600, 26, '#FFFFFF'));
  const cols = [['pts', 'POINT'], ['reb', 'REBOND'], ['ast', 'PASSE'], ['blk', 'CONTRE'], ['stl', 'INTERCEPTION']].map(([k, w]) => [k, w + s(hero[k]).toUpperCase()]).filter(([k], i) => i < 2 || hero[k] >= (k === 'ast' ? 1 : 2)).slice(0, 4);
  let x = P + 34;
  for (const [k, lab] of cols) {
    const v = String(hero[k]), vw = Math.max(width(v, 'bsd', 900, 128), width(lab, 'bsd', 800, 24, 1.5));
    o.push(T(v, x, y + 234, 130, 'bsd', 900, 128, '#FFFFFF'), T(lab, x, y + 364, 30, 'bsd', 800, 24, '#FFFFFF', { ls: 1.5, op: 0.8 })); x += vw + 40;
  }
  // les autres, par points
  const top = y + ph + 20, heads = [['PTS', 700, 'pts'], ['REB', 800, 'reb'], ['PAS', 900, 'ast'], ['CTR', 1000, 'blk']];
  let end = top;
  if (others.length) {
    const rh = Math.min(82, Math.floor((1262 - top - 34) / others.length));
    heads.forEach(([lab, cx]) => o.push(T(lab, cx, top, 30, 'bsd', 800, 22, SOFT, { anchor: 'middle', ls: 1.5 })));
    others.forEach((r, k) => {
      const ry = top + 34 + k * rh, tc = colors(r.team);
      o.push(`<rect x="${P}" y="${ry + 3}" width="${pw}" height="${rh - 6}" rx="14" fill="#FFFFFF" fill-opacity="${k % 2 ? 0.04 : 0.07}"/><rect x="${P}" y="${ry + 3}" width="10" height="${rh - 6}" rx="5" fill="${mix(tc[0], '#FFFFFF', 0.75)}"/>`);
      const ns = fit(width, plain(r.name).toUpperCase(), 560, Math.min(38, rh * 0.5), 22), two = rh >= 66;
      o.push(T(plain(r.name).toUpperCase(), P + 30, ry + (two ? 6 : 0), two ? rh * 0.56 : rh, 'bsd', 900, ns, '#FFFFFF'));
      if (two) o.push(T(`${r.win ? 'Victoire' : 'Défaite'} contre ${club(r.opp)}, ${r.own}-${r.other}`, P + 30, ry + rh * 0.56, rh * 0.34, 'bri', 600, 20, SOFT));
      heads.forEach(([, cx, key], i) => o.push(T(String(r[key]), cx, ry, rh, 'bsd', 900, Math.min(i ? 38 : 48, rh * 0.62), i ? '#D6DEF2' : '#FFFFFF', { anchor: 'middle' })));
    });
    end = top + 34 + others.length * rh;
  }
  // peu de Français cette nuit : la place sert à montrer la forme du joueur mis en avant
  const hist = [hero, ...hero.prev].slice(0, 10).reverse();
  if (1262 - end >= 300 && hist.length >= 5) {
    const cy = end + 26, base = 1216, th = cy + 60, max = Math.max(...hist.map((g) => g.pts), 10), gap = 18, bw = (pw - gap * (hist.length - 1)) / hist.length;
    o.push(T(`SES ${hist.length} DERNIERS MATCHS, EN POINTS`, P, cy, 34, 'bsd', 800, 26, '#FFFFFF', { ls: 1.5 }));
    hist.forEach((g, k) => {
      const now = k === hist.length - 1, bh = Math.max(6, (g.pts / max) * (base - th - 50)), bx = P + k * (bw + gap);
      o.push(`<rect x="${bx.toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="8" fill="${ACC}" fill-opacity="${now ? 1 : 0.4}"/>`, T(String(g.pts), bx + bw / 2, base - bh - 46, 44, 'bsd', 900, 38, '#FFFFFF', { anchor: 'middle', op: now ? 1 : 0.8 }));
      if (now || !k) o.push(T(now ? hero.when : `${+g.day.slice(8)}/${g.day.slice(5, 7)}`, now ? W - P : bx + bw / 2, base + 8, 30, 'bri', 600, 20, SOFT, { anchor: now ? 'end' : 'middle' }));
    });
  }
  o.push('</svg>');
  return o.join('\n');
}

// top : ttflTop()
export function buildTtflSvg(top, dateTxt, colors, M) {
  const h = helpers(M), { T, width } = h, list = top.slice(0, 10), y0 = 214, rh = Math.min(106, Math.floor((1272 - y0) / list.length));
  const o = frame(h, dateTxt, 'NBA · CE SOIR', 'TOP TTFL DU SOIR', 'MOYENNE SUR 10 MATCHS', 'Barres : ses 10 derniers scores, le pire en rose. Absents annoncés retirés.');
  const max = Math.max(...list.flatMap((r) => r.vals), 60), bx = 640, bw = 15, gap = 6;
  list.forEach((r, k) => {
    const y = y0 + k * rh, tc = colors(r.team), name = plain(r.name).toUpperCase(), first = k === 0;
    o.push(`<rect x="${P}" y="${y + 4}" width="${W - 2 * P}" height="${rh - 8}" rx="18" fill="${first ? ACC : '#FFFFFF'}" fill-opacity="${first ? 0.16 : k % 2 ? 0.04 : 0.07}"/><rect x="${P}" y="${y + 4}" width="10" height="${rh - 8}" rx="5" fill="${mix(tc[0], '#FFFFFF', 0.75)}"/>`);
    o.push(T(String(k + 1), P + 46, y, rh, 'bsd', 900, 46, first ? ACC : '#FFFFFF', { anchor: 'middle', op: first ? 1 : 0.55 }));
    const ns = fit(width, name, isFrench(r.name) ? 430 : 480, 42, 24);
    o.push(T(name, P + 84, y + 14, 46, 'bsd', 900, ns, '#FFFFFF'));
    if (isFrench(r.name)) o.push(flag(P + 84 + width(name, 'bsd', 900, ns) + 14, y + 26, 22));
    o.push(T(`${r.team} ${r.home ? 'reçoit' : 'chez'} ${club(r.opp)}, ${hour(r.start_utc)}`, P + 84, y + 60, 28, 'bri', 600, 21, SOFT));
    r.vals.forEach((v, i) => { const bh = Math.max(3, (Math.max(v, 0) / max) * (rh - 34)), low = v === r.worst && r.vals.indexOf(v) === i; o.push(`<rect x="${bx + i * (bw + gap)}" y="${(y + rh - 16 - bh).toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="4" fill="${low ? '#FB7185' : '#FFFFFF'}" fill-opacity="${low ? 1 : 0.42}"/>`); });
    o.push(T(String(Math.round(r.avg)), W - P - 78, y + 4, rh - 34, 'bsd', 900, 62, first ? ACC : '#FFFFFF', { anchor: 'middle' }), T(r.doubt ? 'INCERTAIN' : `PIRE : ${r.worst}`, W - P - 78, y + rh - 36, 22, 'bsd', 800, 20, r.doubt ? '#FACC15' : '#FB7185', { anchor: 'middle', ls: 1 }));
  });
  o.push('</svg>');
  return o.join('\n');
}

async function toPng(build, fetchBytes, wasmBytes) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const r = new Resvg(build(M), { fitTo: { mode: 'original' }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}
export async function renderFr(rows, dateTxt, colors, fetchBytes, wasmBytes) {
  const get = fetchBytes || (async (u) => { const x = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!x.ok) throw new Error(String(x.status)); return x.arrayBuffer(); });
  let photo = null;
  try { const b = Buffer.from(await get(`https://cdn.nba.com/headshots/nba/latest/1040x760/${rows[0].pid}.png`)); if (b.length > 800) photo = 'data:image/png;base64,' + b.toString('base64'); } catch {} // sans photo, l'image reste complète
  return toPng((M) => buildFrSvg(rows, dateTxt, colors, M, photo), fetchBytes, wasmBytes);
}
export const renderTtfl = (top, dateTxt, colors, fetchBytes, wasmBytes) => toPng((M) => buildTtflSvg(top, dateTxt, colors, M), fetchBytes, wasmBytes);
