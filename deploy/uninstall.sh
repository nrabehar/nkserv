#!/usr/bin/env bash
# Retire nkserv de ce serveur : plateforme, agent, ou les deux.
#
#   sudo ./deploy/uninstall.sh                      arrête et retire nkserv, garde toutes les données
#   sudo ./deploy/uninstall.sh --supprimer-donnees  efface aussi les bases, les fichiers et les réglages
#
# --oui : ne pas demander confirmation (sans effet sur --supprimer-donnees, toujours confirmé).
# --sans-sauvegarde : avec --supprimer-donnees, si la base de nkserv ne peut plus être sauvegardée.
# Docker, Node.js et les conteneurs étrangers à nkserv ne sont pas touchés.
set -euo pipefail

BACKUPS=/var/backups/nkserv
UNITS=(nkserv-update.path nkserv-backup.timer nkserv-agent.service nkserv-platform.service)
CODE=(/opt/nkserv /opt/nkserv.new /opt/nkserv.old /opt/nkserv.failed /opt/nkserv-source)
DATA=(/etc/nkserv /var/lib/nkserv /var/lib/nkserv-agent /var/lib/nkserv-update)
UUID='[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'
FAILED=0

die() {
  echo "Erreur : $1" >&2
  exit 1
}

# Un élément qui résiste n'empêche pas de retirer les autres : il est signalé, et le code de sortie le dit.
attempt() {
  "$@" >/dev/null || {
    echo "Non retiré : $*" >&2
    FAILED=1
  }
}

containers() {
  local label
  {
    for label in service release build helper system; do docker ps -aq --filter "label=nkserv.$label"; done
    docker ps -aq --filter 'name=^/?nkserv-postgres$'
  } | sort -u
}

volumes() { docker volume ls -q | grep -E "$1" || true; }

networks() {
  docker network ls -q --filter label=nkserv.project
  docker network ls --format '{{.Name}}' | grep -xE 'nkserv-edge|nkserv-build|nkserv_default' || true
}

remove_firewall() {
  local ipt chain
  for ipt in iptables iptables-legacy; do
    command -v "$ipt" >/dev/null || continue
    # Interroger l'ancienne variante créerait ses tables : seulement si elle sert déjà.
    [ "$ipt" = iptables ] || [ -s /proc/net/ip_tables_names ] || continue
    while "$ipt" -w -D DOCKER-USER -j NKSERV-FWD 2>/dev/null; do :; done
    while "$ipt" -w -D INPUT -j NKSERV-IN 2>/dev/null; do :; done
    for chain in NKSERV-FWD NKSERV-IN; do
      "$ipt" -w -F "$chain" 2>/dev/null && "$ipt" -w -X "$chain" 2>/dev/null || true
    done
  done
}

main() {
  local erase=0 yes=0 backup=1 answer unit list
  while [ $# -gt 0 ]; do
    case "$1" in
      --supprimer-donnees) erase=1 ;;
      --oui) yes=1 ;;
      --sans-sauvegarde) backup=0 ;;
      *) die "option inconnue : $1" ;;
    esac
    shift
  done

  [ "$(id -u)" = 0 ] || die 'à lancer avec sudo'
  docker info >/dev/null 2>&1 || die 'Docker ne répond pas : le démarrer, il faut pouvoir retirer les conteneurs'
  ! systemctl is-active --quiet nkserv-update.service || die 'une mise à jour est en cours : attendre sa fin'
  # Ce script peut être dans un dossier qu'il retire.
  cd /

  echo "Conteneurs de nkserv : $(containers | wc -l), tous les sites hébergés ici s'arrêteront."
  if [ $erase = 1 ]; then
    echo "Volumes de données des utilisateurs : $(volumes "^nk-v-$UUID\$" | wc -l)"
    echo
    echo 'TOUT sera effacé définitivement : bases, fichiers, comptes, réglages, et les sauvegardes que les'
    echo 'utilisateurs gardent sur ce serveur. Seule la base de nkserv est sauvegardée avant, pas leurs données.'
    echo "Pour confirmer, tapez le nom de ce serveur ($(hostname)) :"
    read -r answer || true
    [ "${answer:-}" = "$(hostname)" ] || die "annulé, rien n'a été modifié"
  elif [ $yes = 0 ]; then
    echo 'Les données sont gardées : relancer install.sh remettra tout en service.'
    echo 'Continuer ? (oui/non)'
    read -r answer || true
    [ "${answer:-}" = oui ] || die "annulé, rien n'a été modifié"
  fi

  # Avant tout arrêt : si elle échoue, nkserv reste en service. Un serveur sans plateforme n'a pas de base.
  if [ $erase = 1 ] && [ $backup = 1 ] && [ -f /etc/nkserv/platform.env ]; then
    echo 'Dernière sauvegarde…'
    bash "$(dirname "$SCRIPT")/backup.sh" ||
      die "sauvegarde impossible, rien n'a été modifié. --sans-sauvegarde pour effacer quand même"
  fi

  echo 'Arrêt des services…'
  for unit in "${UNITS[@]}"; do
    [ ! -f "/etc/systemd/system/$unit" ] || attempt systemctl disable --quiet --now "$unit"
  done
  # Un agent encore en marche recréerait ce qui est retiré.
  ! systemctl is-active --quiet nkserv-agent.service || die "l'agent ne s'arrête pas : systemctl status nkserv-agent"

  echo 'Retrait des conteneurs…'
  list=$(containers)
  if [ -n "$list" ]; then
    # Arrêt propre d'abord : une base a besoin de quelques secondes pour tout écrire.
    xargs -r docker stop -t 30 <<<"$list" >/dev/null || true
    if [ $erase = 1 ]; then attempt xargs -r docker rm -f -v <<<"$list"; else attempt xargs -r docker rm -f <<<"$list"; fi
  fi
  attempt xargs -r docker network rm < <(networks)
  attempt xargs -r docker volume rm < <(volumes "^nk-cache-$UUID-[0-9]+\$")
  remove_firewall
  systemctl stop nkserv.slice 2>/dev/null || true
  # Dossiers de cgroups, sans processus : seul rmdir les retire.
  find /sys/fs/cgroup/nkserv /sys/fs/cgroup/nkserv.slice -depth -type d -exec rmdir {} + 2>/dev/null || true

  echo 'Retrait des fichiers…'
  rm -f /etc/systemd/system/nkserv-{agent,platform,backup,update}.service \
    /etc/systemd/system/nkserv-backup.timer /etc/systemd/system/nkserv-update.path
  systemctl daemon-reload
  rm -rf -- "${CODE[@]}"

  if [ $erase = 1 ]; then
    echo 'Effacement des données…'
    attempt xargs -r docker volume rm < <(volumes "^(nk-v-$UUID|nkserv-acme|nkserv_pgdata)\$")
    attempt xargs -r docker image rm -f < <(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E "^nkserv/$UUID:" || true)
    rm -rf -- "${DATA[@]}"
    ! id nkserv >/dev/null 2>&1 || attempt userdel nkserv
  fi

  echo
  [ $FAILED = 0 ] || die 'désinstallation incomplète, voir les messages ci-dessus'
  echo 'nkserv est retiré.'
  if [ $erase = 1 ]; then
    [ ! -d "$BACKUPS" ] || echo "Restent les sauvegardes de la base de nkserv, avec la clé de chiffrement : $BACKUPS"
  else
    echo "Gardés : volumes Docker nk-v-* et nkserv_pgdata, images nkserv/*, ${DATA[*]}, $BACKUPS"
    echo '/etc/nkserv/platform.env contient la clé qui déchiffre les données : ne pas la perdre.'
  fi
}

SCRIPT=$(readlink -f "$0")
# Tout est lu avant d'exécuter : le script peut effacer son propre fichier.
main "$@"
exit
