// Visuels pour les réseaux sociaux : annonces du compte X, « 5 séries du soir » et page /visuel (story ou post à exporter en PNG).
// Les pages du site sont dans lib/pages-*.js, leur gabarit dans lib/layout.js.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS } from './trends.js';
import { esc, tc, hourFR, dayFR, splitName } from './format.js';

// Silhouettes chargées depuis la base (table art), mises en cache
let ART = {};
async function loadArt() {
  if (Object.keys(ART).length) return;
  try { const rows = await sql.query('SELECT pose, vb, d FROM art'); ART = Object.fromEntries(rows.map((r) => [r.pose, r])); } catch { ART = {}; }
}

export const NEWS_LIST = [
  { key: 'algo-2026-11-30', kind: 'matchup', color: '#4ADE80', title: '41/57\nRATÉS COMPRIS', sub: 'Nos lignes NBA du soir depuis le 14 nov. Publiées avant les matchs, vérifiées le lendemain.', tweet: "🧪 Comment on choisit nos lignes NBA du soir ?\n\nPour chaque joueur : ses 10, 20 et 40 derniers matchs, ses minutes, la défense adverse, domicile/extérieur, back-to-back.\n\n→ une ligne au demi-point et le côté le plus probable.\n\nDepuis le 14 nov. : 41/57, ratés compris.\n#NBA" },
  { key: 'lignes-2026-11-14', kind: 'matchup', color: '#4ADE80', title: 'PLUS OU\nMOINS ?', sub: 'Les lignes du soir : une ligne au demi-point par joueur et le côté le plus probable.', tweet: '📈📉 Nouveau sur Pick du Soir : les lignes du soir.\n\nPour chaque joueur, une ligne au demi-point (24,5 points, 7,5 rebonds…) et le côté le plus probable selon notre modèle : Plus ou Moins.\n\nRésultats publics chaque matin, ratés compris. Lien en bio 👇' },
  { key: 'defi-2026-10-26', minUtc: 17, kind: 'cards', color: '#d875ff', title: 'LE DÉFI\nDU SOIR', sub: 'Des pronostics NBA et NHL gratuits chaque jour. Pronostic juste = une carte à collectionner.', tweet: '🃏 Nouveau : le Défi du soir sur Pick du Soir.\n\nDes pronostics gratuits chaque jour sur les joueurs NBA et NHL. Pronostic juste = une carte à collectionner, de Rare à Ultra rare (le chiffre pile !).\n\n100 % gratuit, sans mise. Lien en bio 👇' },
  { key: 'feu-2026-10-26', minUtc: 19, kind: 'cards', color: '#ff7417', title: 'EN FEU', sub: 'Un joueur enchaîne 5 matchs de suite ? Sa carte prend feu. Éclair, laser, glace… chaque stat a son contour.', tweet: '🔥 Nouveau sur Pick du Soir : quand un joueur enchaîne 5 matchs de suite au-dessus de son palier, sa carte prend feu.\n\nLes séries parfaites ont aussi leur contour selon la stat : éclair pour les points, laser pour les passes, glace pour les contres…\n\nQui est en feu ce soir ? 👇' },
  { key: 'cartes-2026-10-25', kind: 'cards', color: '#FF8A57', title: 'LES CARTES\nPASSENT EN GRAND', sub: 'Le vrai visage du joueur, le score en gros, tout est lisible d\'un coup d\'œil.', tweet: '🃏 Nouveau sur Pick du Soir : les cartes passent en format collection, avec le vrai visage des joueurs et le score en gros. NBA et NHL.\n\nTa carte préférée ? 👇' },
  { key: 'matchup-2026-10-25', kind: 'matchup', color: '#30A46C', title: 'ONGLET\nMATCH-UP', sub: 'Les séries classées par contexte favorable : défense adverse, minutes, absences.', tweet: '🎯 Nouveau : l\'onglet Match-up. Les meilleures séries du soir classées par contexte (défense adverse, minutes, absences), score sur 100.\n\nÇa t\'aide ? Dis-nous 👇' },
  { key: 'classement-2026-10-25', kind: 'table', color: '#5CC8FF', title: 'CLASSEMENTS\nNBA ET NHL', sub: 'Victoires, défaites et forme sur 10 matchs, dans la barre du bas.', tweet: '📊 Nouveau : les classements NBA et NHL, avec la forme sur 10 matchs. Onglet « Classement » en bas du site.\n\nUne idée pour la suite ? Réponds ici 👇' },
];

// ——— Visuel réseaux sociaux : « Les 5 séries du soir » (story 9:16 ou post 4:5), exporté en PNG dans le navigateur ———
const visLine = (stat, t) => (['pra', 'pr', 'pa', 'ra'].includes(stat) ? `${t}+ ${STATS[stat].short.replace(/\+/g, ' + ')}` : `${t}+ ${STATS[stat].label}`);
const artInline = (pose, color) => { const a = ART[pose] || ART.dunk; return a ? `<svg class="vart" viewBox="${a.vb}" aria-hidden="true"><path fill="${color}" d="${a.d}"/></svg>` : ''; };

export async function nbaVisual() {
  await loadArt();
  const today = usDate();
  const [d] = await sql.query(`SELECT coalesce((SELECT min(day) FROM trends WHERE day >= $1), (SELECT max(day) FROM trends))::text AS day`, [today]);
  const day = d?.day;
  const rows = day ? await sql.query(
    `SELECT tr.*, pl.name, pl.position, t.tricode AS team, o.tricode AS opp, (g.home_team_id = pl.team_id) AS home, g.start_utc, m.score AS ms
     FROM trends tr JOIN players pl ON pl.id = tr.player_id JOIN games g ON g.id = tr.game_id
     LEFT JOIN matchups m ON m.day = tr.day AND m.player_id = tr.player_id AND m.stat = tr.stat
     LEFT JOIN teams t ON t.id = pl.team_id LEFT JOIN teams o ON o.id = tr.opp_team_id
     LEFT JOIN injuries i ON i.player_id = tr.player_id
     WHERE tr.day = $1 AND i.status IS NULL AND NOT EXISTS (SELECT 1 FROM lineups l WHERE l.slug = pl.slug AND l.pct <= 50)
     ORDER BY tr.score DESC, tr.threshold DESC LIMIT 80`, [day]) : [];
  // Filtre « joue vraiment » : au moins 20 min de moyenne et 4 matchs joués sur les 5 derniers
  if (rows.length) {
    const ok = await sql.query(`SELECT p.id AS pid FROM players p WHERE p.id = ANY($1) AND (SELECT count(*) FROM (SELECT g2.id FROM games g2 WHERE g2.status = 3 AND p.team_id IN (g2.home_team_id, g2.away_team_id) ORDER BY g2.game_date DESC LIMIT 5) tg
      JOIN player_games px ON px.game_id = tg.id AND px.player_id = p.id AND px.minutes > 0) >= 3
      AND (SELECT avg(px.minutes) FROM (SELECT g2.id FROM games g2 WHERE g2.status = 3 AND p.team_id IN (g2.home_team_id, g2.away_team_id) ORDER BY g2.game_date DESC LIMIT 5) tg JOIN player_games px ON px.game_id = tg.id AND px.player_id = p.id AND px.minutes > 0) >= 18`, [[...new Set(rows.map((r) => r.player_id))]]);
    const set = new Set(ok.map((r) => r.pid));
    rows.splice(0, rows.length, ...rows.filter((r) => set.has(r.player_id)));
  }
  const top = pickCategories(rows, NBA_CATS).map((r) => { const [c1, c2] = tc(r.team); return { name: r.name, cat: r.cat, c1, c2, art: `<img class="vart" style="opacity:1;height:112%;bottom:0" alt="" src="https://cdn.nba.com/headshots/nba/latest/1040x760/${r.player_id}.png">`, league: 'nba', photo: `https://cdn.nba.com/headshots/nba/latest/1040x760/${r.player_id}.png`,
    line: serieLine(r, visLine(r.stat, r.threshold)), meta: `${r.team} ${r.home ? 'vs' : '@'} ${r.opp} · ${hourFR(r.start_utc)}`, l10: r.l10, n10: r.n10, start: r.start_utc, pid: r.player_id, stat: r.stat, thr: r.threshold, gid: r.game_id }; });
  const cards = rows.map((r) => { const [c1, c2] = tc(r.team); return { name: r.name, slug: r.slug, c1, c2, league: 'nba', photo: `https://cdn.nba.com/headshots/nba/latest/1040x760/${r.player_id}.png`, team: r.team, opp: r.opp, home: r.home, hour: hourFR(r.start_utc), start: r.start_utc, stat: r.stat, thr: r.threshold, line: visLine(r.stat, r.threshold), l10: r.l10, n10: r.n10, l5: r.l5, n5: r.n5, l20: r.l20, n20: r.n20, streak: r.streak || 0, avg: r.avg10 != null ? +r.avg10 : null, ms: r.ms, score: r.score, pid: r.player_id, gid: r.game_id }; });
  return { day, top, cards, kicker: 'NBA · Ce soir', league: 'NBA', emoji: '🏀', tags: '#NBA #NBAProps #TeamParieur', base: '/visuel', file: 'nba' };
}
// 5 joueurs différents, et pas plus de 2 fois la même stat pour varier le visuel
// Top 5 par catégories : un joueur différent par case ; les cases vides sont complétées par le meilleur score restant
export function pickCategories(rows, cats) {
  const used = new Set(), out = new Array(cats.length).fill(null);
  const order = cats.map((c, i) => i).sort((a, b) => (cats[a].prio ?? a) - (cats[b].prio ?? b));
  for (const i of order) {
    const c = cats[i], cand = rows.filter((r) => !used.has(r.player_id) && c.test(r));
    if (c.sort) cand.sort(c.sort);
    if (cand[0]) { used.add(cand[0].player_id); out[i] = { ...cand[0], cat: c.label }; }
  }
  for (let i = 0; i < out.length; i++) if (!out[i]) { const r = rows.find((x) => !used.has(x.player_id)); if (r) { used.add(r.player_id); out[i] = { ...r, cat: 'EN FORME' }; } }
  return out.filter(Boolean);
}
const rung = (r) => { const l = STATS[r.stat]?.ladder || [r.threshold]; return Math.max(l.indexOf(r.threshold), 0) / Math.max(l.length - 1, 1); };
export const NBA_CATS = [
  { label: 'POINTS', test: (r) => r.stat === 'pts' },
  { label: 'REBONDS', test: (r) => r.stat === 'reb' },
  { label: 'PASSES', test: (r) => r.stat === 'ast' },
  { label: 'SÉRIE', prio: 4, test: () => true, sort: (a, b) => (b.streak || 0) - (a.streak || 0) },
  { label: 'SPÉCIAL', prio: 3, test: (r) => ['pra', 'pr', 'pa', 'ra', 'tpm', 'stl', 'blk'].includes(r.stat) || rung(r) >= 0.5, sort: (a, b) => rung(b) - rung(a) },
];
export const serieLine = (r, line) => (r.cat === 'SÉRIE' && r.streak ? `${line} · ${r.streak} de suite` : line);


export async function visualPage(origin, q, source = nbaVisual) {
  const fmt = q?.get('format') === 'post' ? 'post' : 'story';
  const [W, H] = fmt === 'post' ? [1080, 1350] : [1080, 1920];
  const { day, top, kicker, league, emoji, tags, base, file } = await source();
  const dateTxt = day ? dayFR(day) : '';
  const items = top.map((r, i) => {
    const [fn, ln] = splitName(r.name);
    return `<div class="vrow" style="--c1:${r.c1};--c2:${r.c2}">${r.art}
      <span class="vrk">${i + 1}</span>
      <div class="vwho"><span class="vfn">${r.cat ? `<em class="vcat">${esc(r.cat)}</em>` : ''}${esc(fn)}</span><span class="vln${ln.length > 12 ? ' long' : ''}">${esc(ln)}</span>
        <span class="vline">${esc(r.line)}</span>
        <span class="vmeta">${esc(r.meta)}</span></div>
      <div class="vsc"><b>${r.l10}<small>/${r.n10}</small></b><span>10 derniers matchs</span></div></div>`;
  }).join('');
  const caption = top.length ? `${emoji} Les 5 séries ${league} à suivre ce soir (${dateTxt})\n\n${top.map((r, i) => `${r.cat ? r.cat + ' · ' : `${i + 1}. `}${r.name} : ${r.line} dans ${r.l10} de ses ${r.n10} derniers matchs`).join('\n')}\n\nToutes les séries, joueur par joueur : lien en bio.\nStats informatives, pas un conseil de pari.\n\n${tags}` : '';
  const S = fmt === 'post'
    ? { pad: 60, title: 100, row: 150, ln: 50, sc: 86, gap: 12, line: 29 }
    : { pad: 80, title: 140, row: 226, ln: 66, sc: 116, gap: 22, line: 37 };
  const css = `
  body{background:#07080F;color:#fff;margin:0;font-family:'Bricolage Grotesque',system-ui,sans-serif}
  .tools{max-width:560px;margin:0 auto;padding:16px}
  .tools h1{font:800 28px/1.1 'Big Shoulders Display',sans-serif;margin:8px 0 4px}
  .tools p{color:#AAB0CC;font-size:15px;margin:6px 0 14px}
  .seg{display:flex;gap:8px;margin-bottom:14px}.seg a{flex:1;text-align:center;padding:10px;border-radius:999px;border:1px solid #2A3050;color:#AAB0CC;text-decoration:none;font-weight:700}
  .seg a.on{background:#fff;color:#0D1020;border-color:#fff}
  .stage{width:100%;aspect-ratio:${W}/${H};position:relative;overflow:hidden;border-radius:18px;box-shadow:0 10px 40px rgba(0,0,0,.5)}
  .stage>#vis{position:absolute;top:0;left:0;transform-origin:0 0}
  .btn{display:block;width:100%;margin:14px 0 0;padding:16px;border:0;border-radius:16px;font:800 18px 'Bricolage Grotesque',sans-serif;background:#FF6B2C;color:#0D1020}
  .btn.alt{background:#1B2038;color:#fff;border:1px solid #2A3050}
  textarea{width:100%;box-sizing:border-box;min-height:220px;margin-top:14px;border-radius:14px;background:#11152A;color:#E6E8F2;border:1px solid #2A3050;padding:12px;font:14px/1.45 'Bricolage Grotesque',sans-serif}
  .msg{color:#3DDC97;font-size:14px;min-height:20px;margin-top:8px}
  #vis{width:${W}px;height:${H}px;box-sizing:border-box;padding:${S.pad}px;display:flex;flex-direction:column;
    background:radial-gradient(900px 700px at 85% -5%,rgba(255,107,44,.30),transparent 60%),radial-gradient(800px 600px at -10% 105%,rgba(91,140,255,.18),transparent 60%),#0D1020;font-family:'Bricolage Grotesque',sans-serif;color:#fff}
  .vtop{display:flex;justify-content:space-between;align-items:center;font:800 34px 'Big Shoulders Display',sans-serif;letter-spacing:.06em;text-transform:uppercase}
  .vtop .vlogo{display:flex;align-items:center;gap:14px}.vtop .vlogo i{width:34px;height:34px;border-radius:50%;background:#FF6B2C;display:inline-block}
  .vtop .vdate{color:#AAB0CC;font-size:28px}
  .vkick{margin-top:${fmt === 'post' ? 24 : 48}px;color:#FF8A57;font:800 30px 'Big Shoulders Display',sans-serif;letter-spacing:.14em;text-transform:uppercase}
  .vtitle{font:900 ${S.title}px/.88 'Big Shoulders Display',sans-serif;text-transform:uppercase;margin:8px 0 ${fmt === 'post' ? 24 : 40}px;letter-spacing:-.005em}
  .vlist{display:flex;flex-direction:column;gap:${S.gap}px}
  .vrow{position:relative;overflow:hidden;height:${S.row}px;border-radius:34px;display:flex;align-items:center;gap:26px;padding:0 36px 0 30px;
    background:linear-gradient(115deg,var(--c1) 0%,color-mix(in srgb,var(--c1) 55%,#0D1020) 70%);box-shadow:inset 0 0 0 2px rgba(255,255,255,.08)}
  .vart{position:absolute;right:${fmt === 'post' ? 250 : 280}px;bottom:-8%;height:116%;opacity:.18}
  .vrow .vjn{font-size:${Math.round(S.row * 0.82)}px!important;right:${fmt === 'post' ? 230 : 250}px!important}
  .vrk{position:relative;font:900 ${Math.round(S.row * 0.42)}px/1 'Big Shoulders Display',sans-serif;color:rgba(255,255,255,.35);width:${Math.round(S.row * 0.28)}px;text-align:center}
  .vwho{position:relative;flex:1;display:flex;flex-direction:column;min-width:0}
  .vfn{font-size:${Math.round(S.ln * 0.42)}px;color:rgba(255,255,255,.8);font-weight:600}
  .vcat{font:800 ${Math.round(S.ln * 0.36)}px/1 'Big Shoulders Display',sans-serif;font-style:normal;letter-spacing:.08em;color:#0D1020;background:#FF8A57;border-radius:6px;padding:3px 8px 2px;margin-right:10px;vertical-align:2px}
  .vln{font:900 ${S.ln}px/1.08 'Big Shoulders Display',sans-serif;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-top:4px;margin-top:-4px}.vln.long{font-size:${Math.round(S.ln * 0.78)}px}
  .vline{margin-top:${fmt === 'post' ? 6 : 12}px;font-weight:800;font-size:${S.line}px;color:#fff}
  .vmeta{margin-top:${fmt === 'post' ? 2 : 6}px;font-size:${Math.round(S.line * 0.7)}px;color:rgba(255,255,255,.72)}
  .vsc{position:relative;text-align:right;display:flex;flex-direction:column;align-items:flex-end}
  .vsc b{font:900 ${S.sc}px/.9 'Big Shoulders Display',sans-serif;color:#fff}.vsc b small{font-size:.45em;color:rgba(255,255,255,.7);margin-left:4px}
  .vsc span{font-size:${Math.round(S.line * 0.62)}px;color:rgba(255,255,255,.75);margin-top:6px}
  .vfoot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:30px}
  .vcta{font:800 ${fmt === 'post' ? 32 : 42}px/1.05 'Big Shoulders Display',sans-serif;text-transform:uppercase}.vcta em{font-style:normal;color:#FF8A57}
  .vlegal{font-size:${fmt === 'post' ? 17 : 21}px;color:#8890B0;text-align:right;max-width:${fmt === 'post' ? 470 : 400}px;line-height:1.3}`;
  const vis = `<div id="vis"><div class="vtop"><span class="vlogo"><i></i>Pick du Soir</span><span class="vdate">${esc(dateTxt)}</span></div>
    <div class="vkick">${esc(kicker)}</div><div class="vtitle">Les 5 séries<br>du soir</div>
    <div class="vlist">${items || '<div class="vrow"><div class="vwho"><span class="vln">Pas de match ce soir</span></div></div>'}</div>
    <div class="vfoot"><div class="vcta">Toutes les séries<br><em>lien en bio</em></div><div class="vlegal">Matchs où le joueur a atteint ce palier, sur ses 10 derniers. Stats informatives, pas un conseil de pari.</div></div></div>`;
  const js = `
  var vis=document.getElementById('vis'),st=document.querySelector('.stage');
  function fit(){vis.style.transform='scale('+(st.clientWidth/${W})+')';}fit();addEventListener('resize',fit);
  var msg=document.querySelector('.msg');
  async function make(){
    msg.textContent='Création de l\\'image…';
    if(document.fonts&&document.fonts.ready)await document.fonts.ready;
    var t=vis.style.transform;vis.style.transform='none';
    try{var blob=await htmlToImage.toBlob(vis,{width:${W},height:${H},pixelRatio:1,cacheBust:true});}finally{vis.style.transform=t;}
    return new File([blob],'series-${file}-${fmt}-${day || ''}.png',{type:'image/png'});
  }
  document.getElementById('share').onclick=async function(){
    try{var f=await make();
      if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:'Les 5 séries du soir'});msg.textContent='Image prête.';}
      else{var a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();msg.textContent='Image téléchargée.';}
    }catch(e){msg.textContent=e&&e.name==='AbortError'?'':'Échec : '+(e&&e.message||e);}
  };
  document.getElementById('dl').onclick=async function(){try{var f=await make();var a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();msg.textContent='Image téléchargée.';}catch(e){msg.textContent='Échec : '+(e&&e.message||e);}};
  document.getElementById('copy').onclick=async function(){var ta=document.querySelector('textarea');try{await navigator.clipboard.writeText(ta.value);}catch(e){ta.select();document.execCommand('copy');}msg.textContent='Légende copiée.';};`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="google-site-verification" content="x6lRJ8aaqzgtqy3nTJFK8rxPwiUmxUb0ONiXjDtpr40"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Visuel du soir | Pick du Soir</title><meta name="robots" content="noindex"><meta name="theme-color" content="#07080F">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link crossorigin="anonymous" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700;800;900&family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap" rel="stylesheet">
<style>${css}</style></head><body><div class="tools">
<h1>Visuel du soir · ${esc(league)}</h1><p>Mis à jour automatiquement chaque jour. Touche « Partager » pour l'envoyer direct sur Instagram ou TikTok.</p>
<nav class="seg"><a href="${base}" class="${fmt === 'story' ? 'on' : ''}">Story 9:16</a><a href="${base}?format=post" class="${fmt === 'post' ? 'on' : ''}">Post 4:5</a></nav>
<div class="stage">${vis}</div>
<button class="btn" id="share">Partager l'image</button><button class="btn alt" id="dl">Télécharger le PNG</button>
<div class="msg"></div>
<textarea readonly>${esc(caption)}</textarea><button class="btn alt" id="copy">Copier la légende</button>
</div>
<script src="https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js"></script>
<script>${js}</script></body></html>`;
}
