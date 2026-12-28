# nkserv : analyse et architecture proposée

28 décembre 2026. **Écarts avec la version construite :** la file de déploiement est écrite dans nkserv, sans pg-boss, car elle doit partager les builds équitablement entre utilisateurs. Railpack n'est pas intégré : sans Dockerfile, seuls les projets Node et les sites statiques se construisent.

Les sources détaillées sont dans `research_notes/PaaS auto hébergé avec quotas/`. Ce rapport distingue ce qui a été **testé**, ce qui vient de **sources** et ce qui est une **proposition**.

## 1. Conclusion

- **Le besoin est réel.** Aucun quota total de processeur, mémoire ou disque par utilisateur n'a été trouvé dans Dokploy ni Coolify. Les profils de limites de Dokploy 0.32.0 sont payants, s'appliquent par serveur et ne couvrent pas les builds.
- **C'est faisable avec Docker seul.** Un plafond commun à tous les conteneurs d'un utilisateur a été testé et fonctionne.
- **Le disque demande un choix d'installation.** Avec le stockage par défaut de Docker 29, la limite de taille d'un conteneur est ignorée sans avertissement.
- **La sécurité doit guider la conception.** Dokploy et Coolify ont eu plusieurs failles notées 9,9 à 10 sur 10, qui permettaient à un simple membre d'agir sur le serveur ou sur les données des autres.

## 2. Tests réalisés

Sur Docker Desktop 29.5.2 (cgroup v2, pilote `cgroupfs`, stockage `overlayfs` de containerd) :

| Test | Résultat |
|---|---|
| Deux conteneurs autorisés à 1 cœur chacun, plafond commun de 0,5 | 0,51 cœur mesuré sur 5 s : **le plafond tient** |
| Deux conteneurs limités à 90 Mo chacun, écrivant 70 Mo chacun, plafond commun de 100 Mo | Processus arrêtés par le noyau : **le plafond tient** |
| Conteneur limité à 10 Mo de disque, écriture de 50 Mo | Écriture réussie : **la limite est ignorée** |
| Compteur de processeur commun après suppression des conteneurs | Conservé, donc utilisable pour la facturation |

Ces tests restent à refaire sur un serveur Linux avec systemd, où le plafond passe par une « slice » et non par un simple groupe.

### Quota disque XFS et tentative de contournement

Testé directement sur le noyau (6.6), sans passer par Docker. Quota de 10 Mo, écriture de 50 Mo :

| Situation | Résultat |
|---|---|
| Écriture normale | Arrêtée à 10 Mo : **le quota tient** |
| Attaque par un root de conteneur, droits proches de ceux de Docker, sans isolation des identifiants | 50 Mo écrits : **quota contourné** |
| Même attaque avec isolation des identifiants (« user namespace ») | Changement refusé, arrêt à 10 Mo : **le quota tient** |

L'isolation des identifiants est donc obligatoire, pas seulement recommandée.

### Caddy 2.11.9 et Traefik 3.8.3

Avec 1 000 domaines, en ajoutant un domaine pendant le trafic :

| Mesure | Caddy, par défaut | Caddy, délai de 5 min | Traefik |
|---|---|---|---|
| Connexions WebSocket des autres applications | **Coupées** | Conservées pendant le délai | Conservées |
| Requêtes HTTP en erreur | 0 sur 90 | 0 sur 89 | 0 sur 381 |
| Mise en service du domaine | 0,5 s | 0,3 s | 4 s (interrogation toutes les 5 s, réglable) |
| Mémoire | 35 Mo | 45 Mo, puis 63 Mo après 20 changements | 33 Mo |

Une mesure par cas, sur un poste de développement : ce sont des ordres de grandeur. La création des certificats HTTPS n'a pas été testée.

## 3. Ce qu'apportent les plateformes existantes

| Constat | Conséquence pour nkserv |
|---|---|
| Des builds lancés en parallèle bloquent le serveur (Dokploy, Coolify) | Le build est compté et limité comme une application |
| File d'attente de Dokploy en mémoire, avec des déploiements restés bloqués | File durable en base, délai maximal, vraie annulation |
| Commandes injectées par un nom de volume, un dépôt ou un terminal | Jamais de commande shell construite à partir d'un texte utilisateur |
| Accès aux ressources d'un autre en fournissant son identifiant | Filtre par propriétaire dans une couche unique, testé automatiquement |
| Validation Compose incomplète (Coolify) | Liste d'options autorisées, tout le reste est refusé |
| Vercel arrête un build à 45 min, Render à 120 min ou 16 Go de disque | Limites de durée et de taille propres à chaque offre |
| Railway et Vercel préviennent avant le plafond de dépense | Alertes, puis arrêt progressif |

## 4. Architecture proposée

```
Navigateur / API / webhook Git
            |
   Plateforme (TypeScript, Fastify) ---- PostgreSQL
   droits, quotas, facturation, file     (données, pg-boss, registre d'usage)
            |
   Agent, un par serveur (seul accès à Docker)
       |              |               |
  Applications   Builds isolés   Traefik (routage, HTTPS)
```

| Élément | Choix | Raison |
|---|---|---|
| Plateforme et interface | TypeScript, Fastify, React | Un seul langage pour tout le projet |
| Agent | TypeScript | Les notes suggèrent Go pour ses bibliothèques officielles. nkserv lit lui-même le Compose, donc l'avantage est faible face à un second langage |
| Base et file | PostgreSQL et pg-boss | Limite par utilisateur gratuite ; elle est payante chez BullMQ et River |
| Construction | BuildKit sans privilèges root, avec Railpack, Dockerfile et statique | Un seul circuit de build, donc des limites écrites une fois |
| Routage | Traefik, configuré uniquement par nkserv | Un déploiement ne coupe pas les connexions des autres utilisateurs |
| Orchestration | Docker seul | Swarm n'offre pas de plafond par utilisateur ; k3s est plus lourd pour un seul serveur |

**Pourquoi Traefik et non Caddy, proposé d'abord :** nkserv change les routes à chaque déploiement. Avec Caddy, chaque changement ferme les WebSocket de tous les utilisateurs, immédiatement ou après un délai. C'est un [comportement documenté](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy). Contreparties de Traefik :
- des failles critiques en 2026 ([exemple](https://www.tenable.com/cve/CVE-2026-53622)), donc des mises à jour rapides et le minimum de fonctions activées ;
- pas de partage de certificats Let's Encrypt entre plusieurs instances, donc chaque serveur gère ses propres domaines ;
- aucune lecture des étiquettes des conteneurs : seuls les domaines vérifiés par nkserv sont publiés.

**Pour passer à plusieurs serveurs :** l'agent existe dès le départ, même en local, et chaque ressource porte l'identifiant de son serveur. Ajouter un serveur revient à y installer un agent.

## 5. Accès Docker des utilisateurs

L'utilisateur dispose des mêmes actions que dans Dokploy, sur ses propres applications :

- déployer une image, un Dockerfile, un dépôt Git ou un fichier Compose ;
- voir l'état, les journaux et la consommation en direct ;
- ouvrir un terminal, redémarrer, arrêter, revenir à une version précédente ;
- gérer ses volumes, variables, domaines et bases de données.

Il n'a jamais accès au moteur Docker lui-même, car cet accès équivaut au contrôle total du serveur. Le fichier Compose est lu, contrôlé, puis reconstruit avec les limites imposées. Sont notamment refusés : le mode privilégié, les dossiers du serveur, les périphériques, le réseau de l'hôte et les capacités supplémentaires.

**Risque restant :** les conteneurs partagent le noyau du serveur. gVisor renforce la séparation, mais aucune mesure récente fiable n'a été trouvée pour Node ou PostgreSQL. Il reste une option, pas le réglage par défaut. Sur un seul serveur, la plateforme et les applications cohabitent.

## 6. Quotas

Chaque limite est vérifiée deux fois : par la plateforme avant l'action, pour un message clair, puis par le système pendant l'exécution.

| Ressource | À la limite | Appliquée par |
|---|---|---|
| Processeur total | Ralentissement | Noyau, plafond commun |
| Mémoire totale | Déploiement refusé ; processus arrêté en cas de dépassement | Plateforme et noyau |
| Nombre de processus | Création refusée | Noyau |
| Disque (volumes, images, cache, journaux) | Écriture ou déploiement refusé | Quota XFS et contrôle de taille |
| Applications, bases, domaines | Création refusée | Plateforme |
| Builds simultanés | Mise en attente | File |
| Builds en attente | Refus | File |
| Processeur, mémoire et durée d'un build | Ralentissement ou arrêt du build | Conteneur de build |
| Taille des sources, de l'image, des journaux | Build refusé ou journaux coupés | Agent |
| Trafic sortant mensuel, minutes de build | Facturation, puis blocage | Registre d'usage |

**Valeurs de départ pour un build** (à ajuster, non mesurées) : 2 cœurs, 4 Go de mémoire, 15 minutes, 500 Mo de sources, image de 2 Go, 10 Mo de journaux, 1 build actif et 5 en attente. Un nouveau push remplace le build en attente de la même branche.

**Disque, en production :** partition XFS avec quotas, stockage `overlay2` et isolation des identifiants (`userns-remap`). Les trois vont ensemble : sans l'isolation, le quota se contourne, et l'isolation est [incompatible avec le stockage par défaut](https://docs.docker.com/engine/storage/containerd/) de Docker 29.

**Point de vigilance :** Docker a déclaré `overlay2` [obsolète](https://www.docker.com/blog/docker-engine-version-29/), sans date de retrait trouvée. Le stockage restera isolé dans l'agent pour pouvoir le remplacer.

**Disque, sur Docker Desktop :** nkserv mesurera l'espace et bloquera après coup, sans garantie stricte.

## 7. Facturation

- **Unités :** processeur réellement consommé, mémoire réservée dans le temps, disque réservé, trafic sortant, minutes de build.
- **Mesure :** compteurs lus sur le serveur, hors de portée du conteneur, toutes les 10 à 30 secondes et à chaque arrêt.
- **Registre :** lignes jamais modifiées, une clé unique contre les doublons, corrections par écriture inverse, prix datés, arrondi une seule fois par ligne de facture.
- **Plafond (proposition) :** solde prépayé, alertes à 75 % et 90 %, puis blocage des builds, arrêt des applications et suppression des données seulement bien plus tard.
- **Paiement :** le prestataire sera branché sur le registre plus tard. Lago et OpenMeter semblent trop lourds pour un seul serveur.

Repères publics : Railway facture 20 $ par cœur et par mois, 10 $ par Go de mémoire et par mois, 0,15 $ par Go de disque et par mois, 0,05 $ par Go sortant.

## 8. Étapes de développement

Chaque étape donne quelque chose d'utilisable et de testé.

1. **Socle :** comptes, rôles, offres et quotas, agent, déploiement d'une image avec plafond par utilisateur, journaux et état dans l'interface.
2. **Builds et Git :** Dockerfile, Railpack, statique, file équitable, limites de build, webhooks, déploiement automatique, retour arrière.
3. **Domaines et mise en ligne sans coupure :** Traefik, HTTPS, preuve de propriété du domaine, contrôle de santé.
4. **Compose, volumes, terminal et bases de données,** avec sauvegardes.
5. **Mesure et facturation :** registre, prix, solde, alertes, blocage progressif.
6. **Plusieurs serveurs, API publique, prévisualisations, notifications, double authentification, audit.**

La mesure de consommation est enregistrée dès l'étape 1, car on ne peut pas la reconstituer ensuite.

## 9. Non vérifié

- L'ensemble Docker, `overlay2`, XFS et `userns-remap` sur un vrai serveur Linux avec systemd. Les éléments ont été testés ou documentés séparément.
- Traefik : certificats HTTPS automatiques avec de nombreux domaines.
- BuildKit sans root sous ces limites, compatibilité de gVisor.
- Séparation du trafic Internet et du trafic interne pour la facturation.
- Durcissement du clonage Git. Les signatures des webhooks [GitLab](https://docs.gitlab.com/ee/user/project/integrations/webhooks) et [Gitea](https://docs.gitea.com/usage/webhooks) sont documentées (HMAC-SHA256).
- Quotas dans CapRover, Dokku, Kamal, Canine et Easypanel. L'absence de quotas dans Dokploy et Coolify vient de leur documentation et de leurs demandes ouvertes, pas d'une lecture du code.
