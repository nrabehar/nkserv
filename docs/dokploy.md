# Venir de Dokploy

La commande `nkserv dokploy` lit un serveur Dokploy par son API et recrée ses projets dans nkserv, avec leurs données si
vous le demandez. Dokploy n'est jamais modifié, arrêté ni supprimé : vous pouvez comparer, recommencer ou renoncer.

## Avant de commencer

- Les deux plateformes veulent les ports 80, 443 et 3000. Installer nkserv sur **un autre serveur**, puis changer le DNS à
  la fin.
- Dans Dokploy, créer une clé d'API **sans limitation de débit** (une clé limitée s'arrête après quelques requêtes). Elle
  ne montre que ce que voit son compte : prendre celle d'un administrateur pour tout reprendre.
- Dans nkserv, créer un jeton sur la page Intégrations du compte qui recevra les projets. Ses quotas s'appliquent.
- Pour copier les données, lancer la commande **sur le serveur Dokploy**, avec Node.js 24 et l'accès à `docker` :

```sh
git clone <dépôt nkserv> nkserv && cd nkserv && npm ci --omit=dev
export DOKPLOY_URL=http://127.0.0.1:3000 DOKPLOY_TOKEN=<clé Dokploy>
export NKSERV_URL=https://<adresse de nkserv> NKSERV_TOKEN=<jeton nkserv>
```

## Reprendre un projet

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

## Un client à la fois

Chaque jeton nkserv crée les projets dans son propre compte. Pour séparer les clients d'un même Dokploy, créer un compte
par client avec ses quotas, puis lancer la commande avec son jeton et `--projet`.

## Ce qui est repris

| Dokploy                                         | nkserv                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| Projets, environnements et leurs variables      | Oui                                                                                   |
| Applications Git et image Docker                | Oui ; un dépôt privé demande de reconnecter GitHub ou GitLab                          |
| PostgreSQL, MySQL, MariaDB, MongoDB             | Oui, avec leurs données                                                               |
| Redis                                           | Recréé vide                                                                           |
| Compose écrit dans Dokploy                      | Oui, avec ses volumes                                                                 |
| Domaines                                        | Oui ; le certificat est redemandé                                                     |
| Compose tiré d'un dépôt Git                     | Oui ; ses volumes se copient après un premier déploiement, avec `--donnees --ecraser` |
| libsql                                          | Non, signalé dans l'aperçu                                                            |
| Fichiers montés, mot de passe d'accès           | Oui                                                                                   |
| Tâches planifiées d'une application             | Oui, à vérifier : nkserv compte en temps universel                                    |
| Redirections                                    | Non, signalées dans l'aperçu                                                          |
| Sauvegardes programmées, notifications, membres | Non, à recréer dans nkserv                                                            |
