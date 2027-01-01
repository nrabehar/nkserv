# Mise en production

Ce guide n'a pas encore été suivi sur un vrai serveur Linux : les tests ont été faits avec Docker Desktop. Le dérouler
d'abord sur une machine de test.

## Installer

Sur un serveur Linux neuf (Ubuntu, Debian, Fedora, RHEL), ports 80, 443 et 3000 libres (Dokploy les occupe ? nkserv
s'installe à côté, voir [Venir de Dokploy](dokploy.md)) :

```sh
curl -fsSL https://raw.githubusercontent.com/nrabehar/nkserv/main/deploy/get.sh | sudo bash
```

Tant que le dépôt est privé, télécharger le script puis le lancer avec un jeton GitHub en lecture :
`sudo NKSERV_TOKEN=<jeton> bash get.sh`.

Le script installe Docker et Node.js s’ils manquent, puis nkserv dans `/opt/nkserv`. Il affiche un lien
`http://<adresse>:3000/?code=…` : on y crée le compte administrateur. Les applications ont tout de suite une adresse
sous `<adresse>.sslip.io`.

Dans Administration, « Domaine » : saisir son domaine, créer les deux enregistrements affichés, enregistrer. nkserv passe
en HTTPS, puis l’accès par adresse IP peut être fermé. Domaine mal réglé et interface injoignable :
`cd /opt/nkserv && sudo node --env-file=/etc/nkserv/platform.env scripts/reset-address.ts`, puis
`sudo systemctl restart nkserv-platform`.

Les réglages et secrets sont dans `/etc/nkserv`, les services `nkserv-platform` et `nkserv-agent` repartent avec la
machine.

Journaux : `journalctl -u nkserv-platform` et `journalctl -u nkserv-agent`. Avec un pare-feu comme UFW, autoriser les
conteneurs à joindre le port 3000 sur l'adresse de `docker0` : Traefik y lit sa configuration.

Le port 3000 écoute sur toutes les interfaces, en HTTP, pour la première connexion. Une fois le domaine réglé, le fermer à
internet dans le pare-feu. « Fermer l'accès par adresse IP » refuse aussi l'interface aux connexions directes venues
d'internet, mais laisse répondre `/agent`, `/internal`, `/health` et `/hooks`, qui ont leur propre contrôle.

## Mettre à jour

Depuis l'interface : Administration, puis « Mises à jour ». nkserv cherche toutes les six heures une étiquette Git
`vX.Y.Z` plus récente que la sienne et prévient les administrateurs. Il faut un dépôt de versions, donné à
l'installation avec `--updates https://forge.exemple.org/equipe/nkserv.git` (et `--updates-token` pour un dépôt privé ; le jeton peut aussi être
saisi dans l'interface).
Sans cette option, l'adresse `origin` des fichiers installés est reprise. L'option peut être ajoutée plus tard en
relançant le script.

Le bouton « Installer » dépose une demande que le service `nkserv-update` traite en root : il télécharge la version
depuis le dépôt réglé sur le serveur, sauvegarde la base, applique les migrations et redémarre. Si la nouvelle version ne
répond pas, la précédente est remise en service (les migrations, elles, restent appliquées). **Qui peut publier sur ce
dépôt peut exécuter du code en root sur le serveur** : en protéger l'accès.

Sans dépôt, relancer `sudo ./deploy/install.sh` depuis les nouveaux fichiers. Suivi : `journalctl -u nkserv-update`.

## Avant d'ouvrir à des inconnus

Deux protections dépendent du serveur. Sans elles, les limites sont contournables. La page Administration affiche un
avertissement si l'une manque, ou si le filtrage réseau ci-dessous n'a pas pu être posé.

1. **Séparer les identifiants.** Avec `userns-remap`, « root » dans un conteneur n'est pas root sur le serveur. Nos essais
   ont montré qu'un quota de disque XFS se contourne sans ce réglage.
2. **Limiter le disque dans le noyau.** Placer `/var/lib/docker` sur une partition XFS montée avec `pquota`, et utiliser le
   stockage `overlay2`. Sinon la taille des volumes est seulement mesurée après coup.

`/etc/docker/daemon.json` :

```json
{
  "userns-remap": "default",
  "storage-driver": "overlay2",
  "features": { "containerd-snapshotter": false },
  "live-restore": true
}
```

Ces réglages cachent les images et conteneurs déjà présents : les appliquer sur un Docker vide.

## Sorties réseau

L'agent pose lui-même des règles `iptables` (chaînes `NKSERV-FWD` et `NKSERV-IN`). Depuis une application ou un build,
internet reste joignable. Les réseaux privés, l'adresse de métadonnées `169.254.169.254` et le serveur lui-même ne le
sont pas. Deux exceptions : les requêtes DNS (port 53) et les ports publics de Traefik.

- Une base ou un service interne à autoriser : `NKSERV_EGRESS_ALLOW=10.0.0.5,10.1.0.0/24` sur l'agent.
- Pare-feu géré autrement : `NKSERV_EGRESS_FILTER=0`.
- Les règles ne survivent pas à un redémarrage du serveur. L'agent les repose à son démarrage et avant chaque
  déploiement : lancer l'agent au démarrage de la machine.
- Avec `NKSERV_ALLOW_PRIVATE_GIT=1`, réservé aux essais, les builds ne sont pas filtrés.
- Seul IPv4 est filtré. Ne pas activer IPv6 sur les réseaux Docker du serveur.

## Réglages

| Variable                           | Valeur en production                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `NKSERV_PUBLIC_URL`                | Adresse de l'interface, en `https://`                                                                           |
| `NKSERV_APPS_DOMAIN`               | Domaine des applications, avec un DNS `*.domaine` vers le serveur. Le choisir différent de celui de l'interface |
| `NKSERV_PROXY_PORT`                | `80`                                                                                                            |
| `NKSERV_PUBLIC_PROXY`              | `1`, pour que Traefik écoute sur internet                                                                       |
| `NKSERV_ACME`, `NKSERV_ACME_EMAIL` | `1` et une adresse, pour les certificats HTTPS                                                                  |
| `NKSERV_HOST`                      | Adresse que Traefik peut joindre depuis son conteneur. L'installation met `0.0.0.0` : fermer ce port à internet |
| `NKSERV_PROXY_ENDPOINT`            | Adresse de `/internal/traefik` vue depuis Traefik                                                               |
| `NKSERV_PROXY_PLATFORM`            | `1` pour que Traefik publie aussi l'interface (réglé par le script d'installation)                              |
| `NKSERV_TRUST_PROXY`               | `1` seulement si un proxy devant l'interface réécrit `X-Forwarded-For`, comme Traefik                           |
| `NKSERV_GLOBAL_BUILDS`             | Constructions simultanées, tous utilisateurs confondus (2 par défaut)                                           |

Facultatif, selon les fonctions voulues :

| Variable                                                 | Effet                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NKSERV_SMTP_URL`, `NKSERV_MAIL_FROM`                    | Alertes, invitations et mot de passe oublié par e-mail, par exemple `smtps://compte:secret@smtp.exemple.org`                                                                                                                       |
| `NKSERV_GITHUB_CLIENT_ID`, `NKSERV_GITHUB_CLIENT_SECRET` | Connexion avec GitHub. Créer une « OAuth App » dont l’adresse de retour est `<NKSERV_PUBLIC_URL>/api/auth/github/callback`. Seul un compte existant à la même adresse e-mail vérifiée peut entrer, et sans double authentification |
| `NKSERV_GITHUB_URL`                                      | Adresse d’un GitHub Enterprise (`https://github.com` par défaut)                                                                                                                                                                   |
| `NKSERV_BUILD_CACHE_MB`                                  | Sur l’agent : cache de construction gardé par utilisateur, en Mo (4096 par défaut, 0 pour aucun)                                                                                                                                   |
| `NKSERV_PULL_TIMEOUT_SEC`                                | Sur l’agent : délai de téléchargement des images de base, en secondes (1800 par défaut). Ce temps n’est pas compté dans les minutes de build                                                                                       |
| `NKSERV_ALERT_AFTER_MS`                                  | Durée d'une panne avant l'alerte (60 000 par défaut)                                                                                                                                                                               |

Sans `NKSERV_PROXY_PLATFORM`, l'interface doit être servie en HTTPS par un proxy à vous.

`NKSERV_MASTER_KEY` chiffre les variables et jetons des utilisateurs. La sauvegarder à part de la base : sans elle, ces
données sont perdues.

Lancer la plateforme sous un utilisateur sans droits. L'agent a besoin de Docker et de `/sys/fs/cgroup`, donc de root.
Donner à chacun son propre fichier de variables : l'agent n'a besoin ni de `DATABASE_URL` ni de `NKSERV_MASTER_KEY`.

## Ajouter un serveur

La plateforme doit être joignable en https. Dans Administration, Serveurs, créer le serveur : l'écran donne la commande à
lancer sur la nouvelle machine (Linux avec Docker, Node.js 24 et git) et le nom DNS à faire pointer vers elle,
`*.<serveur>.<domaine des applications>`. Chaque proxy ne reçoit que les applications de son serveur.

Ce parcours n'a pas encore été essayé avec deux vraies machines.

## Sauvegarder

Le script d'installation sauvegarde chaque jour la base de nkserv et `/etc/nkserv`, qui contient
`NKSERV_MASTER_KEY`, dans `/var/backups/nkserv`. Les 14 dernières sont gardées. **Les copier hors du serveur** : elles
ne protègent pas d'une panne de disque.

Les sauvegardes des utilisateurs restent aussi sur le même serveur que leurs données, sauf s'ils règlent un stockage
externe dans leur page Intégrations.

## Gérer le compte de quelqu'un

Administration, Utilisateurs, **Gérer** : ses services et leur état. En ouvrir un, ou **Gérer ce compte**, fait passer
l'administrateur sur ce compte : il déploie, règle, arrête et lit les journaux, avec les limites de ce compte, et voit
ses variables. Un bandeau le rappelle sur chaque page et ramène à son propre compte. Le mot de passe, la double
authentification, les appareils et les jetons de la personne restent hors de portée. Elle voit dans son activité ce qui
a été fait, et par qui.

## Désinstaller

```sh
sudo /opt/nkserv/deploy/uninstall.sh                      # garde les données
sudo /opt/nkserv/deploy/uninstall.sh --supprimer-donnees  # efface tout
```

La première forme retire les services, les conteneurs, les réseaux, le pare-feu et le programme. Relancer `install.sh`
remet tout en service. La seconde efface aussi les bases, les fichiers des utilisateurs et les réglages, après avoir
demandé le nom du serveur. Elle sauvegarde avant la base de nkserv dans `/var/backups/nkserv`, qui reste, mais **pas les
données des utilisateurs** : les récupérer d'abord. Docker, Node.js et les autres conteneurs ne sont pas touchés. Sur
plusieurs serveurs, lancer le script sur chacun.
