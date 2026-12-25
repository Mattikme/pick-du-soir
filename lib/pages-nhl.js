// Accueil NHL (/nhl) : les matchs de la soirée, les joueurs réguliers en buts, passes et points, et les meilleurs de la saison.
import { usDate } from './ttfl.js';
import { page, filAriane } from './layout.js';
import { addDays, dayFR, esc, fr1f, hourFR, maj, plur, urlJoueur } from './format.js';
import { filtres, ligneMatch, photo, rangeeForme, vide } from './ui.js';
import { enForme, matchList, soiree } from './soir.js';
import { bilans, classesPar, saison } from './saison.js';
import { AD } from './ads.js';

const STATS = { p: ['Points', 'points'], g: ['Buts', 'buts'], a: ['Passes', 'passes'] };

export async function nhl() {
  const s = await soiree('nhl'), today = usDate();
  const [forme, bil, { nom }, passes, ...tops] = await Promise.all([
    enForme('nhl', s.day, ['p', 'g', 'a'], 8).catch(() => []), bilans('nhl').catch(() => null), saison('nhl'), matchList('nhl', addDays(today, -4), addDays(s.day || today, -1)).catch(() => []),
    ...Object.keys(STATS).map((k) => classesPar('nhl', k).then((r) => r.slice(0, 5))),
  ]);
  const cles = Object.keys(STATS).filter((k) => forme.some((r) => r.stat === k)), hier = passes.at(-1)?.d, joues = passes.filter((m) => m.d === hier);
  const quand = !s.day ? 'NHL' : `${s.ceSoir ? maj(dayFR(s.day)) : `Prochaine soirée : ${dayFR(s.day)}`} · ${plur(s.ms.length, 'match')}, le premier à ${hourFR(s.ms[0].start_utc)}`;
  const bloc = (titre, ms) => `<section class="bloc"><h2>${titre}</h2><div class="matchs">${ms.map((m) => ligneMatch('nhl', m, { bilans: bil })).join('')}</div></section>`;
  return page({
    title: 'Stats NHL ce soir : buts, passes et points des joueurs', canonical: '/nhl', nav: 'soir', ligue: 'nhl', jsonLd: filAriane([['Stats NHL ce soir', '/nhl']]),
    description: 'Les joueurs NHL les plus réguliers du soir : buts, passes et points sur leurs 10 derniers matchs, et les horaires en heure française.',
    body: `<section class="haut"><p class="sur">${quand}</p><h1>Stats NHL ce soir : les joueurs réguliers</h1><p class="chapeau">Les joueurs de la soirée qui atteignent le même palier presque à chaque match. Un constat sur leurs 10 derniers matchs, pas une prévision.</p></section>
${cles.length ? `<section class="bloc serre">${filtres('#forme', cles.map((k) => [k, STATS[k][0]]))}<div class="rangees deux" id="forme">${forme.map((r) => rangeeForme(r, { ligue: 'nhl', cache: r.stat !== cles[0] })).join('')}</div></section>`
    : `<div class="bloc">${s.day ? vide('Pas encore de joueur régulier', 'Il faut au moins 10 matchs joués pour apparaître ici.', '<a class="btn" href="/joueurs?sport=nhl">Stats des joueurs</a>') : vide('Pas de match NHL prévu', 'Le programme réapparaît dès que le calendrier propose des matchs.', '<a class="btn" href="/joueurs?sport=nhl">Stats des joueurs</a>')}</div>`}
${AD('milieu')}
${s.ms.length ? bloc(s.ceSoir ? 'Les matchs du soir' : `Les matchs du ${dayFR(s.day)}`, s.ms) : ''}
${tops[0]?.length ? `<section class="bloc"><div class="titre"><h2>Les meilleurs de la saison ${nom}</h2><a class="lien" href="/joueurs?sport=nhl">Tout le classement</a></div><div class="trio">${Object.entries(STATS).map(([k, [titre, mot]], i) => `<div><h3>${titre}</h3><ol class="top">${tops[i].map((r) => `<li><a href="${urlJoueur('nhl', esc(r.slug))}">${photo('nhl', r, 'p40')}<span><b>${esc(r.name)}</b><small>${esc(r.team)} · ${fr1f(r[k] / r.mj)} par match</small></span><span class="fort" title="${mot}">${r[k]}</span></a></li>`).join('')}</ol></div>`).join('')}</div></section>` : ''}
${joues.length ? bloc(`Résultats du ${dayFR(hier)}`, joues) : ''}`,
  });
}
