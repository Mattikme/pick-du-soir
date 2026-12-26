// Tweets en cartes : une image 1080x1350 avec 4 cartes (2x2), rendue en SVG -> PNG (resvg), + sélection et textes.
import { Resvg } from '@resvg/resvg-wasm';
import { loadRenderer, xe, mix } from './xpost.js';

const W = 1080, H = 1350;
const NHL_TAGS = {
  ANA: '#FlyTogether', BOS: '#NHLBruins', BUF: '#Sabrehood', CGY: '#Flames', CAR: '#CarolinaCulture', CHI: '#Blackhawks', COL: '#GoAvsGo', CBJ: '#CBJ',
  DAL: '#TexasHockey', DET: '#LGRW', EDM: '#LetsGoOilers', FLA: '#TimeToHunt', LAK: '#GoKingsGo', MIN: '#MNWild', MTL: '#GoHabsGo', NSH: '#Smashville',
  NJD: '#NJDevils', NYI: '#Isles', NYR: '#NYR', OTT: '#GoSensGo', PHI: '#LetsGoFlyers', PIT: '#LetsGoPens', SJS: '#TheFutureIsTeal', SEA: '#SeaKraken',
  STL: '#STLBlues', TBL: '#GoBolts', TOR: '#LeafsForever', UTA: '#TusksUp', VAN: '#Canucks', VGK: '#VegasBorn', WSH: '#ALLCAPS', WPG: '#GoJetsGo',
};
const ascii = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '');
const lastName = (n) => { const p = String(n).trim().split(/\s+/); return p.length > 1 ? p.slice(1).join('') : p[0]; };
export const playerTag = (name) => '#' + ascii(lastName(name));
export const nhlTeamTag = (t) => NHL_TAGS[t] || '';

export function helpers(M) {
  const fk = (f, w) => (f === 'bsd' ? (w >= 900 ? 'bsd900' : 'bsd800') : w >= 700 ? 'bri800' : 'bri600');
  const met = (f, w) => (f === 'bsd' ? [M.bsd900, M.bsd900x] : w >= 700 ? [M.bri800, M.bri800x] : [M.bri600, M.bri800x]);
  const width = (txt, f, w, size, ls = 0) => { const [a, b] = met(f, w); let x = 0; for (const ch of String(txt)) { const cp = ch.codePointAt(0); x += ((a.adv(cp) ?? b.adv(cp) ?? 0.5) * size) + ls; } return x; };
  const T = (txt, x, top, lh, f, w, size, fill, o = {}) => {
    // Č, Ć, Ū… viennent de la police étendue, et resvg en rate une dès qu'il y en a deux dans le même texte (Dončić) : chaque morceau est posé à part
    if ((String(txt).match(/[\u0100-\u024f]/g) || []).length > 1) {
      let px = x - (o.anchor === 'end' ? 1 : o.anchor === 'middle' ? 0.5 : 0) * width(txt, f, w, size, o.ls || 0);
      return String(txt).split(/(?<=[\u0100-\u024f])|(?=[\u0100-\u024f])/).map((t) => { const el = T(t, px, top, lh, f, w, size, fill, { ...o, anchor: null }); px += width(t, f, w, size, o.ls || 0); return el; }).join('');
    }
    const m = met(f, w)[0], base = top + (lh - (m.asc - m.desc) * size) / 2 + m.asc * size;
    const ls = o.ls ? ` letter-spacing="${o.ls}"` : '', an = o.anchor ? ` text-anchor="${o.anchor}"` : '';
    const op = o.op != null ? ` fill-opacity="${o.op}"` : '', st = o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 4}" paint-order="stroke" stroke-linejoin="round"` : '';
    return `<text x="${x.toFixed(1)}" y="${base.toFixed(1)}" font-family="${M[fk(f, w)].family}" font-weight="${w}" font-size="${size}"${ls}${an}${st} fill="${fill}"${op} xml:space="preserve">${xe(txt)}</text>`;
  };
  // Largeur sûre pour placer un texte à côté d'un score : la plus grande des deux polices (évite les chevauchements si Big Shoulders 900 n'est pas utilisée au rendu)
  const wide = (txt, size) => Math.max(width(txt, 'bsd', 900, size), width(txt, 'bri', 800, size));
  return { width, wide, T };
}

const STAT_CODE = { pts: 'PTS', reb: 'REB', ast: 'PAS', tpm: '3PT', stl: 'INT', blk: 'CTR', pra: 'PRA', pr: 'P+R', pa: 'P+P', ra: 'R+P', g: 'BUT', a: 'PAS', p: 'PTS', sog: 'TIRS' };

// Une carte (x, y, cw, ch) ; c = { name, c1, c2, photoData, league, team, opp, home, l10, n10, l5, n5, l20, n20, streak, line, ms, hour, avg, thr, hist:[valeurs du plus ancien au plus récent] }
const fmt1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
function card(c, i, x, y, cw, ch, h, ice, mode) {
  const { T, width } = h;
  const id = `k${i}`, c1 = c.c1 || '#3A4170', c2 = c.c2 || '#8B93B5', BG = ice ? '#07111E' : '#0B0E1C';
  const isLine = !!c.side, moins = c.side === 'moins', good = (v) => (moins ? v < c.thr : v >= c.thr);
  const fire = !isLine && (c.streak || 0) >= 5, hot = !isLine && (c.streak || 0) >= 3, perfect = !isLine && c.l10 === c.n10;
  const frame = fire ? ['#FFE27A', '#FF8A1F', '#E0300E'] : perfect ? ['#FFF3B0', '#E8B931', '#FFF6CF'] : ['#E4ECF7', '#7A8BA6', '#F4F8FC'];
  const GREEN = '#4ADE80', RED = '#FB7185', GOLD = '#FACC15';
  const px = 10, py = 10, pw = cw - 20, ph = 300; // zone photo
  const o = [];
  o.push(`<g transform="translate(${x} ${y})"><defs>
<linearGradient id="f${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${frame[0]}"/><stop offset=".5" stop-color="${frame[1]}"/><stop offset="1" stop-color="${frame[2]}"/></linearGradient>
<linearGradient id="b${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(c1, BG, 0.9)}"/><stop offset=".5" stop-color="${mix(c1, BG, 0.38)}"/><stop offset="1" stop-color="${BG}"/></linearGradient>
<radialGradient id="a${id}" cx=".62" cy=".35" r=".8"><stop offset="0" stop-color="${mix(c2, c1, 0.55)}"/><stop offset=".5" stop-color="${c1}"/><stop offset="1" stop-color="${mix(c1, '#000000', 0.45)}"/></radialGradient>
<linearGradient id="d${id}" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="${mix(c1, BG, 0.5)}" stop-opacity="0"/><stop offset="1" stop-color="${mix(c1, BG, 0.5)}" stop-opacity="1"/></linearGradient>
<linearGradient id="h${id}" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity=".03"/><stop offset=".56" stop-color="#fff" stop-opacity=".12"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="p${id}"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="20"/></clipPath></defs>`);
  if (fire || perfect) o.push(`<rect x="-7" y="-7" width="${cw + 14}" height="${ch + 14}" rx="34" fill="${fire ? '#FF7417' : GOLD}" opacity=".22"/>`);
  o.push(`<rect width="${cw}" height="${ch}" rx="28" fill="url(#f${id})"/><rect x="5" y="5" width="${cw - 10}" height="${ch - 10}" rx="24" fill="url(#b${id})"/>`);
  // zone photo : fond club, rayures, tricode géant, photo, fondu
  o.push(`<g clip-path="url(#p${id})"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="url(#a${id})"/>`);
  for (let k = 0; k < 7; k++) { const sx = px - 120 + k * 92; o.push(`<polygon points="${sx},${py + ph} ${sx + 40},${py + ph} ${sx + 210},${py} ${sx + 170},${py}" fill="${k % 2 ? c2 : '#ffffff'}" opacity="${k % 2 ? 0.13 : 0.05}"/>`); }
  o.push(T(String(c.team || ''), cw - 14, py + 6, 210, 'bsd', 900, 200, '#FFFFFF', { anchor: 'end', op: 0.09 }));
  if (c.photoData) {
    // NBA : visage un peu plus petit ; NHL : photo carrée très cadrée large, on agrandit pour que la tête compte autant
    const ih = c.league === 'nhl' ? ph * 1.25 : ph * 0.92, iw = c.league === 'nhl' ? ih : ih * 1.37, cx = px + pw * (c.league === 'nhl' ? 0.62 : 0.6);
    const iy = c.league === 'nhl' ? py + ph * 0.42 - ih * 0.4 : py + ph - ih;
    o.push(`<image x="${(cx - iw / 2).toFixed(1)}" y="${iy.toFixed(1)}" width="${iw.toFixed(1)}" height="${ih.toFixed(1)}" preserveAspectRatio="xMidYMax meet" href="${c.photoData}"/>`);
  }
  o.push(`<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="url(#d${id})"/></g>`);
  // jauge 10 derniers matchs
  const gx = 64, gy = 66, gr = 40, circ = 2 * Math.PI * gr, algo = c.prob != null, fr = algo ? c.prob : (c.n10 ? c.l10 / c.n10 : 0);
  o.push(`<circle cx="${gx}" cy="${gy}" r="${gr + 12}" fill="#05060C" fill-opacity=".62"/><circle cx="${gx}" cy="${gy}" r="${gr}" fill="none" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="8"/>
<circle cx="${gx}" cy="${gy}" r="${gr}" fill="none" stroke="${perfect ? GOLD : GREEN}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(circ * fr).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 ${gx} ${gy})"/>`);
  const big = algo ? String(Math.round(c.prob * 100)) : String(c.l10), suf = algo ? '%' : '/' + c.n10, bw = width(big, 'bsd', 900, algo ? 40 : 44), sw2 = width(suf, 'bsd', 800, 20);
  o.push(T(big, gx - (bw + sw2) / 2, gy - 30, 48, 'bsd', 900, algo ? 40 : 44, '#FFFFFF'));
  o.push(T(suf, gx - (bw + sw2) / 2 + bw + 1, gy - 12, 30, 'bsd', 800, 20, '#FFFFFF', { op: 0.8 }));
  o.push(T(algo ? 'ESTIMÉ' : 'MATCHS', gx, gy + 14, 18, 'bsd', 800, 14, '#FFFFFF', { anchor: 'middle', ls: 1.5, op: 0.75 }));
  const code = STAT_CODE[c.stat] || String(c.stat || '').toUpperCase(), cwid = width(code, 'bsd', 900, 20, 1.5) + 20;
  o.push(`<rect x="${gx - cwid / 2}" y="${gy + gr + 18}" width="${cwid}" height="28" rx="14" fill="#FFFFFF"/>${T(code, gx, gy + gr + 18, 28, 'bsd', 900, 20, mix(c1, '#05060C', 0.5), { anchor: 'middle', ls: 1.5 })}`);
  if (hot) {
    // pastille sous le code stat, dans la colonne de gauche : ne cache plus le visage
    const t = fire ? `EN FEU · ${c.streak}` : `${c.streak} DE SUITE`, w2 = width(t, 'bsd', 900, 18, 1) + 22, by = gy + gr + 58;
    o.push(`<rect x="22" y="${by}" width="${w2}" height="32" rx="16" fill="${fire ? '#FF7417' : '#05060C'}" fill-opacity="${fire ? 1 : 0.78}"${fire ? '' : ' stroke="#9CC7FF" stroke-opacity=".5" stroke-width="1.5"'}/>${T(t, 22 + w2 / 2, by, 32, 'bsd', 900, 18, fire ? '#1A0B00' : '#D6E9FF', { anchor: 'middle', ls: 1 })}`);
  }
  // nom : prénom + NOM
  const parts = String(c.name).trim().split(/\s+/), first = parts.length > 1 ? parts[0] : '', last = (parts.length > 1 ? parts.slice(1).join(' ') : parts[0]).toUpperCase();
  let ns = 52; while (width(last, 'bsd', 900, ns) > cw - 52 && ns > 26) ns -= 2;
  if (first) o.push(T(first, 26, py + ph - 88, 28, 'bri', 600, 22, '#FFFFFF', { op: 0.92, stroke: '#05060C', sw: 4 }));
  o.push(T(last, 26, py + ph - 62, 58, 'bsd', 900, ns, '#FFFFFF', { stroke: '#05060C', sw: 6 }));
  // ligne de la série
  const ly = py + ph + 12, line = String(c.line || '').toUpperCase();
  let ls = 30; while (width(line, 'bsd', 900, ls, 1) > cw - 80 && ls > 18) ls -= 1;
  o.push(`<rect x="20" y="${ly}" width="${cw - 40}" height="50" rx="14" fill="${isLine ? (moins ? '#7DD3FC' : GREEN) : fire ? '#FFB347' : perfect ? GOLD : '#FFFFFF'}"/>`);
  o.push(T(line, cw / 2, ly, 50, 'bsd', 900, ls, '#0A0C16', { anchor: 'middle', ls: 1 }));
  const meta = `${c.team} ${c.home ? 'vs' : 'chez'} ${c.opp} · ${c.hour}` + (mode === 'match' && c.ms != null ? `  ·  MATCH-UP ${c.ms}/100` : '');
  o.push(T(meta, cw / 2, ly + 56, 28, 'bri', 800, 19, mode === 'match' ? '#FFE58A' : '#E6ECF8', { anchor: 'middle', op: 0.92 }));
  // mini-graphique des 10 derniers matchs (seuil en pointillés), sinon pastilles
  const gy0 = ly + 92, gh = 66, gl = 24, gw = cw - 48, hist = Array.isArray(c.hist) ? c.hist.slice(-10) : null;
  if (hist && hist.length >= 5 && c.thr != null) {
    const n = hist.length, gap = 6, bw2 = (gw - gap * (n - 1)) / n, maxV = Math.max(c.thr * (c.thr <= 2 ? 2.2 : 1.5), ...hist, 1), yb = gy0 + gh;
    hist.forEach((v, k) => {
      const hh = Math.max(4, (v / maxV) * (gh - 14)), ok = good(v), bx = gl + k * (bw2 + gap);
      const on = isLine ? (moins ? '#7DD3FC' : GREEN) : GREEN, off = isLine ? '#FFFFFF' : RED;
      o.push(`<rect x="${bx.toFixed(1)}" y="${(yb - hh).toFixed(1)}" width="${bw2.toFixed(1)}" height="${hh.toFixed(1)}" rx="4" fill="${ok ? on : off}" fill-opacity="${ok ? 1 : isLine ? 0.28 : 0.75}"/>`);
      o.push(T(String(v), bx + bw2 / 2, yb - hh - 16, 16, 'bri', 800, 13, ok ? '#FFFFFF' : isLine ? '#AAB0CC' : '#FFD2DA', { anchor: 'middle' }));
    });
    const ty = yb - (c.thr / maxV) * (gh - 14);
    o.push(`<line x1="${gl - 4}" y1="${ty.toFixed(1)}" x2="${gl + gw + 4}" y2="${ty.toFixed(1)}" stroke="#FFFFFF" stroke-opacity=".75" stroke-width="2" stroke-dasharray="6 5"/>`);
  } else {
    const n = c.n10 || 10, gap = 7, pw2 = (gw - gap * (n - 1)) / n;
    for (let k = 0; k < n; k++) o.push(`<rect x="${(gl + k * (pw2 + gap)).toFixed(1)}" y="${gy0 + gh - 14}" width="${pw2.toFixed(1)}" height="14" rx="5" fill="${k < c.l10 ? GREEN : '#FFFFFF'}" fill-opacity="${k < c.l10 ? 1 : 0.18}"/>`);
  }
  const avg = c.avg != null ? `Moy. ${fmt1(c.avg)}  ·  ` : '';
  o.push(T(isLine ? `${avg}${c.proj != null ? `Projection ${fmt1(c.proj)}  ·  ` : ''}${c.l10}/${c.n10} ${moins ? 'en dessous' : 'au-dessus'}` : algo ? `${avg}10 der. ${c.l10}/${c.n10}  ·  5 der. ${c.l5}/${c.n5}` : `${avg}5 der. ${c.l5}/${c.n5}  ·  20 der. ${c.l20}/${c.n20}`, cw / 2, gy0 + gh + 8, 26, 'bri', 600, 18, '#CFD8EA', { anchor: 'middle', op: 0.9 }));
  // reflet holographique
  o.push(`<rect x="5" y="5" width="${cw - 10}" height="${ch - 10}" rx="24" fill="url(#h${id})"/>`);
  o.push('</g>');
  return o.join('\n');
}

// Tuile de fin quand il n'y a que 3 cartes
function ctaTile(x, y, cw, ch, h, acc) {
  const { T } = h;
  return `<g transform="translate(${x} ${y})"><rect x="3" y="3" width="${cw - 6}" height="${ch - 6}" rx="26" fill="#FFFFFF" fill-opacity=".04" stroke="${acc}" stroke-width="3" stroke-dasharray="14 10"/>
${T('TOUTES', cw / 2, ch / 2 - 150, 70, 'bsd', 900, 66, '#FFFFFF', { anchor: 'middle' })}${T('LES SÉRIES', cw / 2, ch / 2 - 84, 70, 'bsd', 900, 66, '#FFFFFF', { anchor: 'middle' })}
${T('joueur par joueur, chaque soir', cw / 2, ch / 2 - 6, 30, 'bri', 600, 22, '#CFD8EA', { anchor: 'middle' })}
<rect x="60" y="${ch / 2 + 50}" width="${cw - 120}" height="64" rx="32" fill="${acc}"/>${T('pickdusoir.fr', cw / 2, ch / 2 + 50, 64, 'bsd', 900, 34, '#0A0C16', { anchor: 'middle', ls: 1 })}
${T('Gratuit · sans inscription', cw / 2, ch / 2 + 130, 30, 'bri', 600, 20, '#AAB0CC', { anchor: 'middle' })}</g>`;
}

export function buildCardsSvg(set, M) {
  const ice = set.league === 'nhl', h = helpers(M), { T, width } = h;
  const ACC = ice ? '#7FD6FF' : '#FF8A57', BG = ice ? '#06101C' : '#0B0D1A';
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="g1" cx=".9" cy="0" r=".95"><stop offset="0" stop-color="${ice ? '#38BDF8' : '#FF6B2C'}" stop-opacity=".34"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="1" r=".85"><stop offset="0" stop-color="${ice ? '#6366F1' : '#7C3AED'}" stop-opacity=".26"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${BG}"/><rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>
<circle cx="${W}" cy="0" r="420" fill="none" stroke="#FFFFFF" stroke-opacity=".05" stroke-width="3"/><circle cx="${W}" cy="0" r="560" fill="none" stroke="#FFFFFF" stroke-opacity=".035" stroke-width="3"/>`];
  o.push(`<circle cx="62" cy="54" r="15" fill="${ACC}"/>`);
  o.push(T('PICK DU SOIR', 88, 34, 40, 'bsd', 800, 30, '#FFFFFF', { ls: 2 }));
  o.push(T(String(set.dateTxt || '').toUpperCase(), W - 46, 34, 40, 'bsd', 800, 24, '#AAB0CC', { ls: 1.6, anchor: 'end' }));
  o.push(T(`${set.league.toUpperCase()} · CE SOIR`, 46, 82, 30, 'bsd', 800, 26, ACC, { ls: 4 }));
  const title = String(set.title).toUpperCase();
  o.push(T(title, 46, 104, 86, 'bsd', 900, 84, '#FFFFFF'));
  const n = set.cards.length, tag = set.tag || `${n} SÉRIE${n > 1 ? 'S' : ''} À SUIVRE`, tw = width(title, 'bsd', 900, 84);
  o.push(`<rect x="${46 + tw + 22}" y="128" width="${width(tag, 'bsd', 800, 22, 1.5) + 28}" height="38" rx="19" fill="${ACC}" fill-opacity=".16" stroke="${ACC}" stroke-opacity=".6"/>${T(tag, 46 + tw + 36, 128, 38, 'bsd', 800, 22, ACC, { ls: 1.5 })}`);
  const cw = 500, ch = 525, gx = 20, x0 = (W - 2 * cw - gx) / 2, y0 = 200;
  const pos = (i) => [x0 + (i % 2) * (cw + gx), y0 + Math.floor(i / 2) * (ch + 16)];
  set.cards.slice(0, 4).forEach((c, i) => { const [x, y] = pos(i); o.push(card(c, i, x, y, cw, ch, h, ice, set.key)); });
  if (n === 3) { const [x, y] = pos(3); o.push(ctaTile(x, y, cw, ch, h, ACC)); }
  o.push(T('Stats informatives, pas un conseil de pari.', 46, 1290, 40, 'bri', 600, 21, '#AAB0CC', { op: 0.9 }));
  o.push(T(set.footer || 'TOUTES LES SÉRIES · PICKDUSOIR.FR', W - 46, 1290, 40, 'bsd', 800, 24, ACC, { anchor: 'end', ls: 1.2 }));
  o.push('</svg>');
  return o.join('\n');
}
export async function renderCards(set, fetchBytes, wasmBytes) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const get = fetchBytes || (async (u) => { const x = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!x.ok) throw new Error(String(x.status)); return x.arrayBuffer(); });
  await Promise.all(set.cards.map(async (c) => {
    for (const u of [c.photo, c.photo2].filter(Boolean)) {
      try { const b = Buffer.from(await get(u)); if (b.length > 800) { c.photoData = 'data:image/png;base64,' + b.toString('base64'); break; } } catch {}
    }
  }));
  const svg = buildCardsSvg(set, M);
  const r = new Resvg(svg, { fitTo: { mode: 'original' }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}

// ---------- textes de tweet ----------
export const xLen = (t) => { let n = 0; for (const ch of t) n += ch.codePointAt(0) > 0x1100 ? 2 : 1; return n; };
export function cardsTweet(set) {
  const ice = set.league === 'nhl', emoji = ice ? '🏒' : '🏀';
  const base = ice ? '#NHL #TeamParieur' : '#NBA #TeamParieur';
  const first = set.cards[0];
  const extra = first ? (ice ? nhlTeamTag(first.team) : playerTag(first.name)) : '';
  const legal = 'Stats informatives, pas un conseil de pari.';
  const num = /^Séries #/.test(set.title), heads = [num ? `${emoji} ${set.title} du soir` : `${emoji} ${set.title} ce soir`, `${emoji} ${set.title} : les ${set.cards.length} séries à suivre`];
  const last = (n) => String(n).trim().split(/\s+/).slice(1).join(' ') || n;
  for (const head of heads) for (const full of [true, false]) {
    const list = set.cards.slice(0, 4).map((c, i) => `${i + 1}. ${full ? c.name : last(c.name)} : ${c.line} (${c.l10}/${c.n10})`).join('\n');
    for (const tags of [`${base} ${extra}`.trim(), base]) {
      const t = `${head}\n\n${list}\n\n${legal}\n${tags}`;
      if (xLen(t) <= 280) return t;
    }
  }
  return `${heads[0]}\n\n${legal}\n${base}`;
}

// Joueurs français suivis (liste NBA d'octobre 2026, plus ceux passés par la ligue) : drapeau dans les tweets, et « Les Français de la nuit » (lib/xfans.js)
export const FR_PLAYERS = new Set(['victor wembanyama', 'alex sarr', 'zaccharie risacher', 'tidjane salaun', 'bilal coulibaly', 'nolan traore', 'joan beringer', 'rudy gobert', 'guerschon yabusele', 'moussa diabate', 'ousmane dieng', 'sidy cissoko', 'noa essengue', 'noah penda', 'maxime raynaud', 'pacome dadiet', 'rayan rupert', 'melvin ajinca', 'theo maledon', 'nicolas batum', 'mohamed diawara', 'armel traore', 'killian hayes', 'evan fournier']);
export const isFrench = (n) => FR_PLAYERS.has(String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim());
const flag = (n) => (isFrench(n) ? ' 🇫🇷' : '');
export const de = (n) => (/^[AEIOUÉ]/i.test(n) ? `d'${n}` : `de ${n}`); // « triple-double d'Alex Sarr »
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jour = (ymd) => `${+ymd.slice(8) === 1 ? '1er' : +ymd.slice(8)} ${MOIS[+ymd.slice(5, 7) - 1]}`;
const dayNum = (ymd) => Math.floor(Date.parse(ymd) / 864e5); // sert à faire tourner les phrases d'un jour à l'autre
const num1 = (x) => String(Math.round(x * 10) / 10).replace('.', ',');

// Lignes écrites en toutes lettres dans les tweets (le site garde ses libellés, lib/lignes.js). Versions 2 et 3 : de plus en plus courtes, si le tweet dépasse 280 caractères.
const STAT_TWEET = { pts: ['points'], reb: ['rebonds'], ast: ['passes'], tpm: ['paniers à 3 pts'], pra: ['points + rebonds + passes', 'pts + rebonds + passes', 'pts + reb + passes'], pr: ['points + rebonds', 'pts + rebonds', 'pts + reb'], pa: ['points + passes', 'pts + passes'], ra: ['rebonds + passes', 'rebonds + passes', 'reb + passes'], sog: ['tirs cadrés'] };
const lineTweet = (r, short = 0) => { const w = STAT_TWEET[r.stat] || [r.stat]; return `${r.side === 'moins' ? 'moins' : 'plus'} de ${num1(Number(r.thr))} ${w[Math.min(short, w.length - 1)]}`; };

// Tweet des lignes du soir. rows = settled() (suivi public), today = jour US du tweet.
// Accroche : un jour sur deux le score complet depuis le lancement (jamais la seule soirée d'hier), l'autre jour une question. La phrase change à chaque fois.
export function algoTweet(set, rows = [], today = null) {
  const ice = set.league === 'nhl', cards = set.cards.slice(0, 4), n = cards.length, legal = 'Stats, pas un conseil de pari.';
  const mine = (Array.isArray(rows) ? rows : []).filter((r) => r.league === set.league && r.side), all = mine.length, ok = mine.filter((r) => r.ok).length;
  const days = [...new Set(mine.map((r) => r.day))].sort(), lastDay = days[days.length - 1], k = today ? dayNum(today) : 0, turn = Math.floor(k / 2) % 3;
  let heads, tiny = 'Tu enlèves laquelle ?'; // de la plus longue à la plus courte ; tiny en dernier recours, pour garder les noms complets
  if (all >= 20 && k % 2 === 0) {
    const since = `depuis le ${jour(days[0])}`, y = mine.filter((r) => r.day === lastDay), full = `${ok} lignes justes sur ${all} ${since}.`;
    tiny = `${ok} justes sur ${all} ${since}.`;
    heads = turn === 1 && ok < all ? [`${all - ok} lignes ratées sur ${all} ${since}. On les affiche toutes.`, `${all - ok} lignes ratées sur ${all} ${since}.`]
      : turn === 2 && lastDay && dayNum(lastDay) === k - 1 ? [`Hier soir : ${y.filter((r) => r.ok).length} sur ${y.length}. D${since.slice(1)} : ${ok} sur ${all}.`, full] : [full];
  } else {
    const usual = all >= 20 && n === 4 && ok / all >= 0.65 && ok / all <= 0.85; // une ligne ratée sur quatre, environ
    heads = [[`Laquelle de ces ${n} lignes te convainc le moins ?`, 'Tu enlèves laquelle ?', usual ? 'En moyenne, une de ces 4 lignes rate. Laquelle ce soir ?' : 'Tu en changes une ?'][turn], tiny];
  }
  const last = (x) => String(x).trim().split(/\s+/).slice(1).join(' ') || x, tags = ice ? ['#NHL #TeamParieur', '#TeamParieur'] : ['#NBA #TeamParieur', '#TeamParieur'];
  // S'il faut couper des prénoms, on commence par les noms les plus longs : « Caldwell-Pope » se comprend seul, « Thompson » non.
  const order = cards.map((c, i) => i).sort((a, b) => cards[b].name.length - cards[a].name.length);
  for (let cut = 0; cut <= n; cut++) for (const short of [0, 1, 2]) for (const head of short === 2 ? [...heads, tiny] : heads) for (const tag of tags) {
    const t = `${head}\n\n${cards.map((c, i) => `${order.indexOf(i) < cut ? last(c.name) : c.name}${flag(c.name)} : ${lineTweet(c, short)}`).join('\n')}\n\n${legal} ${tag}`;
    if (xLen(t) <= 280) return t;
  }
  return `${heads[heads.length - 1]}\n\n${legal} ${tags[0]}`; // le détail est dans l'image
}

// Bilan de la semaine : s'ouvre sur le score, puis sur le plus gros raté. rows = lignes de la semaine (settled), total = { ok, n } depuis le lancement
export function weekTweet(rows, week, total, from, to, since) {
  const gap = (r) => Math.abs(r.val - Number(r.thr)) / Math.sqrt(Number(r.thr)), miss = rows.filter((r) => !r.ok).sort((a, b) => gap(b) - gap(a))[0];
  const start = from.slice(0, 7) === to.slice(0, 7) ? jour(from).split(' ')[0] : jour(from); // « du 21 au 27 décembre », « du 28 décembre au 3 janvier »
  const head = `Du ${start} au ${jour(to)} : ${week.ok} lignes justes sur ${week.n}.`;
  const worst = miss ? `Le plus gros raté : ${miss.name}${flag(miss.name)}, annoncé à ${lineTweet(miss)}. Il a fini à ${miss.val}.` : 'Aucun raté cette semaine. Ça ne durera pas.';
  const all = `Depuis le ${jour(since)} : ${total.ok} sur ${total.n}.`, rule = 'Chaque ligne est publiée avant le match, puis vérifiée. Les ratés restent affichés.';
  for (const parts of [[head, worst, `${all} ${rule}`], [head, worst, all]]) { const t = parts.join('\n\n'); if (xLen(t) <= 280) return t; }
  return `${head}\n\n${all}`;
}

// ---------- joueurs connus (mis en avant : ce sont eux que les gens cherchent) ----------
const STARS_TXT = {
  nba: 'Victor Wembanyama,Luka Doncic,Stephen Curry,LeBron James,Nikola Jokic,Giannis Antetokounmpo,Shai Gilgeous-Alexander,Jayson Tatum,Anthony Edwards,Kevin Durant,Joel Embiid,Jalen Brunson,Donovan Mitchell,Devin Booker,Anthony Davis,Tyrese Haliburton,Ja Morant,Trae Young,Zion Williamson,Jimmy Butler,Kawhi Leonard,Paul George,Damian Lillard,Kyrie Irving,James Harden,Cade Cunningham,Paolo Banchero,Franz Wagner,Jaylen Brown,Domantas Sabonis,Bam Adebayo,Tyrese Maxey,Karl-Anthony Towns,Chet Holmgren,Jalen Williams,Alperen Sengun,Evan Mobley,Darius Garland,LaMelo Ball,De\'Aaron Fox,Zach LaVine,Scottie Barnes,Cooper Flagg,Rudy Gobert,Nicolas Batum,Zaccharie Risacher,Alex Sarr,Bilal Coulibaly,Tidjane Salaun,Nolan Traore,Evan Fournier,Austin Reaves,Desmond Bane,Jamal Murray,Jaren Jackson Jr.,Lauri Markkanen,Pascal Siakam,Derrick White,Mikal Bridges,OG Anunoby,Josh Giddey,Amen Thompson,Dyson Daniels',
  nhl: 'Connor McDavid,Leon Draisaitl,Nathan MacKinnon,Auston Matthews,Nikita Kucherov,Cale Makar,David Pastrnak,Sidney Crosby,Alex Ovechkin,Artemi Panarin,Kirill Kaprizov,Jack Hughes,Quinn Hughes,Matthew Tkachuk,Brady Tkachuk,Mitch Marner,William Nylander,Jack Eichel,Mikko Rantanen,Sam Reinhart,Aleksander Barkov,Jason Robertson,Kyle Connor,Tage Thompson,Connor Bedard,Macklin Celebrini,Elias Pettersson,J.T. Miller,Brayden Point,Jake Guentzel,Martin Necas,Nico Hischier,Clayton Keller,Dylan Larkin,Lucas Raymond,Tim Stutzle,Nick Suzuki,Cole Caufield,Juraj Slafkovsky,Lane Hutson,Adam Fox,Roman Josi,Evan Bouchard,Zach Werenski,Alexandre Texier,Mathieu Olivier',
};
const norm = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const STARS = Object.fromEntries(Object.entries(STARS_TXT).map(([k, v]) => [k, new Set(v.split(',').map(norm))]));
export const isStar = (league, name) => STARS[league]?.has(norm(name)) || false;

// ---------- sélection des séries par thème ----------
const SETS = {
  nba: [
    // les combinés (PRA, P+R…) complètent chaque thème : sinon, trop peu de séries certains soirs
    { key: 'pts', title: 'Séries #1', slot: '17:30', test: (c) => ['pts', 'pra', 'pr', 'pa'].includes(c.stat), sort: (a, b) => (b.stat === 'pts') - (a.stat === 'pts') || byForm(a, b) },
    { key: 'reb', title: 'Séries #2', slot: '19:30', test: (c) => ['reb', 'ra', 'pr', 'blk'].includes(c.stat), sort: (a, b) => (b.stat === 'reb') - (a.stat === 'reb') || byForm(a, b) },
    { key: 'ast', title: 'Séries #3', slot: '21:30', test: (c) => ['ast', 'pa', 'ra', 'stl', 'tpm'].includes(c.stat), sort: (a, b) => (b.stat === 'ast') - (a.stat === 'ast') || byForm(a, b) },
    { key: 'match', title: 'Match-up', slot: '23:00', test: (c) => c.ms != null && c.ms >= 50, sort: (a, b) => b.ms - a.ms },
  ],
  nhl: [
    { key: 'g', title: 'Buts', slot: '18:30', test: (c) => c.stat === 'g' },
    { key: 'a', title: 'Passeurs', slot: '20:30', test: (c) => c.stat === 'a' },
    { key: 'p', title: 'Points', slot: '22:30', test: (c) => c.stat === 'p' },
  ],
};
function byForm(a, b) { return byForm0(a, b); }
const byForm0 = (a, b) => b.l10 / b.n10 - a.l10 / a.n10 || (b.streak || 0) - (a.streak || 0) || (b.score || 0) - (a.score || 0);
// Retourne les sets du jour (4 cartes max, joueurs distincts d'un thème à l'autre quand c'est possible)
export function planSets(league, cards, now = Date.now()) {
  const used = new Set(), out = [];
  const live = (cards || []).filter((c) => !c.start || new Date(c.start).getTime() > now + 20 * 6e4);
  // une star à 7/10 passe devant un inconnu à 7/10 ; un 9/10 reste devant un 7/10
  const starFirst = (cmp) => (a, b) => Math.round(b.l10 / b.n10 * 10) - Math.round(a.l10 / a.n10 * 10) || isStar(league, b.name) - isStar(league, a.name) || cmp(a, b);
  for (const def of SETS[league]) {
    const pool = live.filter(def.test).sort(def.key === 'match' ? def.sort : starFirst(def.sort || byForm));
    const pick = [], seen = new Set();
    for (const c of pool) { if (used.has(c.pid) || seen.has(c.pid)) continue; seen.add(c.pid); pick.push(c); if (pick.length === 4) break; }
    // joueurs déjà vus dans un autre thème du soir : seulement pour atteindre 3 cartes (la 4e case devient alors la tuile du site)
    for (const c of pool) { if (pick.length >= 3) break; if (!seen.has(c.pid)) { seen.add(c.pid); pick.push(c); } }
    if (pick.length < 3) continue;
    pick.forEach((c) => used.add(c.pid));
    out.push({ league, key: def.key, title: def.title, slot: def.slot, cards: pick });
  }
  return out;
}
export const picksOf = (set) => set.cards.map((c) => ({ name: c.name, cat: set.title, pid: c.pid, stat: c.stat, thr: c.thr, gid: c.gid, ...(c.side ? { side: c.side } : {}) }));

// Valeurs réelles des 10 derniers matchs joués (du plus ancien au plus récent), pour le mini-graphique
const NHL_V = { g: 'goals', a: 'assists', p: 'points', sog: 'sog' };
export async function loadHist(sql, league, cards, STATS) {
  await Promise.all(cards.map(async (c) => {
    try {
      if (league === 'nba') {
        const rows = await sql.query(`SELECT pg.pts, pg.reb, pg.ast, pg.tpm, pg.stl, pg.blk FROM player_games pg JOIN games g ON g.id = pg.game_id
          WHERE pg.player_id = $1 AND pg.minutes > 0 AND g.status = 3 AND g.game_type IS DISTINCT FROM 'pre' ORDER BY g.game_date DESC LIMIT 10`, [c.pid]);
        if (STATS[c.stat]) c.hist = rows.map((r) => STATS[c.stat].val(r)).reverse();
      } else if (NHL_V[c.stat]) {
        const rows = await sql.query(`SELECT pg.${NHL_V[c.stat]} AS v FROM nhl_player_games pg JOIN nhl_games g ON g.id = pg.game_id
          WHERE pg.player_id = $1 AND coalesce(pg.toi, 1) > 0 AND g.start_utc < now() - interval '4 hours' ORDER BY g.start_utc DESC LIMIT 10`, [c.pid]);
        c.hist = rows.map((r) => +r.v || 0).reverse();
      }
    } catch { c.hist = null; }
  }));
}

// ---------- bilan du matin en image ----------
// items = [{ name, ok (true|false|null), val, short, thr }]
// total (facultatif) : { ok, n, label } affiché en bas quand la liste est courte
export function buildRecapSvg(league, items, dateTxt, M, words = ['SÉRIES', 'TENUES', 'LES SÉRIES DU SOIR'], total = null) {
  const ice = league === 'nhl', h = helpers(M), { T, width, wide } = h;
  const ACC = ice ? '#7FD6FF' : '#FF8A57', BG = ice ? '#06101C' : '#0B0D1A', GREEN = '#4ADE80', RED = '#FB7185';
  const played = items.filter((i) => i.ok !== null), hit = played.filter((i) => i.ok).length;
  const list = [...items].sort((a, b) => (b.ok === true) - (a.ok === true) || (a.ok === null) - (b.ok === null)).slice(0, 14);
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="g1" cx=".9" cy="0" r=".95"><stop offset="0" stop-color="${ice ? '#38BDF8' : '#FF6B2C'}" stop-opacity=".30"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="1" r=".85"><stop offset="0" stop-color="#16A34A" stop-opacity=".18"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${BG}"/><rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>`];
  o.push(`<circle cx="62" cy="54" r="15" fill="${ACC}"/>`);
  o.push(T('PICK DU SOIR', 88, 34, 40, 'bsd', 800, 30, '#FFFFFF', { ls: 2 }));
  o.push(T(String(dateTxt || '').toUpperCase(), W - 46, 34, 40, 'bsd', 800, 24, '#AAB0CC', { ls: 1.6, anchor: 'end' }));
  o.push(T(`${league.toUpperCase()} · BILAN D'HIER`, 46, 82, 30, 'bsd', 800, 26, ACC, { ls: 4 }));
  // score
  const sc = `${hit}/${played.length}`;
  o.push(T(sc, 46, 104, 130, 'bsd', 900, 128, '#FFFFFF'));
  const sw = wide(sc, 128);
  o.push(T(words[0], 46 + sw + 22, 124, 44, 'bsd', 900, 40, '#FFFFFF'));
  o.push(T(words[1], 46 + sw + 22, 166, 44, 'bsd', 900, 40, GREEN));
  const bx = 46, by = 252, bw = W - 92;
  o.push(`<rect x="${bx}" y="${by}" width="${bw}" height="14" rx="7" fill="#FFFFFF" fill-opacity=".12"/>`);
  if (played.length) o.push(`<rect x="${bx}" y="${by}" width="${(bw * hit) / played.length}" height="14" rx="7" fill="${GREEN}"/>`);
  // lignes
  const few = list.length <= 5, tot = few && total && total.n > 0 ? total : null;
  const top = 296, avail = (tot ? 1010 : 1250) - top, rh = Math.min(few ? 160 : 92, Math.floor(avail / Math.max(list.length, 1)));
  const fs = Math.min(few ? 54 : 38, rh * 0.46);
  list.forEach((it, k) => {
    const y = top + k * rh, mid = y + rh / 2, col = it.ok === null ? '#8B93B5' : it.ok ? GREEN : RED;
    o.push(`<rect x="46" y="${y + 4}" width="${W - 92}" height="${rh - 8}" rx="${Math.min(18, rh / 3)}" fill="#FFFFFF" fill-opacity="${k % 2 ? 0.035 : 0.06}"/>`);
    const r = Math.min(20, rh * 0.26), cx = 46 + 22 + r;
    o.push(`<circle cx="${cx}" cy="${mid}" r="${r}" fill="${col}"/>`);
    if (it.ok === true) o.push(`<path d="M${cx - r * 0.45} ${mid} L${cx - r * 0.1} ${mid + r * 0.38} L${cx + r * 0.5} ${mid - r * 0.36}" fill="none" stroke="#0A0C16" stroke-width="${r * 0.28}" stroke-linecap="round" stroke-linejoin="round"/>`);
    else if (it.ok === false) o.push(`<path d="M${cx - r * 0.38} ${mid - r * 0.38} L${cx + r * 0.38} ${mid + r * 0.38} M${cx + r * 0.38} ${mid - r * 0.38} L${cx - r * 0.38} ${mid + r * 0.38}" stroke="#0A0C16" stroke-width="${r * 0.28}" stroke-linecap="round"/>`);
    else o.push(`<path d="M${cx - r * 0.4} ${mid} L${cx + r * 0.4} ${mid}" stroke="#0A0C16" stroke-width="${r * 0.28}" stroke-linecap="round"/>`);
    const nx = cx + r + 22, name = String(it.name).toUpperCase();
    let ns = fs; while (width(name, 'bsd', 900, ns) > 560 && ns > 18) ns -= 1;
    o.push(T(name, nx, mid - rh * 0.4, rh * 0.5, 'bsd', 900, ns, '#FFFFFF'));
    o.push(T(it.goal || (it.thr != null ? `Objectif ${it.thr}+ ${it.unit || ''}`.trim() : ''), nx, mid + rh * 0.04, rh * 0.36, 'bri', 600, Math.min(few ? 28 : 20, rh * 0.24), '#AAB0CC'));
    const res = it.ok === null ? 'N\'A PAS JOUÉ' : `${it.val} ${String(it.short || '').toUpperCase()}`;
    o.push(T(res, W - 72, y, rh, 'bsd', 900, it.ok === null ? fs * 0.7 : fs, col, { anchor: 'end' }));
  });
  if (tot) { // bloc « depuis le lancement » : la preuve de transparence, ratés compris
    const ty = 1040, frac = `${tot.ok}/${tot.n}`, fw = wide(frac, 96);
    o.push(`<rect x="46" y="${ty}" width="${W - 92}" height="200" rx="22" fill="#FFFFFF" fill-opacity=".05" stroke="#FFFFFF" stroke-opacity=".12"/>`);
    o.push(T(tot.label || 'DEPUIS LE LANCEMENT', 78, ty + 26, 30, 'bsd', 800, 24, ACC, { ls: 3 }));
    o.push(T(frac, 78, ty + 62, 110, 'bsd', 900, 96, '#FFFFFF'));
    if (tot.n >= 8) o.push(T(`${Math.round((tot.ok / tot.n) * 100)} %`, 78 + fw + 26, ty + 70, 100, 'bsd', 900, 72, GREEN));
    o.push(T('Toutes les lignes publiées,', W - 78, ty + 78, 34, 'bri', 600, 24, '#CFD8EA', { anchor: 'end' }));
    o.push(T('ratés compris.', W - 78, ty + 114, 34, 'bri', 600, 24, '#CFD8EA', { anchor: 'end' }));
  }
  if (items.length > list.length) o.push(T(`+ ${items.length - list.length} autres séries sur le site`, W / 2, 1238, 30, 'bri', 600, 20, '#AAB0CC', { anchor: 'middle' }));
  o.push(T('Stats informatives, pas un conseil de pari.', 46, 1290, 40, 'bri', 600, 21, '#AAB0CC', { op: 0.9 }));
  o.push(T(`${words[2]} · PICKDUSOIR.FR`, W - 46, 1290, 40, 'bsd', 800, 24, ACC, { anchor: 'end', ls: 1.2 }));
  o.push('</svg>');
  return o.join('\n');
}
// Bilan de la semaine : days = [{ label, marks: [true|false…] }] (une pastille par ligne), week et total = { ok, n }
export function buildWeekSvg(days, week, total, rangeTxt, M) {
  const h = helpers(M), { T, width, wide } = h, ACC = '#FF8A57', BG = '#0B0D1A', GREEN = '#4ADE80', RED = '#FB7185';
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
<radialGradient id="g1" cx=".9" cy="0" r=".95"><stop offset="0" stop-color="#FF6B2C" stop-opacity=".30"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0" cy="1" r=".85"><stop offset="0" stop-color="#16A34A" stop-opacity=".18"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${BG}"/><rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>`];
  o.push(`<circle cx="62" cy="54" r="15" fill="${ACC}"/>`);
  o.push(T('PICK DU SOIR', 88, 34, 40, 'bsd', 800, 30, '#FFFFFF', { ls: 2 }));
  o.push(T(String(rangeTxt || '').toUpperCase(), W - 46, 34, 40, 'bsd', 800, 24, '#AAB0CC', { ls: 1.6, anchor: 'end' }));
  o.push(T('BILAN DE LA SEMAINE', 46, 82, 30, 'bsd', 800, 26, ACC, { ls: 4 }));
  const sc = `${week.ok}/${week.n}`, sw = wide(sc, 128);
  o.push(T(sc, 46, 104, 130, 'bsd', 900, 128, '#FFFFFF'));
  o.push(T('LIGNES', 46 + sw + 22, 124, 44, 'bsd', 900, 40, '#FFFFFF'));
  o.push(T('RÉUSSIES', 46 + sw + 22, 166, 44, 'bsd', 900, 40, GREEN));
  if (week.n) o.push(T(`${Math.round((week.ok / week.n) * 100)} %`, W - 46, 112, 120, 'bsd', 900, 104, GREEN, { anchor: 'end' }));
  const bx = 46, by = 252, bw = W - 92;
  o.push(`<rect x="${bx}" y="${by}" width="${bw}" height="14" rx="7" fill="#FFFFFF" fill-opacity=".12"/>`);
  if (week.n) o.push(`<rect x="${bx}" y="${by}" width="${(bw * week.ok) / week.n}" height="14" rx="7" fill="${GREEN}"/>`);
  const top = 296, list = days.slice(0, 7), rh = Math.min(104, Math.floor((1010 - top) / Math.max(list.length, 1)));
  list.forEach((d, k) => {
    const y = top + k * rh, mid = y + rh / 2, ok = d.marks.filter(Boolean).length;
    o.push(`<rect x="46" y="${y + 4}" width="${W - 92}" height="${rh - 8}" rx="16" fill="#FFFFFF" fill-opacity="${k % 2 ? 0.035 : 0.06}"/>`);
    o.push(T(String(d.label).toUpperCase(), 74, y, rh, 'bsd', 900, Math.min(40, rh * 0.42), '#FFFFFF'));
    const r = Math.min(15, (470 / Math.max(d.marks.length, 1) - 8) / 2), x0 = 420;
    d.marks.forEach((m, i) => o.push(`<circle cx="${(x0 + r + i * (2 * r + 8)).toFixed(1)}" cy="${mid}" r="${r.toFixed(1)}" fill="${m ? GREEN : RED}"/>`));
    o.push(T(`${ok}/${d.marks.length}`, W - 74, y, rh, 'bsd', 900, Math.min(44, rh * 0.46), ok * 2 >= d.marks.length ? GREEN : RED, { anchor: 'end' }));
  });
  if (total && total.n > week.n) {
    const ty = 1040, frac = `${total.ok}/${total.n}`, fw = wide(frac, 96);
    o.push(`<rect x="46" y="${ty}" width="${W - 92}" height="200" rx="22" fill="#FFFFFF" fill-opacity=".05" stroke="#FFFFFF" stroke-opacity=".12"/>`);
    o.push(T('DEPUIS LE LANCEMENT', 78, ty + 26, 30, 'bsd', 800, 24, ACC, { ls: 3 }));
    o.push(T(frac, 78, ty + 62, 110, 'bsd', 900, 96, '#FFFFFF'));
    o.push(T(`${Math.round((total.ok / total.n) * 100)} %`, 78 + fw + 26, ty + 70, 100, 'bsd', 900, 72, GREEN));
    o.push(T('Toutes les lignes publiées,', W - 78, ty + 78, 34, 'bri', 600, 24, '#CFD8EA', { anchor: 'end' }));
    o.push(T('ratés compris.', W - 78, ty + 114, 34, 'bri', 600, 24, '#CFD8EA', { anchor: 'end' }));
  }
  o.push(T('Stats informatives, pas un conseil de pari.', 46, 1290, 40, 'bri', 600, 21, '#AAB0CC', { op: 0.9 }));
  o.push(T('TOUS LES RÉSULTATS · PICKDUSOIR.FR', W - 46, 1290, 40, 'bsd', 800, 24, ACC, { anchor: 'end', ls: 1.2 }));
  o.push('</svg>');
  return o.join('\n');
}
export async function renderWeek(days, week, total, rangeTxt, fetchBytes, wasmBytes) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const r = new Resvg(buildWeekSvg(days, week, total, rangeTxt, M), { fitTo: { mode: 'original' }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}
// Bilan du matin façon « tweet épinglé » (1er déc. 2026) : score de la nuit en grand, les 4 lignes, cumul public et grille des soirées.
// o = lignes de la nuit {name, ok, val, goal}, c = toutes les lignes suivies {day, ok}, D = date lisible
function buildBilanSvg(e,o,c,D,H1,H2){let X=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),T=(x,y,s,f,w,z,col,a="start")=>`<text x="${x}" y="${y}" font-family="${f}" font-weight="${w}" font-size="${z}" fill="${col}" text-anchor="${a}">${X(s)}</text>`,G="#4ADE80",Rd="#FF7A7A",S="#B8C4E6",k=o.filter(r=>r.ok).length,n=o.length,hc=n&&k/n>=.75?G:n&&k/n>=.5?"#FACC15":Rd,days=[...new Set(c.map(r=>r.day))].sort(),M=["janv.","f\u00e9vr.","mars","avr.","mai","juin","juil.","ao\u00fbt","sept.","oct.","nov.","d\u00e9c."],since=days[0]?`${+days[0].slice(8)} ${M[+days[0].slice(5,7)-1]}`:"",tk=c.filter(r=>r.ok).length,nights=days.slice(-20).map(d=>({d,r:c.filter(x=>x.day===d).sort((a,b)=>b.ok-a.ok)})),cw=Math.min(48,760/Math.max(nights.length,1)),sq=Math.min(22,cw-10),cut=s=>s.length>24?s.slice(0,23)+"\u2026":s,out=[];
out.push(`<rect width="1200" height="675" fill="#0D1020"/>`);
out.push(`<circle cx="79" cy="66" r="8" fill="#FF8A57"/>`+T(98,76,"PICK DU SOIR",H1,900,30,"#FFFFFF")+T(1128,76,`BILAN \u00b7 ${String(D||"").toUpperCase()}`,H1,900,24,S,"end"));
out.push(T(66,290,`${k}/${n}`,H1,900,190,hc)+T(72,336,"lignes justes cette nuit",H2,600,30,S));
o.slice(0,4).forEach((r,i)=>{let y=118+i*74,ic=r.ok?`<rect x="540" y="${y+15}" width="34" height="34" rx="8" fill="${G}"/><path d="M549 ${y+32} l7 7 l12 -14" stroke="#0D1020" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`:`<rect x="541.5" y="${y+16.5}" width="31" height="31" rx="7" fill="none" stroke="${Rd}" stroke-width="3"/><path d="M550 ${y+25} l14 14 M564 ${y+25} l-14 14" stroke="${Rd}" stroke-width="3.5" stroke-linecap="round"/>`;out.push(`<rect x="520" y="${y}" width="608" height="64" rx="14" fill="#161B33"/>`+ic+T(592,y+29,cut(r.name),H2,600,24,"#FFFFFF")+T(592,y+53,r.goal,H2,600,19,S)+T(1104,y+45,String(r.val),H1,900,36,r.ok?G:Rd,"end"))});
out.push(`<text x="72" y="470"><tspan font-family="${H1}" font-weight="900" font-size="44" fill="${G}">${tk}/${c.length}</tspan><tspan dx="14" font-family="${H2}" font-weight="600" font-size="24" fill="#FFFFFF">${X(`lignes justes depuis le ${since}, rat\u00e9s compris`)}</tspan></text>`);
nights.forEach((m,i)=>{let x=72+i*cw,last=i===nights.length-1;if(last)out.push(`<rect x="${x-4}" y="${494}" width="${cw-2}" height="${4*(sq+4)+30}" rx="8" fill="#FFFFFF" opacity=".08"/>`);m.r.forEach((r,j)=>{let y=500+(3-j)*(sq+4)+(4-Math.max(m.r.length,1))*0;out.push(r.ok?`<rect x="${x+(cw-10-sq)/2}" y="${y}" width="${sq}" height="${sq}" rx="5" fill="${G}"/>`:`<rect x="${x+(cw-10-sq)/2+1.25}" y="${y+1.25}" width="${sq-2.5}" height="${sq-2.5}" rx="4" fill="none" stroke="${Rd}" stroke-width="2.5"/>`)});out.push(T(x+(cw-10)/2,500+4*(sq+4)+16,String(+m.d.slice(8)),H2,600,15,last?"#FFFFFF":S,"middle"))});
out.push(T(72,652,"Lignes publi\u00e9es avant les matchs. Stats, pas un conseil de pari.",H2,600,16,"#8F9BC2"));
out.push(`<rect x="884" y="604" width="244" height="52" rx="26" fill="#FF8A57"/>`+T(1006,640,"PICKDUSOIR.FR",H1,900,28,"#0D1020","middle"));
return`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">${out.join("")}</svg>`}
export async function renderBilanPds(league, nuit, suivi, dateTxt) {
  const { buffers, M } = await loadRenderer(null, null);
  const r = new Resvg(buildBilanSvg(league, nuit, suivi, dateTxt, M.bsd900.family, M.bri600.family), { fitTo: { mode: 'original' }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}
export async function renderRecap(league, items, dateTxt, fetchBytes, wasmBytes, words, total) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const r = new Resvg(buildRecapSvg(league, items, dateTxt, M, words, total), { fitTo: { mode: 'original' }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}
// Texte du bilan : score, meilleures réussites, nombre de séries tombées (honnête)
export function recapTweet(league, items) {
  const ice = league === 'nhl', emoji = ice ? '🏒' : '🏀';
  const played = items.filter((i) => i.ok !== null), hits = played.filter((i) => i.ok), miss = played.length - hits.length;
  const legal = 'Stats informatives, pas un conseil de pari.', tags = ice ? '#TeamParieur #NHL' : '#TeamParieur #NBA';
  const outro = miss === 0 && played.length ? 'Sans faute 🔥' : 'Les séries du soir arrivent 👀';
  for (const n of [3, 2, 1, 0]) {
    const best = hits.slice(0, n).map((i) => `✅ ${i.name} : ${i.val} ${i.short}`).join('\n');
    const t = `${emoji} Bilan ${league.toUpperCase()} d'hier : ${hits.length}/${played.length} séries tenues\n\n${best}${best ? '\n' : ''}${miss ? `❌ ${miss} série${miss > 1 ? 's' : ''} tombée${miss > 1 ? 's' : ''}\n` : ''}\n${outro}\n${legal}\n${tags}`;
    if (xLen(t) <= 280) return t;
  }
  return `${emoji} Bilan ${league.toUpperCase()} d'hier : ${hits.length}/${played.length} séries tenues\n\n${legal}\n${tags}`;
}

// ---------- une seule carte (à télécharger pour répondre sous un tweet) ----------
export async function renderSingle(c, key, fetchBytes, wasmBytes) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const get = fetchBytes || (async (u) => { const x = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!x.ok) throw new Error(String(x.status)); return x.arrayBuffer(); });
  for (const u of [c.photo, c.photo2].filter(Boolean)) {
    try { const b = Buffer.from(await get(u)); if (b.length > 800) { c.photoData = 'data:image/png;base64,' + b.toString('base64'); break; } } catch {}
  }
  const ice = c.league === 'nhl', h = helpers(M), { T } = h, ACC = ice ? '#7FD6FF' : '#FF8A57', BG = ice ? '#06101C' : '#0B0D1A';
  const SW = 540, SH = 640;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}" viewBox="0 0 ${SW} ${SH}"><rect width="${SW}" height="${SH}" fill="${BG}"/>
<circle cx="34" cy="31" r="10" fill="${ACC}"/>${T('PICK DU SOIR', 52, 16, 30, 'bsd', 800, 22, '#FFFFFF', { ls: 1.5 })}${T('PICKDUSOIR.FR', SW - 20, 16, 30, 'bsd', 800, 18, ACC, { anchor: 'end', ls: 1.2 })}
${card(c, 0, 20, 56, 500, 525, h, ice, key)}
${T('Stats informatives, pas un conseil de pari.', SW / 2, 596, 30, 'bri', 600, 16, '#AAB0CC', { anchor: 'middle' })}</svg>`;
  const r = new Resvg(svg, { fitTo: { mode: 'zoom', value: 2 }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}

// ---------- sondage du soir : combien de points ? ----------
// Quatre tranches autour de la moyenne du joueur. c : { name, opp (« les Hawks »), when (« ce soir » ou « cette nuit »), avg (10 matchs), vals (points par match, du plus récent au plus ancien) }
export const pollRanges = (avg) => { const b = Math.max(5, 5 * Math.round((avg - 5) / 5)); return [b, b + 5, b + 10]; };
export const rangeText = ([a, b, c], v) => (v < a ? `Moins de ${a}` : v < b ? `${a} à ${b - 1}` : v < c ? `${b} à ${c - 1}` : `${c} et plus`);
export function pollTweet(c) {
  const [a, b, d] = pollRanges(c.avg), run = c.vals.findIndex((v) => v < a); // -1 : jamais sous a dans tout ce qu'on a en base, donc série de longueur inconnue
  const fact = run >= 8 ? `Il n'est plus passé sous les ${a} points depuis ${run} matchs.` : `Il tourne à ${num1(c.avg)} points sur ses 10 derniers matchs.`;
  return { text: `${c.name}${flag(c.name)} contre ${c.opp} ${c.when || 'ce soir'} : combien de points ?\n\n${fact}\n\nRéponse demain matin.`, options: [a - 1, a, b, d].map((v) => rangeText([a, b, d], v)), ranges: [a, b, d] };
}
// Réponse du lendemain. votes : [{ label, votes }] relevés sur X, ou null. val null : le joueur n'a pas joué, ou le match a été reporté
export function pollAnswerTweet({ name, val, ranges, votes, when = 'hier soir', reporte = false }) {
  if (val == null) return reporte ? `Sondage annulé : le match ${de(name)}${flag(name)} est reporté.` : `Sondage annulé : ${name}${flag(name)} n'a finalement pas joué ${when}.`;
  const good = rangeText(ranges, val), all = (votes || []).reduce((x, o) => x + o.votes, 0), hit = (votes || []).find((o) => o.label === good)?.votes || 0;
  const said = all < 5 ? '' : hit ? ` ${Math.round((hit / all) * 100)} % d'entre vous l'avaient dit.` : " Personne ne l'avait dit.";
  return `Réponse : ${val} point${val >= 2 ? 's' : ''} pour ${name}${flag(name)} ${when}.\n\nIl fallait choisir « ${good} ».${said}`;
}
