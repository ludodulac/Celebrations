# Célébrations — point d'entrée

Lire d’abord la [référence opérationnelle dans le README](README.md#référence-opérationnelle-vérifiée-le-4-décembre-2026). Elle distingue la source exacte publiée, la branche de maintenance et les références historiques. Vérifier la version Cloudflare active avant de prendre un commit comme base.

Le backend actif utilise Cloudflare D1 et R2. Les fichiers historiques Supabase ne sont pas une instruction de réactiver Supabase. `migration/cloudflare/production-worker.mjs` est le point d'entrée ; `migration/cloudflare/app/` contient les modules métier, sécurité, application, persistance et styles. Modifier `editor-demo-client-source.js`, puis régénérer avec `node scripts/build-m019-editor-client.mjs`.

Contrôles hors ligne : `npm ci --ignore-scripts`, `npm run test:reference`, `npm run build:reference`, `python scripts/build_production_assets.py`, `python scripts/audit_production_supabase_paths.py`.

Ne pas publier, migrer D1, écrire dans R2 ni modifier les comptes pour vérifier une correction de code. Utiliser le workflow de validation hors ligne pour les tests. Les workflows de livraison sont distincts et ne s’exécutent qu’avec leur déclencheur explicite, après accord du propriétaire. Une future correction intentionnelle du programme nécessite de réviser le manifeste de référence avec justification : ne jamais modifier son empreinte seulement pour faire passer le contrôle.
