// Traduit les brèves blessures (ESPN, en anglais) en une phrase courte en français.
// Pas de traduction mot à mot : on repère la raison (genou, repos...), l'événement
// (forfait, opéré, réévalué dans X semaines...) et le match concerné, puis on recompose.

const DAYS = { Monday: 'lundi', Tuesday: 'mardi', Wednesday: 'mercredi', Thursday: 'jeudi', Friday: 'vendredi', Saturday: 'samedi', Sunday: 'dimanche' };
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, 'a couple': 2, 'a couple of': 2 };
const MOIS = { January: 'janvier', February: 'février', March: 'mars', April: 'avril', May: 'mai', June: 'juin', October: 'octobre', November: 'novembre', December: 'décembre' };
const SINGULIER = /^(Heat|Magic|Jazz|Thunder)$/; // « le Heat », mais « les Celtics »
const JOURS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long' });
const SIDE = { left: ['gauche', 'gauche'], right: ['droit', 'droite'] };
const PLURAL = /ischio|adducteurs|abdominaux|côtes|dents|quadriceps/;

// [motif anglais, traduction, genre féminin ?]  (ordre : du plus précis au plus général)
const PARTS = [
  [/rotator cuff/i, 'coiffe des rotateurs', 1], [/plantar fasci/i, 'fascia plantaire'], [/plantar plate/i, 'plaque plantaire', 1],
  [/patellar tendon/i, 'tendon rotulien'], [/achilles/i, "tendon d'Achille"], [/\bacl\b/i, 'ligament croisé'], [/\bmcl\b/i, 'ligament interne du genou'],
  [/meniscus/i, 'ménisque'], [/labrum/i, 'labrum'], [/hamstring/i, 'ischio-jambiers'], [/quad(riceps)?/i, 'quadriceps'],
  [/adductor/i, 'adducteurs'], [/groin/i, 'aine', 1], [/calf/i, 'mollet'], [/ankle/i, 'cheville', 1], [/knee/i, 'genou'],
  [/\bhip\b/i, 'hanche', 1], [/lower[- ]?(leg|body)/i, 'bas du corps'], [/lumbar|spine|spinal/i, 'dos'], [/upper body/i, 'haut du corps'], [/\bback\b/i, 'dos'],
  [/foot|feet/i, 'pied'], [/\btoe\b/i, 'orteil'], [/heel/i, 'talon'], [/shin/i, 'tibia'], [/thigh/i, 'cuisse', 1],
  [/shoulder/i, 'épaule', 1], [/elbow/i, 'coude'], [/wrist/i, 'poignet'], [/thumb/i, 'pouce'], [/finger/i, 'doigt'], [/\bhand\b/i, 'main', 1],
  [/neck/i, 'cou'], [/\brib/i, 'côtes'], [/pectoral/i, 'pectoral'], [/chest/i, 'poitrine', 1], [/oblique/i, 'oblique'], [/abdom/i, 'abdominaux'],
  [/concussion/i, 'commotion cérébrale'], [/\beye\b/i, 'œil'], [/\bnose\b|nasal/i, 'nez'], [/dental|tooth|teeth/i, 'dents'],
  [/illness|sick/i, 'maladie'], [/reconditioning/i, 'remise en forme'], [/general soreness/i, 'courbatures'],
  [/coach'?s decision/i, "choix de l'entraîneur"], [/personal/i, 'raisons personnelles'], [/\brest\b/i, 'repos'],
  [/undisclosed/i, 'raison non communiquée'], [/contusion/i, 'contusion'],
];
const KIND = [
  [/torn|tear|rupture/i, 'déchirure'], [/fractur|broken/i, 'fracture'], [/sprain/i, 'entorse'],
  [/strain/i, 'élongation'], [/subluxation/i, 'subluxation'], [/soreness|sore\b/i, 'douleur'], [/inflammation/i, 'inflammation'],
  [/contusion|bruise/i, 'contusion'],
];

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clean = (s) => String(s || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function partOf(text) {
  for (const [re, fr, fem] of PARTS) if (re.test(text)) return { fr, fem };
  return null;
}

// Raison : d'abord la parenthèse « (knee) », sinon la blessure décrite dans la phrase
function reasonOf(text) {
  const par = text.match(/^[^(]{0,60}\(([^)]+)\)/);
  if (par) {
    const items = par[1].split(/,\s*/).map((x) => partOf(x)?.fr).filter(Boolean);
    if (items.length) return items.join(', ');
  }
  if (/for rest purposes|due to rest|\brest\b/i.test(text) && !/rest of|remainder/i.test(text)) {
    if (/due to rest|for rest purposes/i.test(text)) return 'repos';
  }
  const part = partOf(text);
  if (!part) return null;
  const kind = KIND.find(([re]) => re.test(text))?.[1];
  const side = text.match(/\b(left|right)\b/i)?.[1]?.toLowerCase();
  let p = part.fr;
  const NOSIDE = /repos|maladie|raison|choix|courbatures|remise|commotion|contusion|bas du|haut du|dos|cou|nez|poitrine/;
  if (side && !NOSIDE.test(p)) p += ' ' + SIDE[side][part.fem ? 1 : 0] + (PLURAL.test(p) ? 's' : '');
  if (!kind || NOSIDE.test(p) || /underwent surgery|has undergone surgery|had surgery/i.test(text)) return p;
  const prep = PLURAL.test(p) ? 'aux ' : /^[aeiouéèêœ]/i.test(p) ? "à l'" : part.fem ? 'à la ' : 'au ';
  return `${kind} ${prep}${p}`;
}

// Durée annoncée : « 10-14 days », « one to two weeks », « at least two more weeks », « several months »
const N = '(a couple(?: of)?|a few|several|\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)';
const DUREE = new RegExp(`((?:(?:at least|approximately|about|roughly|another|the next) )*)\\b${N}(?:(?:-to-|-| to )${N})?(?: more)? (day|week|month)s?\\b`, 'i');
function durationOf(text) {
  const m = text.match(DUREE);
  if (!m) return null;
  const val = (x) => (x ? NUM[x.toLowerCase()] ?? (/few|several/i.test(x) ? x.toLowerCase() : Number.parseInt(x, 10) || null) : null);
  const [n, n2] = [val(m[2]), val(m[3])], unit = m[4].toLowerCase();
  return { n, n2, unit, approx: /couple/i.test(m[2]) || /approximately|about|roughly/i.test(m[1]), min: /at least/i.test(m[1]) };
}
const UNIT = { day: ['jour', 'jours'], week: ['semaine', 'semaines'], month: ['mois', 'mois'] };
function durFR(d) {
  if (!d) return '';
  if (typeof d.n === 'string') return `${d.n === 'several' ? 'plusieurs' : 'quelques'} ${UNIT[d.unit][1]}`;
  return `${d.min ? 'au moins ' : d.approx ? 'environ ' : ''}${d.n}${d.n2 ? ` à ${d.n2}` : ''} ${UNIT[d.unit][(d.n2 || d.n) > 1 ? 1 : 0]}`;
}

// Le match concerné : « Monday's preseason game against the Hawks » -> « le match de présaison de lundi contre les Hawks ».
// Renvoie { txt, bare (le jour seul), jour (jour du match, null pour un entraînement) }
const article = (nom, the) => (!the ? '' : SINGULIER.test(nom) ? 'le ' : 'les ');
function gameOf(text) {
  const RE = /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)'s\s+(?:[\d-]+\s+)?(preseason\s+|regular-season\s+)?(game|matchup|contest|exhibition(?: game)?|rematch|loss|win|practice|opener)?\s*(?:(against|versus|vs\.?|with|over|to|in|at)\s+(the\s+)?([A-Z0-9][\w'-]+(?:\s[A-Z][\w'-]+)?))?/g;
  const all = [...text.matchAll(RE)];
  const m = all.find((x) => !/practice/i.test(x[3] || '')) || all[0];
  if (m) {
    const day = DAYS[m[1]];
    const pre = m[2] && /pre/i.test(m[2]) ? ' de présaison' : '';
    const kind = m[3] || '';
    const opp = m[6] ? `${/^(in|at)$/i.test(m[4]) ? 'à' : 'contre'} ${article(m[6], m[5])}${m[6]}` : '';
    if (/practice/i.test(kind)) return { txt: day, bare: true, jour: null };
    return { txt: `le match${pre} de ${day}${opp ? ' ' + opp : ''}`, jour: day };
  }
  const d = text.match(/\b(?:won't|will not|didn't|did not)\s+(play|practice)\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+(against|at|in)\s+(the\s+)?([A-Z0-9][\w'-]+(?:\s[A-Z][\w'-]+)?))?/);
  if (d && d[1] === 'practice') return { txt: DAYS[d[2]], bare: true, jour: null };
  if (d) return { txt: `le match de ${DAYS[d[2]]}${d[5] ? ` ${/against/.test(d[3]) ? 'contre' : 'à'} ${article(d[5], d[4])}${d[5]}` : ''}`, jour: DAYS[d[2]] };
  // un jour seul, sauf celui de l'annonce : « Head coach Dusty May said Monday that … »
  const day = text.replace(/\b(said|says|announced|confirmed|revealed|reported)(?: on)? (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/g, '$1').match(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/);
  return day ? { txt: DAYS[day[1]], bare: true, jour: DAYS[day[1]] } : null;
}

function eventOf(t, status) {
  const g = gameOf(t);
  const dur = durationOf(t);
  const forGame = g && !g.bare ? ` pour ${g.txt}` : '';
  const when = g?.bare ? ` ${g.txt}` : '';

  if (/season-ending|miss (?:the )?(?:remainder|rest) of the (?:20\d\d-\d\d )?(?:season|campaign)|miss the 20\d\d-\d\d season|out for the season/i.test(t)) return 'Absent pour toute la saison';
  if (/until (?:at least )?(?:after )?the All-Star break/i.test(t)) return "Absent au moins jusqu'à la pause du All-Star Game";
  if (/(won't|will not) be ready for the start of the season|out for the start of the season/i.test(t)) return 'Ne sera pas prêt pour le début de la saison';
  if (/underwent surgery|has undergone surgery|had surgery|will undergo surgery/i.test(t)) {
    const fut = /will undergo/i.test(t);
    const after = /re-?evaluated/i.test(t) && dur ? `, sera réévalué dans ${durFR(dur)}` : dur ? `, absent ${durFR(dur)}` : /extended period/i.test(t) ? ', absent pour une longue période' : '';
    return `${fut ? 'Va être opéré' : 'Opéré'}${after}`;
  }
  if (/re-?evaluated/i.test(t)) return `Sera réévalué dans ${dur ? durFR(dur) : 'les prochains jours'}`;
  if (/miss (?:at least |the next |another |approximately |about )?(?:a couple|a few|\d+|one|two|three|four|five|six|seven|eight)/i.test(t) || (/expected to miss|will miss/i.test(t) && dur))
    return `Absent ${dur ? durFR(dur) : 'plusieurs semaines'}`;
  if (/miss ["“]?months/i.test(t)) return 'Absent plusieurs mois';
  const vise = t.match(/(?:aiming for|targeting|eyeing) an? [\w-]*?\s?(January|February|March|April|May|June|October|November|December) return/i);
  if (vise) return `Retour visé en ${MOIS[cap(vise[1].toLowerCase())]}`;
  if (/(?:back|return)\b[\w\s]*\bnext week/i.test(t)) return 'Retour attendu la semaine prochaine';
  if (/cleared for (?:full[- ])?contact/i.test(t)) return "Autorisé à reprendre l'entraînement avec contact";
  if (/(miss|not play (?:during|in)) the (?:rest of the )?preseason/i.test(t)) return 'Forfait pour toute la présaison';
  if (/remains away from the team/i.test(t)) return "Toujours éloigné de l'équipe";
  if (/went to the locker room|left (?:the game|.* game) early|exited/i.test(t)) return `A dû rentrer au vestiaire${g && !g.bare ? ` pendant ${g.txt}` : ' en cours de match'}`;
  if (/not (?:yet )?been cleared|hasn't been cleared|not cleared/i.test(t)) return 'Pas encore autorisé à reprendre';
  if (/isn't expected to play|is not expected to play|not expected to play|unlikely to play/i.test(t)) return `Ne devrait pas jouer${forGame || when}`;
  if (/questionable/i.test(t)) return `Incertain${forGame || when}`;
  if (/doubtful/i.test(t)) return `Douteux${forGame || when}`;
  if (/probable/i.test(t)) return `Probable${forGame || when}`;
  if (/did not play|didn't play|did not see the floor|was unavailable|sat out|was inactive/i.test(t)) return `N'a pas joué${g && !g.bare ? ` ${g.txt.replace(/^le match/, 'lors du match')}` : when}`;
  if (/won't play|will not play|won't suit up|will not suit up|won't be available|will not be available|is out\b|has been ruled out|ruled out|is not playing|isn't playing|is inactive|(?:listed|designated) (?:as )?out\b|won't take the court/i.test(t)) return `Forfait${forGame || when}`;
  if (/didn't practice|did not practice|missed practice|sat out practice/i.test(t)) return `Absent à l'entraînement${when}`;
  if (/limited/i.test(t)) return `Entraînement allégé${when}`;
  if (/full participant|without restrictions|practiced fully|returned to practice|participated in .*practice|practiced\b/i.test(t)) return `A participé à l'entraînement${when}`;
  if (/day-to-day/i.test(t)) return 'Incertain, statut réévalué au jour le jour';
  if (/rehab|recover|progress|light on-court|individual (?:player development )?work|return timeline|return during|back early|month away/i.test(t)) {
    const season = t.match(/\b(20\d\d-\d\d) season/);
    if (season && /return/i.test(t)) return `En rééducation, retour espéré pendant la saison ${season[1]}`;
    const y = t.match(/\b(20\d\d)\b(?!-)/);
    if (/back early in (20\d\d)/i.test(t)) return `En convalescence, retour espéré début ${t.match(/back early in (20\d\d)/i)[1]}`;
    if (/month away/i.test(t)) return 'En convalescence, retour espéré dans environ un mois';
    return `En rééducation${y && /return/i.test(t) ? `, retour espéré en ${y[1]}` : ''}`;
  }
  if (/diagnosed/i.test(t)) return 'Blessure diagnostiquée';
  if (/dealing with/i.test(t)) return 'Gêné physiquement';
  return status === 'Out' ? 'Absent' : 'Incertain';
}

// Partie utile de la brève : sans les phrases de stats du dernier match (« X ended with 11 points ... »)
function utile(detail) {
  const sentences = clean(detail).split(/(?<=\.)\s+(?=[A-Z])/);
  const useful = sentences.filter((s) => !/\(\d+-\d+ FG/.test(s) && !/^(He|She)?\s*\w+ (finished|ended|recorded|totaled|tallied|posted|had) /.test(s));
  return (useful.length ? useful : sentences).join(' ');
}

export function injuryFR(detail, status) {
  if (!clean(detail)) return '';
  const t = utile(detail), reason = reasonOf(t), event = eventOf(t, status);
  return reason ? `${cap(reason)} : ${event[0].toLowerCase() + event.slice(1)}.` : `${event}.`;
}

// Statut pour une soirée précise (ymd : date américaine) : 'absent', 'confirmer', 'doute' ou 'probable'.
// Le relevé garde « Out » d'un match à l'autre : si la brève parle du match d'un autre jour, l'absence de ce soir reste à confirmer.
// De même pour un match dans plus de six jours, sauf si l'absence se compte en mois.
export function statutPour(status, detail, ymd, now = Date.now()) {
  const t = utile(detail), event = clean(detail) ? eventOf(t, status) : '', midi = Date.parse(`${ymd}T12:00:00Z`);
  if (midi - now > 6 * 864e5) return /toute la saison|mois|All-Star/.test(event) ? 'absent' : 'confirmer';
  if (event.startsWith('Probable')) return 'probable';
  if (/^(Incertain|Douteux|Ne devrait pas jouer)/.test(event) || status !== 'Out') return 'doute';
  const jour = gameOf(t)?.jour;
  return /^(Forfait|N'a pas joué)/.test(event) && jour && jour !== JOURS.format(midi) ? 'confirmer' : 'absent';
}

// Raison sans répéter ce que dit déjà l'étiquette : « Genou » au lieu de « Genou : forfait pour le match de vendredi contre les Spurs », pour le match de ce vendredi
export function motif(detail, status, ymd) {
  if (!clean(detail)) return '';
  const t = utile(detail), reason = reasonOf(t), event = eventOf(t, status), jour = gameOf(t)?.jour;
  const redit = /^(Absent|Forfait|Incertain|Douteux|Probable)$/.test(event) || (/^(Forfait|Incertain|Douteux|Probable|Ne devrait pas jouer)/.test(event) && (!jour || jour === JOURS.format(Date.parse(`${ymd}T12:00:00Z`))));
  return !redit ? injuryFR(detail, status) : reason ? `${cap(reason)}.` : '';
}

// Absents et incertains d'une équipe pour une soirée, les absences sûres d'abord. bl : blessures() de lib/saison.js ; ymd : date américaine.
export const RANG_STATUT = { absent: 0, confirmer: 1, doute: 2, probable: 3 };
export const absentsDe = (bl, t, ymd, now) => [...bl.values()].filter((x) => x.team === t)
  .map((x) => ({ ...x, statut: statutPour(x.status, x.detail, ymd, now), raison: injuryFR(x.detail, x.status), motif: motif(x.detail, x.status, ymd) }))
  .sort((a, b) => RANG_STATUT[a.statut] - RANG_STATUT[b.statut] || a.name.localeCompare(b.name));
