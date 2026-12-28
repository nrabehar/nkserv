# nkserv

Plateforme de déploiement auto-hébergée et multi-utilisateur. Chacun déploie depuis Git, une image Docker, un fichier
Compose ou une base de données, dans des limites fixées par l'administrateur. L'usage est mesuré, facturé et plafonné.

## Démarrer en local

Il faut Node.js 24 ou plus et Docker 28 ou plus (Docker Desktop convient).

```sh
npm install
npm run setup       # crée .env avec des secrets aléatoires
npm run db:up       # PostgreSQL de développement, 127.0.0.1:5444
npm run migrate
npm run seed        # offres, prix et deux comptes de test
npm run build:web
npm run platform    # http://localhost:4000
npm run agent       # dans un second terminal
```

Les mots de passe de test sont écrits dans `data/comptes-dev.txt`. Les applications publiées répondent sur
`http://<nom>.apps.localhost:8088`.

## Fonctionnement

```
navigateur ──> plateforme (Fastify, PostgreSQL) <──WebSocket── agent ──> Docker
visiteur ────> Traefik ───────────────────────────────────────────────> applications
```

- La **plateforme** gère les comptes, les quotas, la file de déploiement et la facturation. Elle n'a pas accès à Docker.
- L'**agent** tourne sur chaque serveur et est le seul à parler à Docker. C'est lui qui ouvre la connexion.
- **Traefik** lit sa configuration auprès de la plateforme toutes les deux secondes.

Un utilisateur n'accède jamais à Docker directement : images, Compose, journaux, terminal et volumes passent par la
plateforme, qui contrôle chaque demande.

## Organisation du code

| Dossier | Contenu |
| --- | --- |
| `src/platform/core/` | Configuration, base, erreurs, validation, chiffrement, contrôle de propriété |
| `src/platform/modules/` | Un dossier par domaine : `billing`, `deployments`, `quotas`, `services`… |
| `src/platform/migrations/` | Schéma SQL, appliqué dans l'ordre des noms |
| `src/agent/` | `docker/` (client), `build/` (constructions), `runtime/` (conteneurs, limites, mesures) |
| `src/shared/types.ts` | Messages échangés entre la plateforme et l'agent |
| `web/` | Interface React (workspace npm `@nkserv/web`), Tailwind et shadcn/ui |
| `web/src/features/` | Un dossier par écran : `overview`, `new-service`, `service`, `billing`, `account`, `admin` |
| `web/src/components/` | `ui/` (shadcn, généré), `common/` (briques de nkserv), `layout/` (menu et en-tête) |
| `web/src/{api,hooks,lib}/` | Accès à l'API, hooks, fonctions pures |
| `test/unit/`, `test/e2e/` | Tests rapides ; tests avec de vrais conteneurs |

Règles à garder :

- Un fichier `*.routes.ts` lit la requête et répond. La logique va dans un `*.service.ts` du même module.
- Toute ressource d'un utilisateur se lit avec `findOwned`, qui filtre par propriétaire.
- Tout ce qui réserve des ressources passe par `lockUser` puis `assertServiceFits`, dans la même transaction.
- `usage_events` et `ledger` ne se modifient jamais : une correction est une nouvelle ligne.
- Le schéma change par une nouvelle migration, jamais en modifiant une migration appliquée.

### Interface

- `npm run dev:web` recharge à chaud et relaie l'API vers la plateforme sur le port 4000.
- Un composant shadcn s'ajoute avec `npx shadcn@latest add <nom>`, lancé dans `web/`.
- La couleur sert aux états, toujours avec une icône et un texte.
- Chaque écran et chaque onglet a sa propre adresse.

## Vérifier

```sh
npm run check       # types, lint, format et tests unitaires
npm run test:e2e    # environ cinq minutes ; plateforme et agent arrêtés
```

Le test de bout en bout remet à zéro le compte `demo@nkserv.test`. Ne pas le lancer sur une base de production.

## Mettre en production

Voir [docs/production.md](docs/production.md).
