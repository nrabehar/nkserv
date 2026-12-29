# Refonte de nkserv : analyse et conception

Rédigé le 29 décembre 2026, avant de toucher au code.

## Ce que montrent les références

| Plateforme | Ce qu'on en retient |
| --- | --- |
| [Dokploy](https://docs.dokploy.com/docs/core/environments) | Projet, puis environnement, puis service. Chaque environnement a ses services et ses variables. Sélecteurs de projet et d'environnement dans l'en-tête. |
| [Vercel](https://vercel.com/changelog/dashboard-navigation-redesign-rollout.md) | Menu latéral qui garde la même forme à tous les niveaux. Le projet agit comme un périmètre. |
| [Render](https://render.com/docs/platform-features-by-plan) | Offre au mois, environnements isolés à l'intérieur d'un projet. |
| [Railway](https://docs.railway.com/platform/the-basics) | Un environnement se duplique avec ses services. Réseau privé propre à chacun. |

## Ce qui ne va pas aujourd'hui

1. Il n'y a pas d'environnement. Pour tester une version, il faut dupliquer tout le projet.
2. La page Projets mélange tout : la liste des projets, tous les services de tous les projets, les quotas et les réglages de projet cachés dans un menu « ... ».
3. Un projet n'a pas de page à lui. Ses variables, ses membres et ses étiquettes s'ouvrent dans des fenêtres.
4. La page Réglages d'un service empile la source, la construction, les ressources et la suppression.
5. La facturation compte la consommation à l'heure, avec un solde et un plafond. Personne ne peut prévoir ce qu'il paiera.

## Organisation

```
Compte
└── Projet               variables communes, membres, étiquettes, serveur
    └── Environnement    variables propres, réseau privé
        └── Service      source, variables, domaines, ressources, données
```

Règles :

- Tout projet naît avec l'environnement `production`, qu'on ne peut ni renommer ni supprimer.
- Deux environnements ne se voient pas sur le réseau. Une base `db` en préproduction et une base `db` en production peuvent coexister.
- Une variable du service remplace celle de l'environnement, qui remplace celle du projet.
- Dupliquer un environnement copie ses services, sans les données, arrêtés, pour les relire avant de les lancer.
- Un environnement ne se supprime que vide.

## Qui affiche quoi

Chaque vue répond à une question.

| Vue | Question | Contenu | N'y figure pas |
| --- | --- | --- | --- |
| Accueil | Est-ce que tout va bien ? | alertes, services en panne, derniers déploiements | configuration |
| Projets | Où est mon travail ? | une carte par projet : environnements, état des services, mémoire réservée | le détail des services |
| Projet, services | Que tourne-t-il dans cet environnement ? | cartes de services, ajout | variables, membres |
| Projet, variables | Qu'est-ce qui est partagé ? | variables du projet et de l'environnement | variables d'un service |
| Projet, déploiements | Qu'est-ce qui a changé ? | déploiements de l'environnement | |
| Projet, réglages | Comment ce projet est-il géré ? | nom, étiquettes, environnements, membres, suppression | |
| Service, aperçu | Ce service marche-t-il ? | état, adresse, dernier déploiement, consommation | formulaires |
| Service, source | D'où vient le code ? | dépôt ou image, branche, construction, déploiement automatique | ressources |
| Service, ressources | Quelle place lui donner ? | processeur, mémoire, instances, veille, conseil | source |
| Service, réglages | Que faire de ce service ? | déplacer, dupliquer, maintenance, supprimer | |
| Abonnement | Quelle est mon offre ? | offre, date de fin, limites, paiements, reçus | consommation en argent |

## Navigation

- L'en-tête porte le chemin avec des sélecteurs : projet, puis environnement, puis service. On change de périmètre sans revenir en arrière.
- Le menu latéral suit le périmètre : plateforme, projet, service ou administration.
- La page « Bases de données » disparaît : une base est un service, rangé dans son environnement.
- L'adresse contient l'environnement, pour partager un lien exact.

## Abonnement

- Une offre a un prix au mois en ariary et des limites de ressources. Un prix nul donne une offre gratuite sans date de fin.
- L'utilisateur choisit une offre et une durée (1, 3, 6 ou 12 mois), paie par ses moyens habituels, déclare la référence. L'administrateur valide. Le montant est calculé par la plateforme.
- Renouveler la même offre ajoute les mois à la date de fin. Changer d'offre prend effet tout de suite ; les jours restants sont convertis en jours de la nouvelle offre selon le rapport des prix.
- Passer à une offre trop petite pour les services en place est refusé, avec la liste de ce qu'il faut réduire.
- Rappels 7 jours et 1 jour avant la fin. Après la fin, 7 jours de délai, puis les applications s'arrêtent. Les données restent et le paiement les relance.
- Plus de solde, de prix à l'heure, de plafond de dépense ni de quota mensuel de trafic ou de build. Restent les limites de taille : processeur, mémoire, disque, nombre de services et de domaines, builds simultanés, durée et mémoire d'un build. Le trafic et les minutes de build restent mesurés pour l'administrateur.
