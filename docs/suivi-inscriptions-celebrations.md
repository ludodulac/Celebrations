# Refonte des accès par inscription

Branche : `fix/celebration-enrollment-only`. Base de cette passe : `bd9d525`.
La branche n'est ni fusionnée ni déployée. Aucune migration D1 ou R2 n'est exécutée.

| Mission | État dans la branche |
| --- | --- |
| 1. Autorisations serveur | L'inscription à la célébration est requise avant la lecture des contenus réservés. Les tests couvrent les accès directs, les inscriptions révoquées, les médias et les traductions. |
| 2. Membres sans catégories | Le compte permanent et ses inscriptions se gèrent sans catégories. Les nouvelles versions ont deux publics possibles et ne requièrent aucune catégorie. Un changement de langue conserve les identifiants et droits de la version existante. |
| 3. Accès des blocs | L'éditeur n'offre plus de réglage d'accès sur les blocs ni les sections. Les nouveaux blocs héritent des droits de la page. Le réglage « masquer sur le site » reste indépendant. Les restrictions historiques subsistent jusqu'à la migration de la mission 6, y compris dans les colonnes et traductions. |
| 4–8. Autres missions | Hors de cette passe : pages standard, réglages des pages, migration, liens internes, validation de publication. |

## Condition avant la suppression des anciennes restrictions

Ne pas effacer un ancien droit dans une page publique : il pourrait rendre
public un texte, une traduction ou un média réservé. La migration doit
inventorier les pages, sections, blocs et médias historiques, puis identifier
les contenus à déplacer vers une page réservée. Si les droits d'une catégorie
historique couvrent seulement une partie des inscrits, la nouvelle règle
« tous les inscrits » élargit l'accès : traiter ces cas explicitement avant
de supprimer les anciennes catégories et relations. Garder les catégories de
classement des médias. La validation se fait sur une copie avant toute
intervention en production.

## Contrôles

La validation GitHub Actions de cette branche est hors ligne. Elle inclut les
tests d'autorisation, les versions privées et leurs traductions, le parcours
de l'administrateur dans le navigateur, et les vérifications MP3 existantes.
