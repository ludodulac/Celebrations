# Mise en forme des textes : recette isolée du 14 décembre 2026

**Aucun déploiement.** Source de départ : `a4a32c27ef067bcd06be2bd9b79ad8f8d4d3fc95`, branche `fix/mobile-cover-full-width`, non `main`. Cloudflare : Worker `celebrations-exit-production`, déploiement `07b16e00-706c-4547-8b25-066a4ee70402`, version `03b9e2d7-ff76-4b2e-83a0-aade9c13b698` à 100 % lors du contrôle. Aucun contenu, compte, droit, bouton Valider/Annuler/Enregistrer, ni donnée D1/R2 de production modifié. Les écritures de recette sont sur D1/R2 jetables, sans requête vers le site réel.

## Ce qui a changé

- Les niveaux de titres sont enregistrés comme `h1`, `h2`, `h3`, non simulés par des tailles. Comme dans un traitement de texte, le type et l’alignement s’appliquent aux paragraphes touchés. Taille, couleur, gras, italique et soulignement s’appliquent aux caractères sélectionnés. Les styles indépendants sont conservés.
- La barre lit la sélection actuelle et distingue une propriété uniforme d’un état mixte. Les trois boutons de style reflètent leur état. Les menus et le sélecteur de couleur gardent uniquement une sélection du bloc actif. Changer de bloc ou fermer le menu invalide l’ancienne sélection.
- L’éditeur stocke des paragraphes et des segments de texte dont les propriétés sont indépendantes : changer trois fois la taille, par exemple, remplace la taille précédente. Le moteur visiteur restitue catégories, tailles, couleurs, alignements, retours et marques autorisées. Les anciennes tailles (14, 16, 18, 20, 24, 28, 32, 40 px) continuent à être lues.
- La politique de sécurité du site a aussi révélé un second défaut : Chromium pouvait vider la représentation CSS d’une balise HTML analysée sous politique stricte. La lecture se fait désormais sur les seules déclarations autorisées, puis chaque valeur validée est reconstruite par les API du navigateur. Les balises, attributs et styles non autorisés ne sont pas injectés. Pas d’assouplissement de la politique de sécurité.
- Styles anciens : un format encore présent dans `rich` ou dans un champ de bloc est lisible sans migration. Les titres déjà explicitement renseignés restent des titres. Un ancien fragment uniquement marqué « 24 px » reste à 24 px, sans déduction de type. Un style absent des données enregistrées ne peut pas être reconstitué automatiquement.

## Contrôles effectués

| Contrôle | Résultat |
|---|---|
| Tests Node (stockage et publication, rendu, accès privé/public, révisions et conflits) | 117 réussis, 3 échecs historiques reproduits au commit de production non modifié : deux attentes M009-A sur des routes/fixtures anciennes et un test relatif à un ancien workflow absent. Aucun nouvel échec. |
| Chromium 158, 1280 et 390 px ; WebKit WPE 26.5, 1280 et 390 px | Connexion administrateur fictive, sélections H1/H2/H3 et mixtes, sauvegarde réelle en R2 local, relecture dans un contexte vierge et rendu visiteur. Le segment à 28 px et l’alignement centré sont présents dans la requête, le document stocké, l’éditeur rechargé et les styles calculés chez le visiteur. Brouillon témoin invisible au public et route brouillons inaccessible sans connexion. Médiathèque et réglages s’affichent. |
| Chromium 158 et Google Chrome for Testing 159, 1280, 768 et 360 px | Sous politique CSP stricte : Normal → H1 → H2 → H3 → Normal, 32 → 16 → 24, gras/italique/soulignement sur des fragments, couleurs successives, alignements et état mixte. Comparaison des styles calculés éditeur/visiteur et conservation de deux retours et des espaces. |
| Espace privé | Test API local avec identité approuvée : H3, taille, couleur, marques, blancs et retours conservés. Une requête anonyme ne reçoit aucun texte privé. Pas de connexion membre dans un navigateur physique. |
| Firefox natif/Gecko et Edge natif | Binaires essayés, environnement de test bloquant au lancement de la session ; pas de validation fonctionnelle sur ces deux navigateurs. |
| Safari natif, appareils physiques et boîte de couleur du système | WebKit Linux testé, pas Safari macOS/iOS, pas d’appareil physique. Sélection/couleur testées dans le navigateur, pas la boîte système au doigt sur Android/iOS. |

La simulation dans un contexte de navigateur neuf vérifie que la mise en forme vient du serveur, et non de la mémoire du premier navigateur. Elle ne prétend pas simuler un ordinateur physique distinct. Le scénario de connexion membre ne doit pas être confondu avec la connexion administrateur. Les parcours existants d’enregistrement et de publication ne changent pas.

## Travail simultané et retour arrière

L’enregistrement garde le contrôle de révision existant. Deux changements sur des pages différentes se combinent ; deux changements divergents sur la même page déclenchent un conflit, sans écrasement silencieux. Éviter de travailler sur la même page au même moment. Avant une éventuelle publication, revérifier la version Cloudflare active et établir une fenêtre courte : demander aux administrateurs de finir et enregistrer leur page, puis de recharger l’éditeur après déploiement. Ne pas restaurer une base ni réécrire les textes. Le retour arrière consiste à remettre la seule version de Worker vérifiée au moment de la publication, sans restaurer D1/R2. Un ancien Worker peut de nouveau mal afficher les styles, mais les données ne doivent pas être écrasées.

Recette reproductible : `npm run test:reference`, `node --test tests/test-public-rich-text.mjs tests/test_m011b_private_content_integration.mjs`, `node scripts/test-editor-formatting-browser.mjs` (Python Playwright), puis `ENGINES=chromium,webkit WIDTHS=1280,390 node scripts/test-rich-text-worker-browser.mjs` (Playwright 1.62.1, Miniflare 4.20260730.0 et binaires installés localement). Le script de recette n’accède à aucun service de production.
