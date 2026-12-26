// Carte d'un joueur à partager en image (/carte/nba/nom.png) : sa meilleure série de la prochaine soirée. Le lien est sur sa fiche.
import { sql } from './jobs.js';
import { usDate } from './ttfl.js';
import { STATS } from './trends.js';
import { nbaVisual } from './site.js';
import { nhlVisualSource } from './nhl-site.js';
import { loadHist, renderSingle } from './xcards.js';
import { memo } from './memo.js';
import { couleur, leNom } from './format.js';

const cartes = memo(15, async (lg) => { const s = await (lg === 'nhl' ? nhlVisualSource() : nbaVisual()); return s.day >= usDate() ? s.cards : []; });

// Couleur d'équipe et adversaire écrits comme sur le site, pour les images de lib/xcards.js
export const pourImage = (c) => ({ ...c, c1: couleur(c.league, c.team), match: `${c.home ? 'contre' : 'chez'} ${leNom(c.league, c.opp)} · ${c.hour}` });

export const aUneCarte = async (lg, slug) => (await cartes(lg)).some((c) => c.slug === slug);

// PNG, ou null si le joueur n'a pas de série pour la prochaine soirée. stat : série préférée (« pts »)
export const carte = memo(15, async (lg, slug, stat) => {
  const [c] = (await cartes(lg)).filter((x) => x.slug === slug).sort((a, b) => (b.stat === stat) - (a.stat === stat) || b.l10 / b.n10 - a.l10 / a.n10);
  if (!c) return null;
  await loadHist(sql, lg, [c], STATS).catch(() => {});
  return renderSingle(pourImage(c));
}, 20);
