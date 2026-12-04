# Célébrations des Archanges

Site public et administration pour préparer et diffuser les célébrations, les pages et les médias.

## Référence opérationnelle vérifiée le 4 décembre 2026

- **Code réellement en ligne :** [commit `089e1131`](https://github.com/ludodulac/Celebrations/commit/089e1131bf697d7dbe95c0ae47ab4a0bc2697f3d), déployé à 100 % sur le Worker `celebrations-exit-production`, version `53287826-71a6-4e5a-bc9e-792dabeddb55`. [Livraison vérifiée](https://github.com/ludodulac/Celebrations/actions/runs/47199441416) · [Validation hors ligne](https://github.com/ludodulac/Celebrations/actions/runs/47199441188).
- **Branche de maintenance actuelle :** `fix/celebration-enrollment-only`. Sa tête peut inclure des changements non publiés. Avant toute intervention, vérifier le Worker actif et identifier le commit de sa dernière livraison réussie.
- **Références historiques :** `main` est toujours la branche GitHub par défaut, mais ce n’est pas le code du site officiel. `production/celebrations-live` et `develop/celebrations-maintenance` décrivent d’anciennes livraisons. `reference/production-reconciled-20261126` reste la photographie de la réconciliation du 26 novembre, documentée dans [la référence historique](CELEBRATIONS-PRODUCTION-REFERENCE.md).

Aucune mise en production sans autorisation explicite. Tester les écritures sur des données fictives, hors production. Ne pas supprimer, renommer ni retargeter une branche sur la seule foi de son nom : vérifier les demandes de fusion ouvertes, les références de déploiement et conserver un repère de restauration avant tout nettoyage.

**Historique :** [registre des branches](docs/operations/BRANCHES-ET-LIVRAISONS.md) · [rapport de la mission 6](docs/finalisation/CELEBRATIONS-NETTOYAGE-06-2026-11-10.md) · [guide de transfert Cloudflare](docs/operations/TRANSFERT-CLOUDFLARE.md). Ces documents ne fixent pas la branche de départ actuelle.

## Commencer ici

- [Guide technique et d'exploitation historique — mission 17](docs/architecture/CELEBRATIONS-M17-GUIDE-TECHNIQUE-2026-11-09.md) : modules, routes, données, configuration, tests, sauvegardes et publication.
- [Architecture cible et invariants — mission 4](docs/architecture/MISSION-04-ARCHITECTURE-CIBLE-2026-11-07.md).
- [Sécurité des accès — mission 14](docs/audit/MISSION-14-SECURITE-2026-11-08.md).
- [Compatibilité avec l'ancien logiciel — mission 15](docs/audit/MISSION-15-NETTOYAGE-LEGACY-2026-11-08.md).
- [Procédure de release et risques résiduels — mission 16](docs/audit/MISSION-16-DEPLOIEMENT-ROLLBACK-2026-11-08.md).
- [Documentation des performances — mission 17](docs/audit/MISSION-17-DOCUMENTATION-PERFORMANCE-2026-11-09.md).

## Organisation de la version Cloudflare

| Emplacement | Responsabilité |
|---|---|
| `migration/cloudflare/production-worker.mjs` | Routeur Worker et compatibilité des anciens chemins |
| `migration/cloudflare/editor-demo-preparation-page.mjs` | Page d'administration, programme à huit étapes |
| `migration/cloudflare/editor-demo-client.mjs` | Assemblage JS de l'éditeur, modules de domaine et commandes |
| `migration/cloudflare/editor-trial-site-page.mjs` | Page destinée aux visiteurs |
| `migration/cloudflare/editor-publication-api.mjs` | Lecture de la projection publiée, publication explicite et médias |
| `migration/cloudflare/editor-server-draft-api.mjs` | Brouillons privés et sauvegarde avec contrôle de version |
| `migration/cloudflare/app/` | Domaine, commandes, adaptateurs R2, règles de sécurité et couches CSS |
| `tests/`, `scripts/` | Contrats de non-régression et essais Chromium isolés |

**L'éditeur et le site visiteurs ne doivent pas partager les brouillons privés.** Une page nouvellement créée reste en brouillon jusqu'à une action de publication autorisée. Les versions Worker et les sauvegardes Cloudflare exigent une validation indépendante avant toute mise en ligne.

## Développement sans production

Pour lancer les tests Node des missions M05–M16 (Node 22) :

```bash
node scripts/mission16_editor_regressions.mjs
node --test tests/test_mission16_release_rollback.mjs tests/test_mission17_public_media_merge.mjs
node scripts/mission17_media_merge_benchmark.mjs
```

Les tests avec navigateur utilisent Playwright Chromium, les réponses HTTP fictives et les scénarios `scripts/mission02-editor-reference-browser.mjs`, `scripts/mission11-drag-undo-browser.mjs` et `scripts/mission12-public-visitor-browser.mjs`. Le workflow M17 ajoute une comparaison directe avec le commit M16 figé.

**Aucune commande de publication n'est prévue dans cette procédure.** Les contrôles de rollback exact, de restauration de D1 et des binaires R2 restent des conditions bloquantes selon la mission 16.

---

## Historique GitHub Pages / Supabase

Le dépôt conserve des pages et ressources plus anciennes (`index.html`, `admin.html`, `public-*.js`, `admin-*.js`, `supabase-*.js`, `app-data.js`, `.github/workflows/pages.yml`). Ces fichiers participent à l'historique et aux compatibilités : **ne pas les supprimer sans un audit des consommateurs et des routes**.

La documentation historique décrivait Supabase comme stockage canonique de cette ancienne version. **Cela ne décrit pas à lui seul l'application Cloudflare** : elle utilise D1 pour les enregistrements historiques, un snapshot éditorial R2 et les médias historiques/nouveaux suivant leurs parcours. Consulter le guide M17 pour les distinctions exactes.
