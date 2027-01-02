# Pick du Soir

Site de statistiques NBA et NHL (www.pickdusoir.fr) et publications automatiques du compte X. Tout tourne dans une seule fonction Neon, `pickdusoir`.

## Où est quoi
- `functions/index.js` : tâches planifiées, publications sur X, outils protégés (`/run`, `/stats`, `/xpng`). Toutes les autres adresses passent par `lib/web.js`.
- `lib/web.js` : adresses du site, redirections, cache d'une minute, en-têtes de sécurité, mesure d'audience, boîte à idées. **Ajouter une page** : écrire une fonction qui renvoie `page({…})`, l'ajouter dans `PAGES`, puis dans `lib/plan.js` (plan du site) et `PIED` (`lib/layout.js`).
- `lib/pages-*.js` : une page ou une famille de pages par fichier. `lib/layout.js` : gabarit, menus, balises de partage. `lib/ui.js` : cartes, graphiques, listes. `lib/format.js` : dates, heures de Paris, noms et couleurs d'équipes.
- `lib/pages-fans.js` et `lib/fans.js` : pages à partager (Français de la nuit, blessés du soir, TTFL ce soir, Paris et Manchester). Ni ligne, ni cote, ni mot de pari sur ces pages. La liste des Français est dans `lib/fans.js`. Tests : `node --test`.
- `lib/lieux.js` : matchs délocalisés, à compléter chaque été. `lib/injury-fr.js` : brèves de blessures en français et statut d'un joueur pour une soirée. En journée, `xtick` refait le relevé des absents NBA s'il a plus de 45 minutes.
- `assets/` : styles, script du navigateur, polices et icônes, embarqués dans le site à la construction. Aucun script ni style ne vient d'ailleurs (politique de sécurité `CSP` dans `lib/web.js`) : pas de script écrit dans une page.
- `lib/direct.js` : score final affiché dès la fin du match, lu chez NBA.com quand la page s'ouvre, sans rien écrire en base. Il se lit avec `scoreDe(m)` (`lib/format.js`), pour l'affichage seulement ; `m.done` et les feuilles de match attendent le relevé du matin.
- `lib/soir.js` (matchs et lignes de la prochaine soirée), `lib/saison.js` (moyennes, rangs, classements), `lib/bilan.js` (résultats des lignes publiées), `lib/pourquoi.js` (ce qui fait pencher une estimation).
- `lib/jobs.js`, `lib/nhl.js` : récupération des matchs, feuilles de match et blessures. `lib/xcards.js`, `lib/xpost.js`, `lib/site.js` : images et textes pour X. `lib/xfans.js`, `lib/ttfl-top.js` : les Français de la nuit et le top TTFL.

## Construire et mettre en ligne
- `npm ci`, puis `npm run build` : tout le site dans `dist/index.mjs`.
- `npm test` : textes des tweets (longueur, noms, mots interdits) et dessin des images, sans base ni réseau.
- `node publish.mjs <fichier contenant l'adresse de la base>` : essaie les pages principales avec les vraies données, garde la version en ligne sous l'identifiant `prev`, puis publie dans la table `code_bundle`. Le site prend la nouvelle version en 20 secondes. `--essai` : essayer sans publier. `--retour` : remettre la version précédente.
- Fusionner sur GitHub ne met pas en ligne tout de suite, mais le réentraînement hebdomadaire construit et publie `main` : ce qui est fusionné finit donc en ligne.
- `functions/loader.js` est le seul code déployé dans la fonction Neon. Le modifier demande de redéployer la fonction.
- Variables nécessaires, jamais dans le dépôt : `DATABASE_URL`, `CRON_SECRET`, clés X, `ODDSPAPI_KEY` (cotes estimées, facultative).

## Lignes du soir (Plus / Moins)
- NBA seulement depuis le 16 nov. 2026 (tirs cadrés NHL non proposés en France). Le modèle NHL reste dans le code.
- `lib/lignes.js` : ligne de référence au demi-point par joueur et par stat, probabilité Plus/Moins, sélection du soir. `lib/algo.js` : suivi public (table `algo_picks`). Le calcul doit rester identique à `etude/lignes.py` : `etude/parite.mjs` le vérifie.
- `lib/lignes-model.js` : coefficients générés par `etude/lignes.py` (ne pas modifier à la main).
- Réentraîner : `DATABASE_URL=... node etude/dump.mjs`, puis `python3 etude/lignes.py nba v` et `python3 etude/lignes.py nhl v`, `node etude/assemble.mjs .` (écrit `lib/lignes-model.js`), et vérifier avec `node etude/parite.mjs nba .` puis `nhl` (0 écart attendu ; la part des absents y est recalculée par `lib/lignes.js`). Tout cela est enchaîné par `etude/reentrainement.sh`, lancé chaque semaine par GitHub Actions (`.github/workflows/reentrainement.yml`, tenté deux fois par jour, exécuté si le dernier réentraînement date de plus de 6 jours, secret `DATABASE_URL` requis). Le modèle n'est publié que si les contrôles de `etude/controle.mjs` et l'essai des pages passent ; la version précédente est remise en ligne si le site ne répond plus correctement.
- Modèle NBA en version 2 depuis le 26 déc. 2026 (`version` dans `lib/lignes-model.js`). Variables ajoutées : `abs` (coéquipiers absents : part de la stat de l'équipe qui manque ce soir, moins ce qui manquait en moyenne sur ses 12 derniers matchs de la saison ; fonction `absences`), `z30`, `r_e5`, `h40` (forme) et `mine` (minutes). Le modèle NHL n'a pas changé.
- Test hors échantillon (janv.–déc. 2026, 156 soirs, chaque mois prédit avec les mois précédents) : 4 premières lignes du soir réussies à 69,4 % contre 67,1 % pour la version 1, AUC 0,595 contre 0,575, erreur (Brier) plus basse 69 % des soirs. L'écart sur 4 lignes par soir reste dans la marge du hasard ; l'écart sur toutes les lignes, non.
- En test, les absents sont ceux qui n'ont pas joué. En ligne, ce sont les forfaits annoncés, les joueurs à 50 % ou moins dans les compositions probables, ceux partis dans une autre équipe, et ceux qui ont manqué les 3 derniers matchs. Sans aucun forfait nouveau (seuls les joueurs déjà absents au match précédent sont connus, 64 % des absences) : AUC 0,586, erreur plus basse que la version 1 64 % des soirs, 4 premières lignes à 67,9 %. En se contentant de recopier les absents de la veille, retours compris, le gain disparaît : il faut un relevé des blessures à jour.

## Cotes et simulation
- `lib/cotes.js` : meilleure cote de chaque ligne publiée, chez les opérateurs agréés par l'ANJ seulement (liste en tête du fichier). Paris Hub relève les cotes à partir de la publication ; la tâche `cotes` (à chaque `xtick`, ou `/run?job=cotes`) recopie dans `algo_picks` la meilleure cote du premier relevé qui trouve la ligne (`odds`, `odds_book`, `odds_at`, `odds_src`).
- Cette cote porte sur la ligne exacte : même joueur, même stat, même demi-point, même côté. Une cote enregistrée n'est jamais modifiée.
- Ligne que personne ne proposait à l'identique (près d'une sur deux) : cote estimée après le match, rangée dans `algo_estimations`, jamais dans `algo_picks`. Calcul dans `lib/cotes-marche.js`, à partir des vraies cotes des mêmes opérateurs sur le même joueur et la même stat, au premier passage après la publication. « Plus » : ligne droite entre 1 ÷ cote des deux seuils voisins. « Moins » : 1 + marge de l'opérateur − 1 ÷ cote du « Plus ». Puis la moyenne des opérateurs (la plus haute dépasse les vraies cotes). Erreur mesurée par `etude/cotes.mjs` et affichée sur la page. Pas de cote américaine : DraftKings et FanDuel ne sont pas agréés en France, et il leur manque aussi la plupart des « Moins ».
- `lib/cotes-lendemain.js` : à chaque `xtick`, cherche la cote des lignes jouées qui n'en ont pas (historique d'OddsPapi, ouvert après le match), trois essais au plus, un par jour. Ligne exacte retrouvée : `odds_src = 'historique'`. Sinon, estimation. Variable `ODDSPAPI_KEY` ; sans elle, l'étape ne fait rien. 4 requêtes par passage utile, sur 250 par mois (compte gratuit).
- `lib/cotes-historique.js` : même travail pour les soirs passés (cotes exactes d'avant le 25 déc. 2026, estimations jusqu'au 1er janv. 2027). Fichier généré par `etude/cotes.mjs`.
- Une cote estimée est toujours nommée comme telle (résultats, CSV, simulation) et n'apparaît jamais sur `/algo`.
- Simulation (`/fiabilite`) : une unité fictive par ligne, à partir de 30 lignes avec une cote, relevée ou estimée ; les deux totaux sont affichés séparément. Jamais d'euros, de lien vers un opérateur ni de promesse.
- Sous la cote d'une ligne : ce qu'elle demande pour finir à l'équilibre (1 ÷ cote) et la dernière estimation connue (`demande`, `lib/cotes.js`). L'aide « Comment lire une ligne » (`lib/lire-ligne.js`) prend une ligne du soir en exemple.
- `lib/cloture.js` : après le début de chaque match, note dans `algo_cloture` la dernière cote d'avant-match de chaque ligne publiée, lue dans le même registre. À comparer à `algo_picks.odds` : une cote qui baisse après la publication est bon signe. Mesure seulement, rien n'est affiché.
- Tests : `node --test`.

## Ce qui tourne tout seul
- `xtick` (toutes les 30 min, 8 h–21 h 30 UTC) publie les tweets NBA, un seul par passage. Heures de Paris (l'été, la tâche commence à 10 h : les tweets du matin partent à 10 h et 10 h 30) :

  | Heure | Tweet | Aperçu à la main |
  |---|---|---|
  | 9 h | Les Français de la nuit | `xfr` |
  | 10 h | Réponse au sondage de la veille | `xpollanswer` |
  | 11 h, le lundi | Bilan de la semaine | `xalgoweek` |
  | 17 h | Top TTFL du soir | `xttfl` |
  | 17 h 30 | Résultats des lignes de la veille | `xalgorecap` |
  | 18 h | Lignes du soir | `xalgo` |
  | 19 h | Sondage en quatre tranches | `xpoll` |

  Si le premier match commence tôt (Noël, Paris, Manchester), le top TTFL part 1 h 30 avant et les lignes 1 h avant. Un tweet de nouveauté part seulement quand rien d'autre n'est publié au même moment.
- Jamais deux fois le même tweet : chaque envoi est réservé dans la table `x_envois` (une clé par tweet et par jour). Pour en republier un à la main, effacer sa ligne.
- Images : couleurs et formes du site, dans `C` (`lib/xpost.js`) et `cadre` (`lib/xcards.js`). La mention « Stats : NBA.com » est exigée par les conditions de NBA.com (article 9).
- Aperçu sans publier : `/run?job=xfr&key=CRON_SECRET` ; `&day=AAAA-MM-JJ` pour une autre date (`xfr`, `xttfl` et `xalgorecap`), `&post=1` pour publier.
- Relevés : statistiques des tweets après 20 h, votes des sondages (`x_poll.votes`), abonnés une fois par jour (`x_account`).
- Ton des tweets et des images : positif. On ne demande ni n'annonce jamais quelle ligne va rater ; « ratés compris » est permis, c'est de la transparence. Les résultats montrent toutes les lignes, ✅ ou ❌, avec le total complet. `npm test` vérifie les mots interdits et les hashtags.
- Hashtags, deux par tweet : `#NBA` et l'équipe du joueur (`NBA_TAGS`, `lib/xcards.js`) pour les Français et la réponse au sondage, `#TTFL #NBA` pour le top TTFL, `#NBA #TeamParieur` pour les lignes, les résultats, le bilan et le sondage.
- Test en cours : question ou joueur en forme à la fin du top TTFL, noté dans `x_cards.variant`.
- Ne partent plus tout seuls : cartes de séries (`xcards-nba`).
- `daily` (9 h UTC) et `evening` (21 h UTC) : calendrier, feuilles de match, blessures, séries, lignes gardées par match. Une étape en panne n'arrête pas les autres ; la tâche finit en erreur et Neon la relance. `daily` efface aussi les données arrivées à leur durée de conservation (`/confidentialite`).
- Vérification de 22 h 30 (`lib/maj.js`) : au premier `xtick` à partir de 22 h 25, heure de Paris, les lignes publiées dont le match n'a pas commencé sont recalculées avec les blessures et compositions du moment. Le résultat va dans `algo_maj` et s'affiche sous la ligne si l'estimation bouge d'au moins 3 points. `algo_picks` et le bilan ne changent jamais.
- Le Défi du soir est arrêté depuis le 14 nov. 2026 : `/defi`, `/collection` et `/album` renvoient vers `/algo`.

## Publicité et pages légales
- Tout est éteint par défaut. Réglages dans la table `site_config` (voir l'en-tête de `lib/ads.js`) : `adsense_client`, `adsense_slots`, `interstitiel`, `editeur`, `hebergeur`.

## Base
- `migrations/` : scripts à exécuter une fois sur la base avant de publier la version correspondante.

Légal (ANJ) : statistiques informatives, repère « 18+ » sur les lignes et les résultats, mention « pas un conseil de pari » en pied de page. Cotes d'opérateurs agréés seulement, sur `/algo` et `/fiabilite`, jamais dans les tweets, les images ni l'accueil.
