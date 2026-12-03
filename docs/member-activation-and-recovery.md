# Activation et récupération dans Administration → Membres

- **Nouveau compte** : générer le lien d’activation depuis la fiche d’un membre inscrit à une célébration. Le message type et le lien sont prêts. Trois actions sont proposées : ouvrir le brouillon dans Gmail, copier le message complet, ou copier uniquement le lien. Aucun envoi automatique et aucun service d’e-mail côté serveur.
- **Invitation en attente** : renouveler le lien d’activation. Seul le dernier lien fonctionne. Chaque lien est à usage unique et valable 24 heures.
- **Ancien compte non rattaché** : vérifier indépendamment que la personne inscrite et l’ancien compte sont bien les mêmes. « Récupérer l’ancien compte » rattache le compte et produit un lien de réinitialisation. Le mot de passe n’est pas changé tant que le destinataire n’a pas utilisé ce lien, et les inscriptions ne sont pas modifiées.
- **Compte actif** : générer un nouveau lien de réinitialisation si nécessaire.

La récupération exige une session d’administration, une fiche inscrite, l’adresse exacte au moment de la confirmation et une méthode de vérification indépendante. Un lien, une invitation existante sur une autre fiche ou une demande de rapprochement en attente bloque la récupération directe. Le rattachement, sa trace et le jeton de réinitialisation sont écrits ensemble. Les jetons restent stockés uniquement sous forme d’empreinte.

**Retirer l’inscription** enlève l’accès à une seule célébration. **Révoquer l’accès** bloque la connexion sans effacer la fiche ni ses inscriptions. **Supprimer le membre** supprime, après confirmation, la fiche, ses inscriptions et le compte membre vérifié qui lui est associé. Les autres comptes, dont l’administration, restent séparés. En cas de conflit avec un ancien compte non rattaché, la suppression est bloquée plutôt que de supprimer un compte sur la seule base de son adresse.
