// Images et textes des tweets : 1080 x 1350, dessinées en SVG puis rendues en PNG (resvg), + sélection des séries.
import { Resvg } from '@resvg/resvg-wasm';
import { loadRenderer, xe, C, logo } from './xpost.js';

const W = 1080, H = 1350, P = 46;
const NHL_TAGS = {
  ANA: '#FlyTogether', BOS: '#NHLBruins', BUF: '#Sabrehood', CGY: '#Flames', CAR: '#CarolinaCulture', CHI: '#Blackhawks', COL: '#GoAvsGo', CBJ: '#CBJ',
  DAL: '#TexasHockey', DET: '#LGRW', EDM: '#LetsGoOilers', FLA: '#TimeToHunt', LAK: '#GoKingsGo', MIN: '#MNWild', MTL: '#GoHabsGo', NSH: '#Smashville',
  NJD: '#NJDevils', NYI: '#Isles', NYR: '#NYR', OTT: '#GoSensGo', PHI: '#LetsGoFlyers', PIT: '#LetsGoPens', SJS: '#TheFutureIsTeal', SEA: '#SeaKraken',
  STL: '#STLBlues', TBL: '#GoBolts', TOR: '#LeafsForever', UTA: '#TusksUp', VAN: '#Canucks', VGK: '#VegasBorn', WSH: '#ALLCAPS', WPG: '#GoJetsGo',
};
// Les plus utilisés par les fans, sans ceux qui parlent d'autre chose (#Spurs : Tottenham, #Jazz : la musique)
const NBA_TAGS = {
  ATL: '#AtlantaHawks', BOS: '#Celtics', BKN: '#BrooklynNets', CHA: '#Hornets', CHI: '#ChicagoBulls', CLE: '#Cavs', DAL: '#Mavs', DEN: '#Nuggets', DET: '#Pistons', GSW: '#Warriors',
  HOU: '#Rockets', IND: '#Pacers', LAC: '#Clippers', LAL: '#Lakers', MEM: '#Grizzlies', MIA: '#MiamiHeat', MIL: '#Bucks', MIN: '#Timberwolves', NOP: '#Pelicans', NYK: '#Knicks',
  OKC: '#OKCThunder', ORL: '#OrlandoMagic', PHI: '#Sixers', PHX: '#Suns', POR: '#TrailBlazers', SAC: '#SacramentoKings', SAS: '#GoSpursGo', TOR: '#Raptors', UTA: '#UtahJazz', WAS: '#Wizards',
};
const ascii = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '');
const lastName = (n) => { const p = String(n).trim().split(/\s+/); return p.length > 1 ? p.slice(1).join('') : p[0]; };
export const playerTag = (name) => '#' + ascii(lastName(name));
export const nhlTeamTag = (t) => NHL_TAGS[t] || '';
export const nbaTags = (team) => ['#NBA', NBA_TAGS[team]].filter(Boolean).join(' '); // tweets sur un joueur : la ligue et son équipe
const TAGS_LIGNES = '#NBA #TeamParieur';

// ---------- outils de dessin, partagés avec lib/xfans.js ----------
export function helpers(M) {
  const fk = (f, w) => (f === 'bsd' ? (w >= 900 ? 'bsd900' : 'bsd800') : w >= 700 ? 'bri800' : 'bri600');
  const met = (f, w) => (f === 'bsd' ? [w >= 900 ? M.bsd900 : M.bsd800, M.bsd900x] : w >= 700 ? [M.bri800, M.bri800x] : [M.bri600, M.bri800x]);
  const width = (txt, f, w, size, ls = 0) => { const [a, b] = met(f, w); let x = 0; for (const ch of String(txt)) { const cp = ch.codePointAt(0); x += ((a.adv(cp) ?? b.adv(cp) ?? 0.5) * size) + ls; } return x; };
  // Texte posé dans une boîte (haut, hauteur de ligne), comme en CSS. o : { anchor, ls, op, stroke, sw }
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
  // Plus grande taille, jusqu'à size, qui tient dans la largeur max
  const fit = (txt, max, size, min, f = 'bsd', w = 900) => { while (size > min && width(txt, f, w, size) > max) size -= 1; return size; };
  return { width, T, fit };
}
export const prenomNom = (n) => { const p = String(n).trim().split(/\s+/); return p.length > 1 ? [p[0], p.slice(1).join(' ')] : ['', p[0]]; };
const maj = (t) => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
const num1 = (x) => String((Math.sign(x) * Math.round(Math.abs(x) * 10 + 1e-9)) / 10).replace('.', ','); // même arrondi que fr1 du site : 3,65 donne 3,7
// Triangle du sens d'une ligne : vers le haut pour Plus, vers le bas pour Moins
const triangle = (x, y, t, moins, col) => `<path d="M${x} ${y + (moins ? 0 : t * 0.88)}h${t}l${-t / 2} ${(moins ? 1 : -1) * t * 0.88}z" fill="${col}"/>`;
// Résultat d'une ligne : carré plein coché, carré en contour barré, carré pointillé si elle n'a pas été jouée (mêmes formes que sur le site)
const trace = (d, col, w = 2.2) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const etat = (x, y, t, ok) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(t / 20).toFixed(3)})">${ok ? `<rect width="20" height="20" rx="5" fill="${C.ok}"/>${trace('M5.5 10.5l3 3 6-7', C.nuit, 2.4)}`
  : ok === false ? `<rect x="1" y="1" width="18" height="18" rx="4" fill="none" stroke="${C.ko}" stroke-width="2"/>${trace('M6.5 6.5l7 7M13.5 6.5l-7 7', C.ko)}`
  : `<rect x="1" y="1" width="18" height="18" rx="4" fill="none" stroke="${C.gris}" stroke-width="1.6" stroke-dasharray="3 2.4"/>${trace('M6.5 10h7', C.gris, 2)}`}</g>`;

// Mention au bas des images. Les conditions de NBA.com (article 9) demandent de citer la source partout où ses statistiques sont montrées.
const mention = (lg, estime) => `18+ · Stats : ${lg === 'nhl' ? 'NHL' : 'NBA'}.com${estime ? ', estimations maison' : ''}. Pas un conseil de pari.`;
// Le cadre de toutes les images : logo, date, surtitre, titre, mention et adresse. Le contenu se place entre y = 236 et y = 1270.
export function cadre({ T, fit }, { date, sur, titre, note }) {
  return [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.nuit}"/>`, logo(P, 34, 42),
    T('Pick du Soir', P + 54, 33, 44, 'bsd', 800, 38, C.encre), T(maj(date), W - P, 33, 44, 'bri', 600, 26, C.gris, { anchor: 'end' }),
    T(sur, P, 98, 36, 'bsd', 800, 32, C.marque), T(titre, P - 2, 132, 92, 'bsd', 900, fit(titre, W - 2 * P, 92, 50), C.encre),
    T(note, P, 1286, 40, 'bri', 600, 22, C.gris), T('pickdusoir.fr', W - P, 1286, 40, 'bsd', 800, 32, C.marque, { anchor: 'end' })];
}
export async function toPng(build, fetchBytes, wasmBytes, zoom = 1) {
  const { buffers, M } = await loadRenderer(fetchBytes, wasmBytes);
  const r = new Resvg(build(M), { fitTo: { mode: 'zoom', value: zoom }, font: { fontBuffers: buffers, loadSystemFonts: false, defaultFontFamily: M.bri600.family } });
  const png = r.render().asPng(); r.free?.();
  return png;
}
const charge = async (u) => { const x = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!x.ok) throw new Error(String(x.status)); return x.arrayBuffer(); };
// Première photo trouvée parmi ces adresses, prête pour le SVG ; null si aucune : l'image reste complète sans elle
export async function photo(urls, get = charge) {
  for (const u of urls.filter(Boolean)) { try { const b = Buffer.from(await get(u)); if (b.length > 800) return 'data:image/png;base64,' + b.toString('base64'); } catch {} }
  return null;
}

// ---------- lignes et séries : une carte par joueur ----------
// c = { name, c1 (fond d'équipe), league, team, match (« chez les Nets · 1h00 »), line (« Plus de 24,5 points »), thr, side, prob, proj, avg, l10, n10, hist (du plus ancien au plus récent), photoData }
// Une ligne a un sens (side) et une chance estimée (prob) ; une série (« 20+ points ») se lit comme un Plus : 8 matchs sur 10.
function card(c, i, x, y, cw, ch, { T, width, fit }) {
  const moins = c.side === 'moins', ton = moins ? C.moins : C.plus, ph = ch - 258, m = 20, o = [];
  const atteint = (v) => (moins ? v < c.thr : v >= c.thr), hist = Array.isArray(c.hist) ? c.hist.slice(-10) : [];
  o.push(`<g transform="translate(${x} ${y})"><defs><clipPath id="k${i}"><rect width="${cw}" height="${ch}" rx="24"/></clipPath>
<linearGradient id="g${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.nuit}" stop-opacity=".6"/><stop offset=".62" stop-color="${C.nuit}" stop-opacity="0"/></linearGradient>
<linearGradient id="b${i}" x1="0" y1="0" x2="0" y2="1"><stop offset=".52" stop-color="${C.carte}" stop-opacity="0"/><stop offset="1" stop-color="${C.carte}"/></linearGradient></defs>
<g clip-path="url(#k${i})"><rect width="${cw}" height="${ch}" fill="${C.carte}"/><rect width="${cw}" height="${ph}" fill="${c.c1 || '#3A4170'}"/>`);
  o.push(T(String(c.team || ''), cw - 10, 0, 200, 'bsd', 900, 210, C.encre, { anchor: 'end', op: 0.1 }));
  if (c.photoData) { // NBA : 1040 x 760, buste en bas ; NHL : portrait carré, agrandi pour que la tête compte autant
    const nhl = c.league === 'nhl', ih = ph * (nhl ? 1.2 : 0.98), iw = nhl ? ih : ih * 1.37;
    o.push(`<image x="${(cw * 0.66 - iw / 2).toFixed(1)}" y="${(nhl ? ph * 0.42 - ih * 0.4 : ph - ih).toFixed(1)}" width="${iw.toFixed(1)}" height="${ih.toFixed(1)}" preserveAspectRatio="xMidYMax meet" href="${c.photoData}"/>`);
  }
  o.push(`<rect width="${cw}" height="${ph}" fill="url(#g${i})"/><rect width="${cw}" height="${ph + 1}" fill="url(#b${i})"/></g>`);
  const [gros, petit] = c.prob != null ? [`${Math.round(c.prob * 100)} %`, 'estimé'] : [`${c.l10}/${c.n10}`, 'derniers matchs'];
  o.push(T(gros, m, 14, 62, 'bsd', 900, 66, C.encre), T(petit, m + 2, 80, 26, 'bri', 600, 21, C.encre));
  const [prenom, nom] = prenomNom(c.name);
  o.push(T(prenom, m + 1, ph - 86, 28, 'bri', 600, 24, C.encre), T(nom, m, ph - 58, 58, 'bsd', 900, fit(nom, cw - 2 * m, 58, 28), C.encre));
  const ly = ph + 10, ts = fit(String(c.line), cw - 32 - 66, 36, 20);
  o.push(`<rect x="16" y="${ly}" width="${cw - 32}" height="56" rx="12" fill="${ton}"/>`, triangle(34, ly + 19, 20, moins, C.nuit), T(String(c.line), 66, ly, 55, 'bsd', 900, ts, C.nuit));
  const match = c.match || `${c.home ? 'contre' : 'chez'} ${c.opp} · ${c.hour}`;
  o.push(T(match, m, ly + 64, 28, 'bri', 600, fit(match, cw - 2 * m, 21, 16, 'bri', 600), C.gris));
  // ses 10 derniers matchs face à la ligne (pointillés)
  const base = ly + 206, gw = cw - 2 * m, gap = 7;
  if (hist.length >= 5 && c.thr != null) {
    const n = hist.length, bw = (gw - gap * (n - 1)) / n, haut = 74, max = Math.max(c.thr * (c.thr <= 2 ? 2.2 : 1.5), ...hist, 1), ht = (v) => Math.max(3, (v / max) * haut), ty = base - ht(c.thr);
    hist.forEach((v, k) => o.push(`<rect x="${(m + k * (bw + gap)).toFixed(1)}" y="${(base - ht(v)).toFixed(1)}" width="${bw.toFixed(1)}" height="${ht(v).toFixed(1)}" rx="3" fill="${atteint(v) ? ton : C.trait}"/>`));
    o.push(`<path d="M${m - 6} ${ty.toFixed(1)}H${m + gw + 6}" stroke="${C.encre}" stroke-width="2" stroke-dasharray="6 5"/>`);
    hist.forEach((v, k) => o.push(T(String(v), m + k * (bw + gap) + bw / 2, base - ht(v) - 25, 24, 'bsd', 800, 22, C.encre, { anchor: 'middle', stroke: C.carte, sw: 6 })));
  }
  const bilan = [c.avg != null && `Moy. ${num1(c.avg)}`, c.proj != null && `Projection ${num1(c.proj)}`, `${c.l10}/${c.n10} ${moins ? 'en dessous' : 'au-dessus'}`].filter(Boolean).join('  ·  ');
  o.push(T(bilan, m, base + 9, 28, 'bri', 600, fit(bilan, cw - 2 * m, 20, 15, 'bri', 600), C.gris), '</g>');
  return o.join('\n');
}

// Quatrième case quand il n'y a que trois cartes
const caseVide = (x, y, cw, ch, lignes, { T }) => `<g transform="translate(${x} ${y})"><rect x="2" y="2" width="${cw - 4}" height="${ch - 4}" rx="22" fill="none" stroke="${C.piste}" stroke-width="3" stroke-dasharray="12 10"/>
${T(lignes ? 'Toutes les lignes' : 'Toutes les séries', cw / 2, ch / 2 - 96, 64, 'bsd', 900, 58, C.encre, { anchor: 'middle' })}${T('et tous les résultats, sans exception', cw / 2, ch / 2 - 26, 34, 'bri', 600, 23, C.gris, { anchor: 'middle' })}
${logo(cw / 2 - 118, ch / 2 + 38, 48)}${T('pickdusoir.fr', cw / 2 - 58, ch / 2 + 34, 56, 'bsd', 800, 46, C.marque)}</g>`;

// set = { league, title, dateTxt, cards, bilan: { ok, n, depuis } (lignes jugées depuis le lancement, facultatif) }
export function buildCardsSvg(set, M) {
  const h = helpers(M), { T } = h, lignes = !!set.cards[0]?.side, b = set.bilan;
  const o = cadre(h, { date: set.dateTxt, sur: `${set.league.toUpperCase()} · ce soir`, titre: set.title, note: mention(set.league, set.cards.some((c) => c.prob != null)) });
  if (b?.n >= 20) o.push(T(`${b.ok}/${b.n}`, W - P, 112, 70, 'bsd', 900, 66, C.encre, { anchor: 'end' }), T(`lignes justes depuis le ${b.depuis}`, W - P, 184, 30, 'bri', 600, 23, C.gris, { anchor: 'end' }));
  const gx = 20, cw = (W - 2 * P - gx) / 2, y0 = 240, ch = 506, pos = (i) => [P + (i % 2) * (cw + gx), y0 + Math.floor(i / 2) * (ch + gx)];
  set.cards.slice(0, 4).forEach((c, i) => o.push(card(c, i, ...pos(i), cw, ch, h)));
  if (set.cards.length === 3) o.push(caseVide(...pos(3), cw, ch, lignes, h));
  return o.join('\n') + '</svg>';
}
export async function renderCards(set, fetchBytes, wasmBytes) {
  await Promise.all(set.cards.map(async (c) => { c.photoData = await photo([c.photo, c.photo2], fetchBytes); }));
  return toPng((M) => buildCardsSvg(set, M), fetchBytes, wasmBytes);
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

// Lignes écrites en toutes lettres dans les tweets (le site garde ses libellés, lib/lignes.js). Versions 2 et 3 : de plus en plus courtes, si le tweet dépasse 280 caractères.
const STAT_TWEET = { pts: ['points'], reb: ['rebonds'], ast: ['passes'], tpm: ['paniers à 3 pts'], pra: ['points + rebonds + passes', 'pts + rebonds + passes', 'pts + reb + passes'], pr: ['points + rebonds', 'pts + rebonds', 'pts + reb'], pa: ['points + passes', 'pts + passes'], ra: ['rebonds + passes', 'rebonds + passes', 'reb + passes'], sog: ['tirs cadrés'] };
const lineTweet = (r, short = 0) => { const w = STAT_TWEET[r.stat] || [r.stat]; return `${r.side === 'moins' ? 'moins' : 'plus'} de ${num1(Number(r.thr))} ${w[Math.min(short, w.length - 1)]}`; };

// Tweet des lignes du soir. rows = settled() (suivi public), today = jour US du tweet.
// Accroche : un jour sur deux le score complet depuis le lancement, l'autre jour une question. La phrase change à chaque fois.
// Ton (demande de MATT, 26 déc. 2026) : toujours positif. On ne dit jamais qu'une ligne va manquer ou a manqué ; le score, lui, reste vrai et complet.
export function algoTweet(set, rows = [], today = null) {
  const ice = set.league === 'nhl', cards = set.cards.slice(0, 4), n = cards.length, legal = 'Stats, pas un conseil de pari.';
  const mine = (Array.isArray(rows) ? rows : []).filter((r) => r.league === set.league && r.side), all = mine.length, ok = mine.filter((r) => r.ok).length;
  const k = today ? dayNum(today) : 0, turn = Math.floor(k / 2) % 3;
  let heads, tiny = 'Ta préférée ce soir ?'; // de la plus longue à la plus courte ; tiny en dernier recours, pour garder les noms complets
  if (all >= 20 && k % 2 === 0) {
    const since = `depuis le ${jour(mine.map((r) => r.day).sort()[0])}`, full = `${ok} lignes justes sur ${all} ${since}.`;
    tiny = `${ok} justes sur ${all} ${since}.`;
    heads = [[full], [`D${since.slice(1)} : ${ok} lignes justes sur ${all}.`], ['Les lignes du soir, vérifiées demain matin :', full]][turn];
  } else heads = [[`Tu es d'accord avec ces ${n} lignes ?`, tiny], ['Ta ligne préférée ce soir ?', tiny], ['Quelle ligne te surprend le plus ce soir ?', tiny]][turn];
  const last = (x) => String(x).trim().split(/\s+/).slice(1).join(' ') || x, tags = ice ? '#NHL #TeamParieur' : TAGS_LIGNES;
  // S'il faut couper des prénoms, on commence par les noms les plus longs : « Caldwell-Pope » se comprend seul, « Thompson » non.
  const order = cards.map((c, i) => i).sort((a, b) => cards[b].name.length - cards[a].name.length);
  for (let cut = 0; cut <= n; cut++) for (const short of [0, 1, 2]) for (const head of short === 2 ? [...heads, tiny] : heads) {
    const t = `${head}\n\n${cards.map((c, i) => `${order.indexOf(i) < cut ? last(c.name) : c.name}${flag(c.name)} : ${lineTweet(c, short)}`).join('\n')}\n\n${legal} ${tags}`;
    if (xLen(t) <= 280) return t;
  }
  return `${heads[heads.length - 1]}\n\n${legal} ${tags}`; // le détail est dans l'image
}

// Résultats de la veille, chaque matin. lignes = toutes celles publiées ce soir-là : { name, side, thr, stat, val, ok }, ou { name, motif } pour une ligne qui ne compte pas (joueur absent).
// Le score du soir et le total depuis le lancement ouvrent toujours le tweet : X replie la fin sur téléphone. Aucune ligne n'est cachée ; les réussites viennent d'abord, comme sur l'image.
const auSingulier = (w) => w.replace(/^(point|rebond|passe|panier|tir)s(?! \+)/, '$1').replace('cadrés', 'cadré');
export function resultsTweet(lignes, total, since) {
  const rang = (r) => (r.motif ? 2 : r.ok ? 0 : 1), rows = [...lignes].sort((a, b) => rang(a) - rang(b)), played = rows.filter((r) => !r.motif), ok = played.filter((r) => r.ok).length, fire = ok === played.length && ok > 1 ? ' 🔥' : '';
  const head = `Résultats d'hier : ${ok}/${played.length}${fire}\nDepuis le ${jour(since)} : ${total.ok}/${total.n}.`;
  const what = (r, short) => { const w = STAT_TWEET[r.stat] || [r.stat], t = w[Math.min(short, w.length - 1)]; return r.val >= 2 ? t : auSingulier(t); };
  const order = rows.map((r, i) => i).sort((a, b) => rows[b].name.length - rows[a].name.length), last = (x) => String(x).trim().split(/\s+/).slice(1).join(' ') || x;
  for (let cut = 0; cut <= rows.length; cut++) for (const short of [0, 1, 2]) {
    const list = rows.map((r, i) => { const who = `${order.indexOf(i) < cut ? last(r.name) : r.name}${flag(r.name)}`; return r.motif ? `➖ ${who} ${r.motif}` : `${r.ok ? '✅' : '❌'} ${who} : ${r.val} ${what(r, short)} (${r.side} de ${num1(Number(r.thr))})`; });
    const t = `${head}\n\n${list.join('\n')}\n\n${TAGS_LIGNES}`;
    if (xLen(t) <= 280) return t;
  }
  return `${head}\n\n${TAGS_LIGNES}`; // le détail est dans l'image
}

export const semaineTxt = (from, to) => `du ${from.slice(0, 7) === to.slice(0, 7) ? jour(from).split(' ')[0] : jour(from)} au ${jour(to)}`; // « du 21 au 27 décembre », « du 28 décembre au 3 janvier »
// Bilan de la semaine : le score, puis la plus belle ligne (de préférence un joueur largement au-dessus : un « moins de » très net cache souvent une blessure). rows = lignes de la semaine (settled), total = { ok, n } depuis le lancement
export function weekTweet(rows, week, total, from, to, since) {
  const gap = (r) => Math.abs(r.val - Number(r.thr)) / Math.sqrt(Number(r.thr)), best = rows.filter((r) => r.ok).sort((a, b) => (b.side === 'plus') - (a.side === 'plus') || gap(b) - gap(a))[0];
  const head = `${maj(semaineTxt(from, to))} : ${week.ok} lignes justes sur ${week.n}.`, top = best ? `La plus belle : ${best.name}${flag(best.name)}, annoncé à ${lineTweet(best)}. Il a fini à ${best.val}.` : '';
  const all = `Depuis le ${jour(since)} : ${total.ok} sur ${total.n}.`, rule = 'Chaque ligne est publiée avant le match, puis vérifiée.';
  for (const parts of [[head, top, `${all} ${rule}`, TAGS_LIGNES], [head, top, all, TAGS_LIGNES]]) { const t = parts.filter(Boolean).join('\n\n'); if (xLen(t) <= 280) return t; }
  return `${head}\n\n${all}\n\n${TAGS_LIGNES}`;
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

// ---------- bilans en image ----------
// Score en grand, part de réussite et barre
function score(o, { T, width }, ok, n, mots) {
  const sc = `${ok}/${n}`, sw = width(sc, 'bsd', 900, 132);
  o.push(T(sc, P - 2, 236, 130, 'bsd', 900, 132, C.encre), T(mots[0], P + sw + 22, 252, 50, 'bsd', 900, 48, C.encre), T(mots[1], P + sw + 22, 300, 50, 'bsd', 900, 48, C.encre));
  if (n) o.push(T(`${Math.round((ok / n) * 100)} %`, W - P, 236, 130, 'bsd', 900, 104, C.encre, { anchor: 'end' }), `<rect x="${P}" y="390" width="${W - 2 * P}" height="12" rx="6" fill="${C.piste}"/>`, ok ? `<rect x="${P}" y="390" width="${(((W - 2 * P) * ok) / n).toFixed(1)}" height="12" rx="6" fill="${C.ok}"/>` : '');
}
// Le total depuis le lancement
function depuisLeDebut(o, { T, width }, y, { ok, n }) {
  const t = `${ok}/${n}`, tw = width(t, 'bsd', 900, 84);
  o.push(`<rect x="${P}" y="${y}" width="${W - 2 * P}" height="150" rx="20" fill="${C.carte}"/>`, T(t, P + 28, y + 24, 100, 'bsd', 900, 84, C.encre),
    T('Depuis le lancement', P + 28 + tw + 28, y + 34, 40, 'bri', 600, 28, C.encre), T('Toutes les lignes jouées, sans exception', P + 28 + tw + 28, y + 76, 36, 'bri', 600, 23, C.gris));
  if (n >= 8) o.push(T(`${Math.round((ok / n) * 100)} %`, W - P - 28, y + 24, 100, 'bsd', 900, 64, C.encre, { anchor: 'end' }));
}
// items = [{ name, ok (true|false|null), val, short, goal ou thr + unit, motif (si ok est null) }] ; mots = légende du score ; total (facultatif) = { ok, n } depuis le lancement
export function buildRecapSvg(league, items, dateTxt, M, mots = ['séries', 'tenues'], total = null) {
  const h = helpers(M), { T, fit } = h, played = items.filter((i) => i.ok !== null);
  const list = [...items].sort((a, b) => (b.ok === true) - (a.ok === true) || (a.ok === null) - (b.ok === null)).slice(0, 12);
  const o = cadre(h, { date: dateTxt, sur: league.toUpperCase(), titre: 'Les résultats d\'hier', note: mention(league) });
  score(o, h, played.filter((i) => i.ok).length, played.length, mots);
  const tot = list.length <= 6 && total?.n ? total : null, top = 426, rh = Math.min(tot ? 160 : 170, Math.floor(((tot ? 1092 : 1262) - top) / Math.max(list.length, 1)));
  list.forEach((it, k) => {
    const y = top + k * rh, t = Math.min(46, rh * 0.5), res = it.ok === null ? it.motif || 'n\'a pas joué' : `${it.val} ${it.short || ''}`.trim(), rs = it.ok === null ? 26 : Math.min(48, rh * 0.5);
    o.push(`<rect x="${P}" y="${y}" width="${W - 2 * P}" height="${rh - 10}" rx="16" fill="${C.carte}"/>`, etat(P + 24, y + (rh - 10 - t) / 2, t, it.ok));
    o.push(T(it.name, P + 92, y + (rh - 10) * 0.1, (rh - 10) * 0.48, 'bsd', 900, fit(it.name, 560, Math.min(46, rh * 0.44), 20), C.encre));
    o.push(T(it.goal || (it.thr != null ? `Objectif ${it.thr}+ ${it.unit || ''}`.trim() : ''), P + 92, y + (rh - 10) * 0.56, (rh - 10) * 0.34, 'bri', 600, Math.min(25, rh * 0.24), C.gris));
    o.push(T(res, W - P - 28, y, rh - 10, 'bsd', 900, rs, it.ok === null ? C.gris : C.encre, { anchor: 'end' }));
  });
  if (tot) depuisLeDebut(o, h, 1112, tot);
  if (items.length > list.length) o.push(T(`et ${items.length - list.length} de plus sur le site`, W / 2, 1258, 28, 'bri', 600, 20, C.gris, { anchor: 'middle' }));
  return o.join('\n') + '</svg>';
}
// Bilan de la semaine : days = [{ label, marks: [true|false…] }] (un carré par ligne), week et total = { ok, n }
export function buildWeekSvg(days, week, total, rangeTxt, M) {
  const h = helpers(M), { T } = h, list = days.slice(0, 7), plus = total && total.n > week.n;
  const o = cadre(h, { date: rangeTxt, sur: 'NBA · lignes du soir', titre: 'Le bilan de la semaine', note: mention('nba') });
  score(o, h, week.ok, week.n, ['lignes', 'justes']);
  const top = 426, rh = Math.min(168, Math.floor(((plus ? 1100 : 1262) - top) / Math.max(list.length, 1)));
  list.forEach((d, k) => {
    const y = top + k * rh, t = Math.min(50, rh * 0.52, 440 / Math.max(d.marks.length, 1) - 12), ok = d.marks.filter(Boolean).length;
    o.push(`<rect x="${P}" y="${y}" width="${W - 2 * P}" height="${rh - 10}" rx="16" fill="${C.carte}"/>`, T(maj(d.label), P + 28, y, rh - 10, 'bsd', 900, 42, C.encre));
    [...d.marks].sort((a, b) => b - a).forEach((m, i) => o.push(etat(400 + i * (t + 12), y + (rh - 10 - t) / 2, t, m)));
    o.push(T(`${ok}/${d.marks.length}`, W - P - 28, y, rh - 10, 'bsd', 900, 46, C.encre, { anchor: 'end' }));
  });
  if (plus) depuisLeDebut(o, h, 1112, total);
  return o.join('\n') + '</svg>';
}
export const renderWeek = (days, week, total, rangeTxt, fetchBytes, wasmBytes) => toPng((M) => buildWeekSvg(days, week, total, rangeTxt, M), fetchBytes, wasmBytes);
export const renderRecap = (league, items, dateTxt, mots, total, fetchBytes, wasmBytes) => toPng((M) => buildRecapSvg(league, items, dateTxt, M, mots, total), fetchBytes, wasmBytes);
// Texte du bilan : le score et les meilleures réussites
export function recapTweet(league, items) {
  const ice = league === 'nhl', emoji = ice ? '🏒' : '🏀';
  const played = items.filter((i) => i.ok !== null), hits = played.filter((i) => i.ok), miss = played.length - hits.length;
  const legal = 'Stats informatives, pas un conseil de pari.', tags = ice ? '#TeamParieur #NHL' : '#TeamParieur #NBA';
  const outro = miss === 0 && played.length ? 'Sans faute 🔥' : 'Les séries du soir arrivent 👀';
  for (const n of [3, 2, 1, 0]) {
    const best = hits.slice(0, n).map((i) => `✅ ${i.name} : ${i.val} ${i.short}`).join('\n');
    const t = `${emoji} Bilan ${league.toUpperCase()} d'hier : ${hits.length}/${played.length} séries tenues\n\n${best}${best ? '\n\n' : ''}${outro}\n${legal}\n${tags}`;
    if (xLen(t) <= 280) return t;
  }
  return `${emoji} Bilan ${league.toUpperCase()} d'hier : ${hits.length}/${played.length} séries tenues\n\n${legal}\n${tags}`;
}

// ---------- une seule carte (à télécharger pour répondre sous un tweet) ----------
export async function renderSingle(c, fetchBytes, wasmBytes) {
  c.photoData = await photo([c.photo, c.photo2], fetchBytes);
  return toPng((M) => {
    const h = helpers(M), { T } = h;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="640" viewBox="0 0 540 640"><rect width="540" height="640" fill="${C.nuit}"/>${logo(24, 18, 28)}${T('Pick du Soir', 60, 17, 30, 'bsd', 800, 25, C.encre)}${T('pickdusoir.fr', 516, 17, 30, 'bsd', 800, 22, C.marque, { anchor: 'end' })}
${card(c, 0, 24, 62, 492, 520, h)}${T(mention(c.league), 270, 594, 30, 'bri', 600, 17, C.gris, { anchor: 'middle' })}</svg>`;
  }, fetchBytes, wasmBytes, 2);
}

// ---------- sondage du soir : combien de points ? ----------
// Quatre tranches autour de la moyenne du joueur. c : { name, team (SAS), opp (« les Hawks »), when (« ce soir » ou « cette nuit »), avg (10 matchs), vals (points par match, du plus récent au plus ancien) }
export const pollRanges = (avg) => { const b = Math.max(5, 5 * Math.round((avg - 5) / 5)); return [b, b + 5, b + 10]; };
export const rangeText = ([a, b, c], v) => (v < a ? `Moins de ${a}` : v < b ? `${a} à ${b - 1}` : v < c ? `${b} à ${c - 1}` : `${c} et plus`);
export function pollTweet(c) {
  const [a, b, d] = pollRanges(c.avg), run = c.vals.findIndex((v) => v < a); // -1 : jamais sous a dans tout ce qu'on a en base, donc série de longueur inconnue
  const fact = run >= 8 ? `Il reste sur ${run} matchs de suite à ${a} points ou plus.` : `Il tourne à ${num1(c.avg)} points sur ses 10 derniers matchs.`;
  return { text: `${c.name}${flag(c.name)} contre ${c.opp} ${c.when || 'ce soir'} : combien de points ?\n\n${fact}\n\nRéponse demain matin. ${nbaTags(c.team)}`, options: [a - 1, a, b, d].map((v) => rangeText([a, b, d], v)), ranges: [a, b, d] };
}
// Réponse du lendemain. votes : [{ label, votes }] relevés sur X, ou null. val null : le joueur n'a pas joué, ou le match a été reporté
export function pollAnswerTweet({ name, team, val, ranges, votes, when = 'hier soir', reporte = false }) {
  const tags = nbaTags(team);
  if (val == null) return `${reporte ? `Le match ${de(name)}${flag(name)} est reporté.` : `${name}${flag(name)} n'a finalement pas joué ${when}.`} Rendez-vous au prochain sondage ! ${tags}`;
  const good = rangeText(ranges, val), all = (votes || []).reduce((x, o) => x + o.votes, 0), hit = (votes || []).find((o) => o.label === good)?.votes || 0;
  const said = all >= 5 && hit ? ` Bien vu pour ${Math.round((hit / all) * 100)} % d'entre vous !` : '';
  return `Réponse : ${val} point${val >= 2 ? 's' : ''} pour ${name}${flag(name)} ${when}.\n\nC'était donc « ${good} ».${said}\n\n${tags}`;
}
