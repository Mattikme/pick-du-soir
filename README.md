# Pick du Soir

Site de stats NBA/NHL (séries / hit-rate) + publication automatique sur X. Fonction serverless Neon `pickdusoir`.

- `functions/index.js` : routes du site, tâches (`/run?job=...&key=CRON_SECRET`), publication X (cartes, bilans, sondage)
- `lib/` : stats (trends, site, nhl-site), cartes images (xcards.js, xpost.js), tweets pour les fans (xfans.js, ttfl-top.js), interface (ui.js)
- `publish.mjs` : publication de la fonction ; `dist/` est généré (esbuild)
- Variables nécessaires (jamais dans le dépôt) : DATABASE_URL, CRON_SECRET, clés X

Build : `npx esbuild functions/index.js --bundle --minify --platform=node --target=node24 --format=esm --loader:.txt=text --outfile=dist/index.mjs`

Tests : `npm test` (textes des tweets : longueur, noms, mots interdits ; ni base ni réseau)

## Lignes du soir (Plus/Moins)
- NBA seulement depuis le 16 nov. 2026 (tirs cadrés NHL non proposés en France) : `/algo?sport=nhl`, `/matchs-nhl-ce-soir` et `/nhl/match/...` redirigent (301) ; plus de tweets ni de sondage NHL. Le modèle NHL reste dans le code.
- `lib/lignes.js` : ligne de référence au demi-point par joueur et par stat, probabilité Plus/Moins, sélection du soir. `lib/algo.js` : suivi public (table `algo_picks`).
- `lib/lignes-model.js` : coefficients générés par `etude/lignes.py` (ne pas modifier à la main).
- Réentraîner : `DATABASE_URL=... node etude/dump.mjs`, puis `python3 etude/lignes.py nba v` et `python3 etude/lignes.py nhl v`, `node etude/assemble.mjs .` (écrit `lib/lignes-model.js`), et vérifier avec `node etude/parite.mjs nba .` puis `nhl` (0 écart attendu). Tout cela est enchaîné par `etude/reentrainement.sh`, lancé chaque semaine par GitHub Actions (tenté deux fois par jour, exécuté si le dernier réentraînement date de plus de 6 jours) (`.github/workflows/reentrainement.yml`, secret `DATABASE_URL` requis) : le modèle n'est publié que si les contrôles de `etude/controle.mjs` passent, et l'ancienne version est remise en ligne si le site ne répond plus correctement.
- Test hors échantillon (janv.–nov. 2026) : 4 premières lignes du soir réussies à 66,6 % en NBA (464 lignes) et 64,3 % en NHL (516 lignes).

## Pages match et fiches joueur (SEO)
- `lib/match-pages.js` : une page par match (`/match/AAAA-MM-JJ/ext-dom`, `/nhl/match/...`) avec les lignes des deux équipes ; bloc « Sa ligne du soir » des fiches joueur (titre « [Joueur] stats ce soir : Plus ou Moins X points »).
- `lib/programme.js` : pages « Matchs NBA ce soir » (`/matchs-nba-ce-soir`) et NHL (`/matchs-nhl-ce-soir`), programme du prochain soir en heure de Paris avec un lien vers chaque page match ; bandeau sur les accueils NBA/NHL et lien en pied de page.
- Les lignes de tous les joueurs d'un soir viennent de `nightBoard()` (`lib/lignes.js`, gardé 10 min en mémoire). Sitemap : matchs NBA de J-3 à J+2, joueurs de la saison en cours avec `lastmod` (date du dernier match).

## Ce qui tourne tout seul
- `xtick` (toutes les 30 min, 8 h–21 h UTC) publie les tweets NBA. Heures de Paris :

  | Heure | Tweet | Aperçu à la main |
  |---|---|---|
  | 9 h | Les Français de la nuit | `xfr` |
  | 10 h | Réponse au sondage de la veille | `xpollanswer` |
  | 11 h, le lundi | Bilan de la semaine | `xalgoweek` |
  | 17 h | Top TTFL du soir | `xttfl` |
  | 18 h | Lignes du soir | `xalgo` |
  | 19 h | Sondage en quatre tranches | `xpoll` |

  Si le premier match commence tôt (Noël, Paris, Manchester), le top TTFL part 1 h 30 avant et les lignes 1 h avant. Un tweet de nouveauté part seulement quand rien d'autre n'est publié au même moment.
- Aperçu sans publier : `/run?job=xfr&key=CRON_SECRET` ; `&day=AAAA-MM-JJ` pour une autre date (`xfr` et `xttfl`), `&post=1` pour publier.
- Relevés : statistiques des tweets après 20 h, votes des sondages (`x_poll.votes`), abonnés une fois par jour (`x_account`).
- Test en cours : `#TTFL` un jour sur deux, noté dans `x_cards.variant`. `#TeamParieur` reste sur les lignes du soir seulement.
- Ne partent plus tout seuls : cartes de séries (`xcards-nba`), bilan quotidien des lignes (`xalgorecap`).
- `daily` / `evening` : calendrier, feuilles de match, blessures, séries.
- Le Défi du soir est arrêté (14 nov. 2026) : `/defi`, `/collection` et `/album` renvoient vers `/algo` ; le code reste dans `lib/game.js`.

## Publicité et pages légales
- Tout est éteint par défaut. Réglages dans la table `site_config` (voir l'en-tête de `lib/ads.js`) : `adsense_client`, `adsense_slots`, `interstitiel`, `editeur`, `hebergeur`.
- `/ads.txt`, `/mentions-legales`, `/confidentialite` sont servis par la fonction.

## Base
- `migrations/` : scripts à exécuter une fois sur la base avant de publier la version correspondante.

Légal (ANJ) : stats informatives, pas de cotes, mention « Stats informatives, pas un conseil de pari. »
