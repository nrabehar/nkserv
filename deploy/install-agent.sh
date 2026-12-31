#!/usr/bin/env bash
# Ajoute cette machine Linux comme serveur d'applications d'une plateforme nkserv, ou met son agent à jour.
# La commande complète est donnée par Administration, Serveurs.
#
#   sudo ./deploy/install-agent.sh --platform https://nkserv.exemple.org --token <jeton> --email admin@exemple.org
set -euo pipefail

APP=/opt/nkserv
ETC=/etc/nkserv
SOURCE=$(cd "$(dirname "$0")/.." && pwd)

die() {
  echo "Erreur : $1" >&2
  exit 1
}

PLATFORM='' TOKEN='' EMAIL=''
while [ $# -gt 0 ]; do
  case "$1" in
    --platform) PLATFORM=${2:-} ;;
    --token) TOKEN=${2:-} ;;
    --email) EMAIL=${2:-} ;;
    *) die "option inconnue : $1" ;;
  esac
  shift 2
done

[ "$(id -u)" = 0 ] || die 'à lancer avec sudo'
[ -d /run/systemd/system ] || die 'systemd est nécessaire'
command -v docker >/dev/null || die 'installer Docker : https://docs.docker.com/engine/install/'
command -v node >/dev/null || die 'installer Node.js 24 ou plus : https://nodejs.org/'
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || die 'Node.js 24 ou plus est nécessaire'
NODE=$(command -v node)
[ ! -f "$ETC/platform.env" ] || die 'cette machine héberge déjà la plateforme'
[ "$SOURCE" != "$APP" ] || die "lancer le script depuis les nouveaux fichiers, pas depuis $APP"
[[ $PLATFORM =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die '--platform : adresse https:// de la plateforme attendue'
[[ $TOKEN =~ ^[A-Za-z0-9_-]{20,}$ ]] || die '--token : jeton du serveur attendu'
[[ $EMAIL =~ ^[^[:space:]=]+@[^[:space:]=]+$ ]] || die '--email : adresse pour les certificats attendue'

echo 'Copie…'
rm -rf "$APP.new"
install -d "$APP.new"
tar -C "$SOURCE" --exclude=node_modules --exclude=.git --exclude=data --exclude=.env --exclude=web -cf - . |
  tar -C "$APP.new" -xf -
(cd "$APP.new" && npm ci --no-audit --no-fund --workspaces=false)
chmod -R a+rX "$APP.new"

install -d -m 755 "$ETC"
install -d -m 700 /var/lib/nkserv-agent
(
  umask 077
  cat >"$ETC/agent.env" <<ENV
NKSERV_AGENT_URL=wss://${PLATFORM#https://}/agent
NKSERV_AGENT_TOKEN=$TOKEN
NKSERV_PROXY_PORT=80
NKSERV_PUBLIC_PROXY=1
NKSERV_ACME_EMAIL=$EMAIL
ENV
)

rm -rf "$APP"
mv "$APP.new" "$APP"
# La plateforme est ailleurs : l'agent ne l'attend pas.
sed "s|@NODE@|$NODE|g; s| nkserv-platform.service||" "$APP/deploy/nkserv-agent.service" >/etc/systemd/system/nkserv-agent.service
systemctl daemon-reload
systemctl enable nkserv-agent
systemctl restart nkserv-agent
sleep 5
systemctl is-active --quiet nkserv-agent || die "l'agent ne démarre pas : journalctl -u nkserv-agent"
echo "Agent en service. Le serveur doit apparaître « Connecté » dans Administration."
