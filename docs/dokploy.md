# Venir de Dokploy

Deux chemins :

- **Sur le même serveur, depuis l'interface** : tout est repris (comptes, projets, données, application GitHub), puis Dokploy
  peut être supprimé. C'est le plus simple.
- **Vers un autre serveur, en ligne de commande** : un compte à la fois. Voir [plus bas](#vers-un-autre-serveur).

## Sur le même serveur

1. Installer nkserv [comme d'habitude](production.md#installer), sans `--url`. Le script voit Dokploy et s'installe à côté :
   interface sur le port 3080, applications sur le port 8880. Dokploy garde ses ports, et les sites restent en ligne. Si un
   pare-feu protège le serveur, y ouvrir ces deux ports. Le port 8443 doit être libre.
2. Créer le compte administrateur avec **la même adresse e-mail que dans Dokploy** : ses projets lui reviennent.
3. **Administration → Dokploy → Tout reprendre.** Vérifier avant, si besoin, à qui revient chaque projet. Chaque application
   est construite, démarrée, puis arrêtée pour ne pas tourner en double. Elle démarre donc un court instant à côté de celle de
   Dokploy.
4. **Basculer vers nkserv.** Les applications de Dokploy s'arrêtent, les dernières données sont copiées et comptées, puis
   nkserv prend les ports 80 et 443. Les sites sont coupés pendant ce temps : une à deux minutes pour quelques petites bases,
   davantage avec beaucoup de données. Si la copie échoue, Dokploy redémarre seul.
5. Vérifier les sites. **Revenir à Dokploy** reste possible, mais ce qui a été écrit dans nkserv depuis la bascule n'y est pas
   reporté.
6. **Supprimer Dokploy.** Une archive de sa base et de ses réglages est gardée dans `/var/backups/nkserv`. Les anciens volumes
   ne sont effacés que si vous le demandez, et seulement ceux dont la copie finale a été vérifiée.
   Docker reste en mode Swarm, sans aucun service. Ne pas lancer `docker swarm leave` pendant que des sites tournent : Docker
   oublierait les noms de leurs conteneurs, jusqu'à leur redémarrage.
7. Régler le domaine de l'interface dans **Administration → Domaine**. L'application GitHub prévient alors nkserv à cette
   adresse.

La reprise peut être relancée : elle continue où elle s'est arrêtée et ajoute ce qui a été créé dans Dokploy entre-temps.

### Comptes

| Dans Dokploy                                 | Dans nkserv                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| Compte avec mot de passe                     | Même adresse, même mot de passe                                                 |
| Compte sans mot de passe (Google, GitHub, …) | Un lien à lui transmettre, pour en choisir un                                   |
| Double authentification, clés d'accès        | À réactiver par chacun                                                          |
| Projet ouvert à un seul membre               | Ce membre en devient propriétaire ; l'administrateur y garde accès (modifiable) |
| Compte suspendu                              | Suspendu, sauf s'il possède un projet : ses sites s'arrêteraient                |

Les limites de chaque compte sont relevées au besoin pour que tout tienne, jamais abaissées.

### Ce qui ne suit pas

- Services hébergés sur un **serveur distant** de Dokploy, et bases libsql : signalés, laissés en place.
- Dépôts privés **GitLab, Gitea, Bitbucket** ou lus par clé SSH : si nkserv ne peut pas les construire, l'image faite par Dokploy
  est gardée. Reconnecter le compte Git pour les versions suivantes.
- Deux projets qui se parlaient : nkserv les isole. L'écran nomme les services concernés.
- Redirections complexes, middlewares, ports publiés, notifications autres que Slack et Discord : à refaire.

## Vers un autre serveur

La commande `nkserv dokploy` lit un serveur Dokploy par son API et recrée ses projets dans nkserv, avec leurs données si
vous le demandez. Dokploy n'est jamais modifié, arrêté ni supprimé : vous pouvez comparer, recommencer ou renoncer.

### Avant de commencer

- Installer nkserv sur l'autre serveur. Le DNS ne change qu'à la fin.
- Dans Dokploy, créer une clé d'API **sans limitation de débit** (une clé limitée s'arrête après quelques requêtes). Elle
  ne montre que ce que voit son compte : prendre celle d'un administrateur pour tout reprendre.
- Dans nkserv, créer un jeton sur la page Intégrations du compte qui recevra les projets. Ses quotas s'appliquent.
- Pour copier les données, lancer la commande **sur le serveur Dokploy**, avec Node.js 24 et l'accès à `docker` :

```sh
git clone <dépôt nkserv> nkserv && cd nkserv && npm ci --omit=dev
export DOKPLOY_URL=http://127.0.0.1:3000 DOKPLOY_TOKEN=<clé Dokploy>
export NKSERV_URL=https://<adresse de nkserv> NKSERV_TOKEN=<jeton nkserv>
```

### Reprendre un projet

```sh
node cli/nkserv.ts dokploy                                              # aperçu : rien n'est créé
node cli/nkserv.ts dokploy --projet "Ma boutique" --appliquer --donnees  # un projet, avec ses données
```

1. Les bases sont créées, démarrées puis remplies. Les applications sont créées **à l'arrêt**.
2. Les variables qui citaient une base ou une application reprise reçoivent sa nouvelle adresse et ses nouveaux
   identifiants. La commande liste celles qu'elle a changées.
3. Vérifier chaque application, la déployer, puis changer le DNS de ses domaines.
4. Juste avant de changer le DNS, arrêter les écritures côté Dokploy et relancer avec `--donnees --ecraser` : les données
   de nkserv sont remplacées par les plus récentes. Sans `--ecraser`, un service déjà repris n'est jamais modifié.

Si la reprise est coupée en route, la relancer à l'identique : elle continue. Elle nomme à la fin les services déjà créés dont
les données n'ont pas été copiées ; ajouter alors `--ecraser`.

### Un client à la fois

Chaque jeton nkserv crée les projets dans son propre compte. Pour séparer les clients d'un même Dokploy, créer un compte
par client avec ses quotas, puis lancer la commande avec son jeton et `--projet`.

### Ce qui est repris

| Dokploy                                         | nkserv                                                                            |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| Projets, environnements et leurs variables      | Oui                                                                               |
| Applications Git et image Docker                | Oui ; un dépôt privé demande de reconnecter GitHub ou GitLab                      |
| PostgreSQL, MySQL, MariaDB, MongoDB             | Oui, avec leurs données                                                           |
| Redis                                           | Oui, avec son contenu                                                             |
| Compose écrit dans Dokploy                      | Oui, avec ses volumes                                                             |
| Domaines                                        | Oui ; le certificat est redemandé                                                 |
| Compose tiré d'un dépôt Git                     | Oui, avec ses volumes ; un dépôt privé demande d'abord de connecter le compte Git |
| libsql                                          | Non, signalé dans l'aperçu                                                        |
| Fichiers montés, mot de passe d'accès           | Oui                                                                               |
| Tâches planifiées d'une application             | Oui, à vérifier : nkserv compte en temps universel                                |
| Redirections                                    | Celles d'un chemin vers une adresse ; les autres sont signalées dans l'aperçu     |
| Sauvegardes programmées, notifications, membres | Non, à recréer dans nkserv                                                        |
