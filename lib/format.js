// Mise en forme partagée par toutes les pages : textes, nombres, dates (heure de Paris), noms et couleurs d'équipe. Aucun accès à la base.
import { NBA_NAMES } from './emblems.js';
import { NHL_TEAMS } from './nhl.js';

export const ORIGIN = 'https://www.pickdusoir.fr'; // adresse officielle : canonical, plan du site, aperçus de liens

// ---------- textes et nombres ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const num = (n, d = 1) => (n === null || n === undefined || n === '' ? '–' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d }));
const dixieme = (x) => Math.sign(x) * Math.round(Math.abs(x) * 10 + 1e-9) / 10; // 3,65 donne 3,7 : sans le 1e-9, l'arrondi de l'ordinateur donne parfois 3,6
export const fr1 = (x) => (x === null || x === undefined ? '–' : String(dixieme(x)).replace('.', ',')); // 7,3 et 25 (jamais 25,0)
export const fr1f = (x) => (x === null || x === undefined ? '–' : dixieme(x).toFixed(1).replace('.', ',')); // colonnes de chiffres : toujours une décimale
export const minSec = (s) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }; // temps de jeu : 1139,6 s donne « 19:00 »
export const ordinal = (n) => `${n}${n === 1 ? 'er' : 'e'}`; // 1er, 2e
export const pct = (x) => `${Math.round(x * 100)} %`;
export const plur = (n, un, plusieurs = un + 's') => `${num(n)} ${Math.abs(n) < 2 ? un : plusieurs}`; // « 1,5 point », « 2 points »
export const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const splitName = (n) => { const p = String(n).split(' '); return p.length > 1 ? [p[0], p.slice(1).join(' ')] : ['', n]; };
export const initiales = (n) => String(n).split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// ---------- statistiques ----------
// Nom d'une stat après un nombre : « 2,5 paniers à 3 points », « 1,5 passe » (le pluriel commence à 2)
const STAT = {
  pts: ['points', 'point'], reb: ['rebonds', 'rebond'], ast: ['passes', 'passe'], tpm: ['paniers à 3 points', 'panier à 3 points'], stl: ['interceptions', 'interception'], blk: ['contres', 'contre'],
  pra: ['pts + reb + passes'], pr: ['points + rebonds'], pa: ['points + passes'], ra: ['rebonds + passes'], g: ['buts', 'but'], a: ['passes', 'passe'], p: ['points', 'point'], sog: ['tirs cadrés', 'tir cadré'],
};
export const nomStat = (stat, n = 2) => { const [p, s = p] = STAT[stat] || [stat]; return Math.abs(n) < 2 ? s : p; };
export const TITRE_STAT = { pts: 'Points', reb: 'Rebonds', ast: 'Passes', tpm: '3 points', stl: 'Interceptions', blk: 'Contres', pra: 'Pts + reb + passes', pr: 'Points + rebonds', pa: 'Points + passes', ra: 'Rebonds + passes', g: 'Buts', a: 'Passes', p: 'Points', sog: 'Tirs cadrés' };
// « Plus de 26,5 points »
export const texteLigne = (r) => `${r.side === 'moins' ? 'Moins' : 'Plus'} de ${fr1(r.line)} ${nomStat(r.stat, r.line)}`;

// ---------- dates et heures ----------
// Une journée de matchs porte la date américaine (AAAA-MM-JJ). Un match après minuit à Paris se joue donc le lendemain de cette date.
const fmt = (o) => new Intl.DateTimeFormat('fr-FR', o);
const midi = (ymd) => new Date(ymd.slice(0, 10) + 'T12:00:00Z');
const LONG = fmt({ timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }), COURT = fmt({ timeZone: 'UTC', day: 'numeric', month: 'short' }), SEM = fmt({ timeZone: 'UTC', weekday: 'long' });
const PARIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' });
export const dateValide = (s) => { const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00Z') : null; return !!d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
export const addDays = (ymd, n) => new Date(midi(ymd).getTime() + n * 864e5).toISOString().slice(0, 10);
export const dayFR = (ymd) => LONG.format(midi(ymd)).replace(/ 1 /, ' 1er '); // vendredi 25 décembre
export const shortDay = (ymd) => COURT.format(midi(ymd)).replace(/^1 /, '1er '); // 25 déc.
export const weekDay = (ymd) => SEM.format(midi(ymd)); // vendredi
export const parisYmd = (iso) => PARIS.format(new Date(iso));
export const hourFR = (iso) => {
  if (!iso) return '';
  const p = Object.fromEntries(fmt({ timeZone: 'Europe/Paris', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${Number(p.hour)}h${p.minute}`;
};
// Heure d'un match sur une carte : « 20h30 », ou « sam. 4h30 » s'il commence après minuit, donc le lendemain de la soirée
export const heureSoir = (iso) => { const h = hourFR(iso); return h && parseInt(h, 10) < 8 ? `${weekDay(parisYmd(iso)).slice(0, 3)}.\u00a0${h}` : h; };
// Date d'une soirée : « vendredi 25 décembre », ou « nuit du vendredi 25 au samedi 26 décembre » si le match se joue après minuit à Paris
export const soirFR = (ymd, iso) => {
  if (!iso || parisYmd(iso) === ymd) return dayFR(ymd);
  const [j1, n1, m1] = dayFR(ymd).split(' '), [j2, n2, m2] = dayFR(parisYmd(iso)).split(' ');
  return `nuit du ${j1} ${n1}${m1 === m2 ? '' : ' ' + m1} au ${j2} ${n2} ${m2}`;
};
// Moment d'un match dans une phrase : « ce soir à 20h30 », « cette nuit à 2h00 », « le samedi 26 décembre à 18h00 », « dans la nuit du 26 au 27 décembre à 1h00 »
export const quand = (ymd, iso, today) => {
  const h = hourFR(iso), nuit = parisYmd(iso) !== ymd;
  if (ymd === today) return `${nuit ? 'cette nuit' : 'ce soir'} à ${h}`;
  if (!nuit) return `le ${dayFR(ymd)} à ${h}`;
  const [, n1, m1] = dayFR(ymd).split(' '), [, n2, m2] = dayFR(parisYmd(iso)).split(' ');
  return `dans la nuit du ${n1}${m1 === m2 ? '' : ' ' + m1} au ${n2} ${m2} à ${h}`;
};
// Score connu d'un match : { hs, vs }, ou null. Dès la fin du match, il vient du tableau des scores (m.direct, posé par lib/direct.js) ; m.done attend la feuille de match du lendemain.
export const scoreDe = (m) => (m.done && m.hs != null ? m : m.direct || null);
// Où en est un match : 'fini' (score connu), 'avenir', 'encours' (commencé depuis moins de 3 h) ou 'attente' (joué, score pas encore connu)
export const phase = (m) => {
  if (scoreDe(m)) return 'fini';
  const depuis = m.start_utc ? Date.now() - new Date(m.start_utc) : -1;
  return depuis < 0 ? 'avenir' : depuis < 3 * 36e5 ? 'encours' : 'attente';
};
// Instant (ms) d'une heure de Paris : instantParis('2026-12-25', 18) → 18 h ce jour-là, heure d'été ou d'hiver
export const instantParis = (ymd, h, m = 0) => {
  const [y, mo, j] = ymd.split('-').map(Number), base = Date.UTC(y, mo - 1, j, h, m);
  return [1, 2].map((dec) => base - dec * 36e5).find((t) => hourFR(t) === `${h}h${String(m).padStart(2, '0')}`) ?? base - 36e5;
};
// Version courte pour les listes : « ven. 25 déc. » (date de Paris)
export const jourCourt = (iso) => fmt({ timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));

// ---------- équipes ----------
// Couleurs (primaire, secondaire)
const TEAM = {
  ATL: ['#C8102E', '#FDB927'], BOS: ['#007A33', '#BA9653'], BKN: ['#2B2B2B', '#9EA2A2'], CHA: ['#1D1160', '#00788C'], CHI: ['#CE1141', '#2B2B2B'],
  CLE: ['#860038', '#FDBB30'], DAL: ['#00538C', '#B8C4CA'], DEN: ['#0E2240', '#FEC524'], DET: ['#C8102E', '#1D42BA'], GSW: ['#1D428A', '#FFC72C'],
  HOU: ['#CE1141', '#C4CED4'], IND: ['#002D62', '#FDBB30'], LAC: ['#C8102E', '#1D428A'], LAL: ['#552583', '#FDB927'], MEM: ['#5D76A9', '#12173F'],
  MIA: ['#98002E', '#F9A01B'], MIL: ['#00471B', '#EEE1C6'], MIN: ['#0C2340', '#78BE20'], NOP: ['#0C2340', '#C8102E'], NYK: ['#006BB6', '#F58426'],
  OKC: ['#007AC1', '#EF3B24'], ORL: ['#0077C0', '#C4CED4'], PHI: ['#006BB6', '#ED174C'], PHX: ['#1D1160', '#E56020'], POR: ['#E03A3E', '#2B2B2B'],
  SAC: ['#5A2D81', '#63727A'], SAS: ['#4A4F55', '#C4CED4'], TOR: ['#CE1141', '#A1A1A4'], UTA: ['#4B2A85', '#0B0B0B'], WAS: ['#002B5C', '#E31837'],
};
export const tc = (tri) => TEAM[tri] || ['#3A4170', '#8B93B5'];
export const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
export const artColor = (c2) => (lum(c2) < 0.25 ? '#FFFFFF' : c2);
const EST = new Set(['ATL', 'BOS', 'BKN', 'CHA', 'CHI', 'CLE', 'DET', 'IND', 'MIA', 'MIL', 'NYK', 'ORL', 'PHI', 'TOR', 'WAS']);
const EST_NHL = new Set(['BOS', 'BUF', 'DET', 'FLA', 'MTL', 'OTT', 'TBL', 'TOR', 'CAR', 'CBJ', 'NJD', 'NYI', 'NYR', 'PHI', 'PIT', 'WSH']);
export const conference = (lg, t) => ((lg === 'nhl' ? EST_NHL : EST).has(t) ? 'Est' : 'Ouest');
export const equipe = (lg, t) => { const [ville, nom] = lg === 'nhl' ? NHL_TEAMS[t] || [t, t] : NBA_NAMES[t] || [t, t]; return { ville, nom, complet: ville === nom ? nom : `${ville} ${nom}` }; };
// Nom avec son article, pour les phrases : « le Heat », « les Celtics », « l'Avalanche »
const SINGULIER = { nba: new Set(['MIA', 'OKC', 'ORL', 'UTA']), nhl: new Set(['COL', 'TBL', 'MIN', 'SEA', 'UTA']) };
export const leNom = (lg, t) => { const n = equipe(lg, t).nom; return !SINGULIER[lg].has(t) ? `les ${n}` : /^[AEIOUÉ]/.test(n) ? `l'${n}` : `le ${n}`; };
// Le match d'une équipe, dans une phrase : « Reçoit le Heat ce soir à 20h30 », « Joue chez les Nets cette nuit à 2h00 », « Contre le Heat : match en cours », « Chez les Nets : victoire 94-90 »
export const rendezVous = (lg, t, m, today) => {
  const chez = m.home === t, adv = leNom(lg, chez ? m.away : m.home), p = phase(m), s = scoreDe(m), [nous, eux] = s ? (chez ? [s.hs, s.vs] : [s.vs, s.hs]) : [];
  return p === 'avenir' ? `${chez ? 'Reçoit' : 'Joue chez'} ${adv} ${quand(m.d, m.start_utc, today)}` : `${chez ? 'Contre' : 'Chez'} ${adv} : ${{ fini: `${nous > eux ? 'victoire' : 'défaite'} ${nous}-${eux}`, encours: 'match en cours', attente: 'score à venir' }[p]}`;
};
// Couleur de fond d'une équipe (étiquettes, pastilles, bandeaux) : la couleur principale, éclaircie ou assombrie juste assez
// pour ressortir sur le fond du site et rester lisible sous un texte blanc (contraste d'au moins 4,5).
const lumi = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const TEINTES = new Map();
export const couleur = (lg, t) => {
  const k = lg + t; if (TEINTES.has(k)) return TEINTES.get(k);
  const hex = lg === 'nhl' ? (NHL_TEAMS[t] || [])[2] || '#3A4170' : tc(t)[0], n = parseInt(hex.slice(1), 16);
  let c = [n >> 16, (n >> 8) & 255, n & 255];
  for (let i = 0; i < 40 && lumi(c) < 0.045; i++) c = c.map((v) => v + (255 - v) * 0.03 + v * 0.03);
  for (let i = 0; i < 40 && lumi(c) > 0.155; i++) c = c.map((v) => v * 0.96);
  const out = '#' + c.map((v) => Math.round(Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  TEINTES.set(k, out);
  return out;
};
export const slugEquipe = (lg, t) => equipe(lg, t).nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const EQUIPES = { nba: () => Object.keys(NBA_NAMES), nhl: () => Object.keys(NHL_TEAMS) };

// ---------- adresses ----------
const base = (lg) => (lg === 'nhl' ? '/nhl' : '');
export const urlEquipe = (lg, t) => `${base(lg)}/equipe/${slugEquipe(lg, t)}`;
export const urlJoueur = (lg, slug) => `${base(lg)}/joueur/${slug}`;
export const urlJoueurs = (lg) => `${base(lg)}/joueurs`; // stats de la saison ; ?stat= pour un autre classement
export const urlClassement = (lg) => `${base(lg)}/classement`;
export const urlMatch = (m) => `/match/${m.d}/${m.away.toLowerCase()}-${m.home.toLowerCase()}`; // pages match : NBA seulement
