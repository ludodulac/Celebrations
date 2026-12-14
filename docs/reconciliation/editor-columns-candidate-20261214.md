# Candidat isolé — texte, alignement des colonnes et duplication

Prolonge le [correctif de mise en forme](rich-text-candidate-20261214.md), lui-même fondé sur la version réellement en ligne (`a4a32c2`, Worker Cloudflare `03b9e2d7-ff76-4b2e-83a0-aade9c13b698`). Aucune publication, modification de contenu ou migration.

- **Justifié** : traité comme une valeur d’alignement de paragraphe par l’éditeur et par le rendu public et membre. Les règles de filtrage HTML et la politique CSP restent inchangées.
- **Dupliquer le bloc entier** : même commande que pour un élément individuel. La copie garde le contenu, les réglages, les règles de visibilité et les références aux médias, mais chaque bloc et sous-bloc reçoit un identifiant indépendant. Les médias ne sont pas recréés. L’enregistrement suit le même circuit que les modifications de blocs existantes.
- **↕ Disposition** : un seul endroit par colonne pour régler l’alignement vertical et la marge haute sur ordinateur, sans changer l’ordre du contenu. La marge conserve le champ enregistré et le comportement responsive déjà présents. Pour aligner uniquement une photo à hauteur d’un titre au milieu d’une colonne, utiliser une rangée dédiée à ces deux éléments plutôt que déplacer toute la colonne.

## Vérification

Jeu de pages fictives dans Miniflare : connexion administrateur, titre centré et coloré, justification, ordre des textes conservé en changeant la marge, duplication et identifiants distincts, sauvegarde puis lecture du brouillon et du rendu visiteur. Comparaison des styles calculés sur ordinateur et petit écran émulé. Le script reproductible est `scripts/test-rich-text-worker-browser.mjs`.

La disposition réelle de la page « Préparation » n’a pas été modifiée ni vérifiée avec une session administrateur en production. Pas de test sur un téléphone physique, dans Edge ou dans Safari natif.
