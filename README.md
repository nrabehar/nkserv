# nkserv

Plateforme de déploiement auto-hébergée et multi-utilisateur. Chacun déploie depuis Git, une image Docker, un fichier
Compose ou une base de données, dans les limites de son abonnement mensuel.

Un projet contient des environnements (`production` au départ), et chaque environnement ses services, ses variables
et son réseau privé. La conception est décrite dans [docs/refonte.md](docs/refonte.md).

## Démarrer en local

Il faut Node.js 24 ou plus et Docker 28 ou plus (Docker Desktop convient).

```sh
npm install
npm run setup       # crée .env avec des secrets aléatoires
npm run db:up       # PostgreSQL de développement, 127.0.0.1:5444
npm run migrate
npm run seed        # offres et deux comptes de test
npm run build:web
npm run platform    # http://localhost:4000
npm run agent       # dans un second terminal
```

Les mots de passe de test sont écrits dans `data/comptes-dev.txt`. Les applications publiées répondent sur
`http://<nom>.apps.localhost:8088`.

## Accès perdu

L'administrateur rend l'accès aux autres comptes depuis Administration : nouveau mot de passe ou retrait de la double
authentification. S'il a perdu le sien, lancer sur le serveur de la plateforme :

```sh
npm run reset-access -- adresse@exemple.org
```

## Variables et builds

Sans Dockerfile, le mode Automatique reconnaît l'application :

| Fichier trouvé                                                                         | Construction                                                                |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `composer.json`, `index.php`                                                           | PHP 8.4 et Apache                                                           |
| `go.mod`                                                                               | Go, binaire seul dans l'image                                               |
| `requirements.txt`, `uv.lock`, `poetry.lock`, `Pipfile`, `pyproject.toml`, `manage.py` | Python 3.13 : la ligne `web:` du `Procfile`, sinon Django, FastAPI ou Flask |
| `package.json` avec un script `start`                                                  | Node 24, avec npm, pnpm, yarn ou bun selon le fichier de verrouillage       |
| `package.json` avec un script `build` sans `start`                                     | Site construit (Vite, Astro…) puis servi par Nginx                          |
| `index.html`                                                                           | Site statique                                                               |

L'application doit écouter sur le port donné par la variable `PORT`.

Les variables d'un service Git sont aussi transmises à son build. Le modèle Node les lit sans les laisser dans l'image.
Un Dockerfile du dépôt les demande avec `ARG NOM`, et la valeur reste alors dans l'historique de l'image.

## Partager, automatiser, piloter

- **Environnements** : les réglages d’un projet en créent, vides ou copiés d’un autre. Une variable du service
  remplace celle de l’environnement, qui remplace celle du projet. Un service se déplace d’un environnement à l’autre.
- **Équipes** : dans les réglages d’un projet, « Membres » ajoute un compte existant. Le développeur déploie, redémarre,
  modifie les variables et ouvre un terminal. Le lecteur voit l'état et les journaux, sans les secrets. Les ressources
  restent comptées au propriétaire.
- **Compose** : écrit dans l’interface, ou suivi dans un dépôt et relu à chaque déploiement avec les fichiers qu’il monte.
  Les `${NOM}` viennent de l’onglet Environnement. `build:` construit les images. Les options sans effet ici (réseaux, noms de
  conteneurs, étiquettes…) sont citées dans le journal ; celles qui donnent accès au serveur sont refusées.
- **Tâches planifiées** : commande avant chaque déploiement, tâches planifiées (heures en temps universel), aperçu par
  demande de fusion.
- **GitHub** : « Connecter GitHub », dans la source d'un service, suffit. La première fois, un administrateur valide la création de l'application GitHub de la plateforme, sans recopier de clé. Ensuite, chacun choisit son compte, son dépôt et sa branche dans des listes. Le déploiement à chaque push demande que la plateforme soit accessible depuis Internet.
- **GitLab** : la page Intégrations enregistre un jeton, puis les dépôts se choisissent dans une liste.
- **Alertes et sauvegardes** : e-mail ou webhook (Slack, Discord, Teams, Google Chat, Telegram, ntfy…) ; copie des sauvegardes vers un stockage compatible S3.
- **Bases de données** : PostgreSQL, MySQL, MariaDB, MongoDB et Redis, en plusieurs versions choisies à la création.
- **Copies** : « Dupliquer » recrée un service ou un projet, à l’arrêt et avec des volumes vides.
- **Fichiers** : la partie Fichiers de l’onglet Général pose des fichiers de configuration dans le conteneur, sans reconstruire l’image.
- **Volumes** : la partie Volumes et sauvegardes sauvegarde et restaure chaque volume. La restauration arrête le service, remplace
  le contenu du volume puis le redémarre.
- **Création** : un service se crée avec son nom et son type ; la source se règle ensuite dans le service.
- **Domaines** : aucun n’est créé d’office. Un service est en ligne quand vous en ajoutez un, saisi ou généré
  (sans nom de domaine à vous, sous `<adresse>.sslip.io`).
- **Mise en ligne** : choisir un modèle, une image ou un dépôt suffit. Le premier projet, l’adresse et le premier
  déploiement suivent tout seuls, et nkserv trouve le port si l’application n’écoute pas sur celui prévu.
- **Relier une base** : clic droit sur une carte, « Relier à… ». L’application reçoit l’adresse et redémarre avec.
- **Votre domaine** : nkserv donne les enregistrements DNS à créer, les relit tout seul et prévient quand c’est bon.
- **Domaines** : page de maintenance, redirections de chemins, et envoi des autres adresses vers l’adresse principale.
- **Registres privés** : la page Intégrations enregistre les identifiants utilisés pour télécharger les images.
- **Conseils de ressources** : l’aperçu d’un service propose une taille d’après la consommation mesurée. Il faut une
  journée de mesures pour proposer de réduire.
- **Import** : la partie Volumes et sauvegardes d’une base la remplit depuis l’adresse d’une base existante ou depuis un fichier
  d’export. Les tables de même nom sont remplacées, après une sauvegarde automatique.
- **Invitations** : l’administrateur crée un compte et transmet un lien valable 3 jours. Avec l’e-mail réglé,
  « Mot de passe oublié » envoie un lien valable 1 heure.
- **Mise en veille** : un service sans visite s'arrête après le délai choisi dans ses réglages, et la visite suivante le
  relance. Les aperçus qui ont une adresse dorment après une heure. Une base ne dort jamais.
- **Monorepo** : un push ne redéploie que les services dont le dossier contient un fichier modifié.
- **Comptes** : la page Compte liste les appareils connectés et permet de les déconnecter. L'administrateur peut
  supprimer un compte, avec ses applications et ses données.
- **Mises à jour** : Administration détecte les nouvelles versions et les installe.
- **Abonnement en ariary** : prix au mois, sans prestataire de paiement. L'administrateur indique ses numéros (MVola,
  Orange Money, banque), le client choisit une offre et une durée, envoie l'argent puis déclare la référence.
  L'offre s'active quand l'administrateur valide. Sept jours après la fin sans paiement, les applications s'arrêtent
  et les données restent.
- **Exploitation** : Accueil résume l'état, Conteneurs montre ce qui tourne avec sa consommation, Requêtes liste les
  dernières visites reçues, Planifications réunit les tâches et les sauvegardes programmées.
- **Journaux** : période, nombre de lignes, conteneur, erreurs seules, pause et copie.
- **Étiquettes** : dans les réglages d’un projet, pour filtrer la liste.
- **Certificats** : Let's Encrypt par défaut, ou le vôtre sur un domaine.
- **Entretien du serveur** : place occupée, retrait des images inutilisées et redémarrage du proxy.
- **Ligne de commande** : créer un jeton dans Intégrations, puis `node cli/nkserv.ts login <adresse> <jeton>`.
  `npm link` installe la commande `nkserv`.
- **Venir de Dokploy** : Administration reprend comptes, projets, données et application GitHub, puis supprime Dokploy. Voir [docs/dokploy.md](docs/dokploy.md).

## Fonctionnement

```
navigateur ──> plateforme (Fastify, PostgreSQL) <──WebSocket── agent ──> Docker
visiteur ────> Traefik ───────────────────────────────────────────────> applications
```

- La **plateforme** gère les comptes, les quotas, la file de déploiement et les abonnements. Elle n'a pas accès à Docker.
- L'**agent** tourne sur chaque serveur et est le seul à parler à Docker. C'est lui qui ouvre la connexion.
- **Traefik** lit sa configuration auprès de la plateforme toutes les deux secondes.

Un utilisateur n'accède jamais à Docker directement : images, Compose, journaux, terminal et volumes passent par la
plateforme, qui contrôle chaque demande.

## Organisation du code

| Dossier                    | Contenu                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `src/platform/core/`       | Configuration, base, erreurs, validation, chiffrement, contrôle de propriété               |
| `src/platform/modules/`    | Un dossier par domaine : `billing`, `deployments`, `quotas`, `services`…                   |
| `src/platform/migrations/` | Schéma SQL, appliqué dans l'ordre des noms                                                 |
| `src/agent/`               | `docker/` (client), `build/` (constructions), `runtime/` (conteneurs, limites, mesures)    |
| `src/shared/types.ts`      | Messages échangés entre la plateforme et l'agent                                           |
| `web/`                     | Interface React (workspace npm `@nkserv/web`), Tailwind et shadcn/ui                       |
| `web/src/features/`        | Un dossier par écran : `overview`, `new-service`, `service`, `billing`, `account`, `admin` |
| `web/src/components/`      | `ui/` (shadcn, généré), `common/` (briques de nkserv), `layout/` (menu et en-tête)         |
| `web/src/{api,hooks,lib}/` | Accès à l'API, hooks, fonctions pures                                                      |
| `test/unit/`, `test/e2e/`  | Tests rapides ; tests avec de vrais conteneurs                                             |

Règles à garder :

- Un fichier `*.routes.ts` lit la requête et répond. La logique va dans un `*.service.ts` du même module.
- Toute ressource d'un utilisateur se lit avec `findOwned`, qui filtre par propriétaire. Seules les routes ouvertes
  aux membres d'un projet utilisent `findShared`, avec le rôle minimal.
- Tout ce qui réserve des ressources passe par `lockUser` puis `assertServiceFits`, dans la même transaction.
- Une adresse donnée par un utilisateur s'appelle avec `fetchPublicUrl` ou `publicFetch`, jamais avec `fetch`.
- Le schéma change par une nouvelle migration, jamais en modifiant une migration appliquée.

### Interface

- `npm run dev:web` recharge à chaud et relaie l'API vers la plateforme sur le port 4000.
- Un composant shadcn s'ajoute avec `npx shadcn@latest add <nom>`, lancé dans `web/`.
- La couleur sert aux états, toujours avec une icône et un texte.
- Chaque écran et chaque onglet a sa propre adresse.
- Ne pas faire taper ce qui peut être choisi, proposé, généré, détecté, importé ou collé : `PickInput`, `PresetSelect`,
  `EnvEditor`, `FileButton`, `PasteButton` et `lib/suggest.ts` servent à cela.

## Vérifier

```sh
npm run check       # types, lint, format et tests unitaires
npm run test:e2e    # environ dix minutes ; plateforme et agent arrêtés
node --env-file=.env --test test/features/extended.test.ts   # les autres fonctionnalités, avec de vrais conteneurs
```

Le test de bout en bout remet à zéro le compte `demo@nkserv.test`. Ne pas le lancer sur une base de production.

## Mettre en production

Sur un serveur Linux neuf :

```sh
curl -fsSL https://raw.githubusercontent.com/nrabehar/nkserv/main/deploy/get.sh | sudo bash
```

Puis ouvrir le lien affiché, créer le compte, et régler le domaine dans Administration.

Voir [docs/production.md](docs/production.md).

## Origine de l'interface

La disposition et les couleurs des écrans suivent Dokploy v0.32 (Apache 2.0) ; voir [NOTICE](NOTICE). nkserv n'est pas affilié à Dokploy.
