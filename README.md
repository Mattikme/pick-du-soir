# Pick du Soir

Site de statistiques NBA et NHL (www.pickdusoir.fr) et publications automatiques du compte X. Tout tourne dans une seule fonction Neon, `pickdusoir`.

## Où est quoi
- `functions/index.js` : tâches planifiées, publications sur X, outils protégés (`/run`, `/stats`, `/xpng`). Toutes les autres adresses passent par `lib/web.js`.
- `lib/web.js` : adresses du site, redirections, cache d'une minute, en-têtes de sécurité, mesure d'audience, boîte à idées. **Ajouter une page** : écrire une fonction qui renvoie `page({…})`, l'ajouter dans `PAGES`, puis dans `lib/plan.js` (plan du site) et `PIED` (`lib/layout.js`).
- `lib/pages-*.js` : une page ou une famille de pages par fichier. `lib/layout.js` : gabarit, menus, balises de partage. `lib/ui.js` : cartes, graphiques, listes. `lib/format.js` : dates, heures de Paris, noms et couleurs d'équipes.
- `lib/pages-fans.js` et `lib/fans.js` : pages à partager (Français de la nuit, blessés du soir, TTFL ce soir, Paris et Manchester). Ni ligne, ni cote, ni mot de pari sur ces pages. La liste des Français est dans `lib/fans.js`. Tests : `node --test`.
- `lib/lieux.js` : matchs délocalisés, à compléter chaque été. `lib/injury-fr.js` : brèves de blessures en français et statut d'un joueur pour une soirée. En journée, `xtick` refait le relevé des absents NBA s'il a plus de 45 minutes.
- `assets/` : styles, script du navigateur, polices et icônes, embarqués dans le site à la construction. Aucun script ni style ne vient d'ailleurs (politique de sécurité `CSP` dans `lib/web.js`) : pas de script écrit dans une page.
- `lib/soir.js` (matchs et lignes de la prochaine soirée), `lib/saison.js` (moyennes, rangs, classements), `lib/bilan.js` (résultats des lignes publiées), `lib/pourquoi.js` (ce qui fait pencher une estimation).
- `lib/jobs.js`, `lib/nhl.js` : récupération des matchs, feuilles de match et blessures. `lib/xcards.js`, `lib/xpost.js`, `lib/site.js` : images et textes pour X.

## Construire et mettre en ligne
- `npm ci`, puis `npm run build` : tout le site dans `dist/index.mjs`.
- `node publish.mjs <fichier contenant l'adresse de la base>` : essaie les pages principales avec les vraies données, garde la version en ligne sous l'identifiant `prev`, puis publie dans la table `code_bundle`. Le site prend la nouvelle version en 20 secondes. `--essai` : essayer sans publier. `--retour` : remettre la version précédente.
- Fusionner sur GitHub ne met pas en ligne tout de suite, mais le réentraînement hebdomadaire construit et publie `main` : ce qui est fusionné finit donc en ligne.
- `functions/loader.js` est le seul code déployé dans la fonction Neon. Le modifier demande de redéployer la fonction.
- Variables nécessaires, jamais dans le dépôt : `DATABASE_URL`, `CRON_SECRET`, clés X.

## Lignes du soir (Plus / Moins)
- NBA seulement depuis le 16 nov. 2026 (tirs cadrés NHL non proposés en France). Le modèle NHL reste dans le code.
- `lib/lignes.js` : ligne de référence au demi-point par joueur et par stat, probabilité Plus/Moins, sélection du soir. `lib/algo.js` : suivi public (table `algo_picks`). Le calcul doit rester identique à `etude/lignes.py` : `etude/parite.mjs` le vérifie.
- `lib/lignes-model.js` : coefficients générés par `etude/lignes.py` (ne pas modifier à la main).
- Réentraîner : `DATABASE_URL=... node etude/dump.mjs`, puis `python3 etude/lignes.py nba v` et `python3 etude/lignes.py nhl v`, `node etude/assemble.mjs .` (écrit `lib/lignes-model.js`), et vérifier avec `node etude/parite.mjs nba .` puis `nhl` (0 écart attendu). Tout cela est enchaîné par `etude/reentrainement.sh`, lancé chaque semaine par GitHub Actions (`.github/workflows/reentrainement.yml`, tenté deux fois par jour, exécuté si le dernier réentraînement date de plus de 6 jours, secret `DATABASE_URL` requis). Le modèle n'est publié que si les contrôles de `etude/controle.mjs` et l'essai des pages passent ; la version précédente est remise en ligne si le site ne répond plus correctement.
- Test hors échantillon (janv.–nov. 2026) : 4 premières lignes du soir réussies à 66,6 % en NBA (464 lignes) et 64,3 % en NHL (516 lignes).

## Ce qui tourne tout seul
- `xtick` (toutes les 30 min, 8 h–21 h UTC) : lignes du soir NBA vers 18 h (heure de Paris), bilan du lendemain, sondage et sa réponse, tweet de nouveauté, relevé des statistiques des tweets, et le lundi le bilan de la semaine (`xalgoweek`).
- `daily` (9 h UTC) et `evening` (21 h UTC) : calendrier, feuilles de match, blessures, séries, lignes gardées par match. Une étape en panne n'arrête pas les autres ; la tâche finit en erreur et Neon la relance. `daily` efface aussi les données arrivées à leur durée de conservation (`/confidentialite`).
- Le Défi du soir est arrêté depuis le 14 nov. 2026 : `/defi`, `/collection` et `/album` renvoient vers `/algo`.

## Publicité et pages légales
- Tout est éteint par défaut. Réglages dans la table `site_config` (voir l'en-tête de `lib/ads.js`) : `adsense_client`, `adsense_slots`, `interstitiel`, `editeur`, `hebergeur`.

## Base
- `migrations/` : scripts à exécuter une fois sur la base avant de publier la version correspondante.

Légal (ANJ) : statistiques informatives, repère « 18+ » sur les lignes et les résultats, mention « pas un conseil de pari » en pied de page.
