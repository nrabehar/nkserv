# Mise en production

Ce guide n'a pas encore été suivi sur un vrai serveur Linux : les tests ont été faits avec Docker Desktop. Le dérouler
d'abord sur une machine de test.

## Avant d'ouvrir à des inconnus

Trois protections dépendent du serveur. Sans elles, les limites sont contournables. L'agent transmet l'état des deux
premières, et la page Administration affiche un avertissement si l'une manque.

1. **Séparer les identifiants.** Avec `userns-remap`, « root » dans un conteneur n'est pas root sur le serveur. Nos essais
   ont montré qu'un quota de disque XFS se contourne sans ce réglage.
2. **Limiter le disque dans le noyau.** Placer `/var/lib/docker` sur une partition XFS montée avec `pquota`, et utiliser le
   stockage `overlay2`. Sinon la taille des volumes est seulement mesurée après coup.
3. **Filtrer les sorties réseau.** nkserv ne bloque pas encore le trafic sortant des applications. Interdire au pare-feu
   l'accès depuis les conteneurs aux réseaux privés, au serveur lui-même et à `169.254.169.254`.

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

Exemple de règles, à adapter aux réseaux Docker du serveur, puis à rendre persistantes :

```sh
iptables -I DOCKER-USER -s 172.16.0.0/12 -d 169.254.0.0/16 -j DROP
iptables -I DOCKER-USER -s 172.16.0.0/12 -d 10.0.0.0/8 -j DROP
iptables -I DOCKER-USER -s 172.16.0.0/12 -d 192.168.0.0/16 -j DROP
```

`DOCKER-USER` ne couvre pas les connexions vers le serveur lui-même. Elles passent par la chaîne `INPUT` : n'y laisser,
depuis les conteneurs, que le port de la plateforme pour Traefik.

## Réglages

| Variable | Valeur en production |
| --- | --- |
| `NKSERV_PUBLIC_URL` | Adresse de l'interface, en `https://` |
| `NKSERV_APPS_DOMAIN` | Domaine des applications, avec un DNS `*.domaine` vers le serveur. Le choisir différent de celui de l'interface |
| `NKSERV_PROXY_PORT` | `80` |
| `NKSERV_PUBLIC_PROXY` | `1`, pour que Traefik écoute sur internet |
| `NKSERV_ACME`, `NKSERV_ACME_EMAIL` | `1` et une adresse, pour les certificats HTTPS |
| `NKSERV_HOST` | Adresse que Traefik peut joindre depuis son conteneur, jamais exposée à internet |
| `NKSERV_PROXY_ENDPOINT` | Adresse de `/internal/traefik` vue depuis Traefik |
| `NKSERV_TRUST_PROXY` | `1` seulement si un proxy devant l'interface réécrit `X-Forwarded-For` |
| `NKSERV_GLOBAL_BUILDS` | Constructions simultanées, tous utilisateurs confondus (2 par défaut) |

L'interface doit être servie en HTTPS par un proxy à vous. Traefik ne publie que les applications.

`NKSERV_MASTER_KEY` chiffre les variables et jetons des utilisateurs. La sauvegarder à part de la base : sans elle, ces
données sont perdues.

Lancer la plateforme sous un utilisateur sans droits. L'agent a besoin de Docker et de `/sys/fs/cgroup`, donc de root.
Donner à chacun son propre fichier de variables : l'agent n'a besoin ni de `DATABASE_URL` ni de `NKSERV_MASTER_KEY`.

## Ajouter un serveur

1. Dans Administration, créer le serveur et copier son jeton.
2. Sur la machine, écrire ce jeton dans `/etc/nkserv/agent-token`.
3. Lancer l'agent avec `NKSERV_AGENT_URL=wss://votre-plateforme/agent`, `NKSERV_PROXY_TOKEN` et `NKSERV_PROXY_ENDPOINT`.
4. Faire pointer le DNS des applications concernées vers ce serveur.

Le code prévoit plusieurs serveurs, mais seul le cas d'un serveur unique a été testé. Traefik reçoit la même liste
d'applications sur chaque serveur.

## Sauvegarder

Sauvegarder la base PostgreSQL de nkserv et `NKSERV_MASTER_KEY`. Les sauvegardes lancées par les utilisateurs restent sur
le même serveur que leurs données : elles ne protègent pas d'une panne de disque.
