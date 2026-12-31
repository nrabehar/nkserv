#!/usr/bin/env bash
# Installe nkserv sur un serveur Linux, ou le met à jour si on le relance.
#
#   sudo ./deploy/install.sh
#
# Sans option, l'interface répond sur http://<adresse du serveur>:3000 ; le compte se crée dans le navigateur et le
# domaine se règle ensuite dans Administration. --url, --apps et --email le règlent dès l'installation, sans passer par
# l'adresse IP. --updates <adresse https du dépôt Git> règle les mises à
# jour depuis l'interface ; sans elle, l'adresse « origin » des fichiers est reprise. --updates-token pour un dépôt privé.
set -euo pipefail

APP=/opt/nkserv
ETC=/etc/nkserv
STATE=/var/lib/nkserv
SOURCE=$(cd "$(dirname "$0")/.." && pwd)

die() {
  echo "Erreur : $1" >&2
  exit 1
}

URL='' APPS='' EMAIL='' UPDATES='' UPDATES_TOKEN=''
while [ $# -gt 0 ]; do
  case "$1" in
    --url) URL=${2:-} ;;
    --apps) APPS=${2:-} ;;
    --email) EMAIL=${2:-} ;;
    --updates) UPDATES=${2:-} ;;
    --updates-token) UPDATES_TOKEN=${2:-} ;;
    *) die "option inconnue : $1" ;;
  esac
  shift 2
done

[ "$(id -u)" = 0 ] || die 'à lancer avec sudo'
[ -d /run/systemd/system ] || die 'systemd est nécessaire'
command -v docker >/dev/null || die 'installer Docker : https://docs.docker.com/engine/install/'
docker compose version >/dev/null 2>&1 || die 'le plugin « docker compose » est nécessaire'
command -v git >/dev/null || die 'installer git'
command -v node >/dev/null || die 'installer Node.js 24 ou plus : https://nodejs.org/'
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || die 'Node.js 24 ou plus est nécessaire'
NODE=$(command -v node)
case "$NODE" in
  /home/* | /root/*) die "Node.js doit être installé pour tout le système, pas dans un dossier personnel ($NODE)" ;;
esac
[ "$SOURCE" != "$APP" ] || die "lancer le script depuis les nouveaux fichiers, pas depuis $APP"

FIRST=0
[ -f "$ETC/platform.env" ] || FIRST=1
IP=${NKSERV_IP:-}
ACME=0 PLATFORM_PROXY=1 BESIDE=0 PORT=3000 PROXY_PORT=80
if [ $FIRST = 1 ]; then
  if [ -z "$IP" ]; then
    # L'adresse vue d'internet. À défaut, celle de la carte réseau (serveur sur un réseau privé).
    IP=$(node -e 'fetch("https://api.ipify.org",{signal:AbortSignal.timeout(5000)}).then(r=>r.text()).then(t=>process.stdout.write(t.trim()),()=>{})')
    [[ $IP =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || IP=$(hostname -I | awk '{print $1}')
  fi
  [[ $IP =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || die 'adresse du serveur introuvable : relancer avec NKSERV_IP=1.2.3.4'
  busy() { [ -n "$(ss -ltnH "sport = :$1")" ]; }
  # Un Dokploy déjà là garde ses ports et ses sites : nkserv s'installe à côté, puis le reprend depuis Administration.
  if docker ps --format '{{.Names}}' | grep -Eq '^dokploy([.-]|$)' && { busy 80 || busy 443 || busy 3000; }; then
    BESIDE=1 PORT=3080 PROXY_PORT=8880
    [ -z "$URL$APPS$EMAIL" ] || die 'à côté de Dokploy, le domaine se règle après la bascule : relancer sans --url, --apps ni --email'
  fi
  if [ $BESIDE = 1 ]; then PORTS="$PORT $PROXY_PORT 8443"; else PORTS="80 443 $PORT"; fi
  for port in $PORTS; do
    ! busy "$port" || die "le port $port est déjà utilisé"
  done
  if [ -n "$URL$APPS$EMAIL" ]; then
    [ -n "$URL" ] && [ -n "$APPS" ] && [ -n "$EMAIL" ] || die '--url, --apps et --email vont ensemble'
    case "$URL" in
      https://*) ACME=1 ;;
      *) die '--url doit commencer par https://' ;;
    esac
    HOST=${URL#https://}
    HOST=${HOST%%/*}
    case "$HOST" in
      "$APPS" | *".$APPS") die "l'interface ne doit pas être sous le domaine des applications" ;;
    esac
  else
    # Sans domaine : sslip.io fait pointer n'importe quel nom sous <ip>.sslip.io vers le serveur.
    URL="http://$IP:$PORT"
    APPS="$IP.sslip.io"
  fi
fi

id nkserv >/dev/null 2>&1 || useradd --system --home-dir "$STATE" --shell /usr/sbin/nologin nkserv
install -d -m 755 "$ETC"
install -d -m 750 -o nkserv -g nkserv "$STATE"
install -d -m 700 "$STATE-agent" /var/backups/nkserv
install -d -m 755 "$STATE-update"

if [ -z "$UPDATES" ] && [ ! -f "$ETC/update.env" ]; then
  UPDATES=$(git -c safe.directory="$SOURCE" -C "$SOURCE" remote get-url origin 2>/dev/null || true)
  case "$UPDATES" in https://*) ;; *) UPDATES=$(node -p 'require(process.argv[1]).repository' "$SOURCE/package.json") ;; esac
fi
if [ -n "$UPDATES" ]; then
  # Le fichier est relu par le shell de mise à jour : aucun caractère qu'il pourrait interpréter.
  [[ $UPDATES =~ ^https://[A-Za-z0-9._~:/-]+$ ]] || die '--updates : adresse https:// sans identifiants attendue'
  [[ $UPDATES_TOKEN =~ ^[A-Za-z0-9._-]*$ ]] || die '--updates-token : jeton invalide'
  (
    umask 027
    printf 'NKSERV_UPDATE_URL=%s\nNKSERV_UPDATE_TOKEN=%s\n' "$UPDATES" "$UPDATES_TOKEN" >"$ETC/update.env"
  )
  chgrp nkserv "$ETC/update.env"
fi

# Construire à côté : si une étape échoue, la version en service ne change pas.
echo 'Copie et construction…'
rm -rf "$APP.new"
install -d "$APP.new"
tar -C "$SOURCE" --exclude=node_modules --exclude=.git --exclude=data --exclude=.env --exclude=web/dist -cf - . |
  tar -C "$APP.new" -xf -
(cd "$APP.new" && npm ci --no-audit --no-fund && npm run build:web)
chmod -R a+rX "$APP.new"

if [ $FIRST = 1 ]; then
  secret() { node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))'; }
  DB_PASSWORD=$(secret)
  PROXY_TOKEN=$(secret)
  AGENT_TOKEN=$(secret)
  SETUP_CODE=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(12).toString("base64url"))')
  umask 077
  echo "NKSERV_DB_PASSWORD=$DB_PASSWORD" >"$ETC/db.env"
  cat >"$ETC/agent.env" <<EOF
NKSERV_AGENT_URL=ws://127.0.0.1:$PORT/agent
NKSERV_AGENT_TOKEN=$AGENT_TOKEN
NKSERV_PROXY_TOKEN=$PROXY_TOKEN
NKSERV_PORT=$PORT
NKSERV_PROXY_PORT=$PROXY_PORT
NKSERV_PUBLIC_PROXY=1
NKSERV_ACME_EMAIL=$EMAIL
EOF
  # Écrit en dernier : sa présence signifie que la configuration est complète.
  cat >"$ETC/platform.env" <<EOF
DATABASE_URL=postgres://nkserv:$DB_PASSWORD@127.0.0.1:5444/nkserv
NKSERV_MASTER_KEY=$(secret)
NKSERV_PROXY_TOKEN=$PROXY_TOKEN
NKSERV_HOST=0.0.0.0
NKSERV_PORT=$PORT
NKSERV_SERVER_IP=$IP
NKSERV_SETUP_CODE=$SETUP_CODE
NKSERV_PUBLIC_URL=$URL
NKSERV_APPS_DOMAIN=$APPS
NKSERV_PROXY_PORT=$PROXY_PORT
NKSERV_PROXY_PLATFORM=$PLATFORM_PROXY
NKSERV_TRUST_PROXY=1
NKSERV_ACME=$ACME
EOF
  umask 022
  chgrp nkserv "$ETC/platform.env"
  chmod 640 "$ETC/platform.env"
fi

echo 'Base de données…'
docker compose -p nkserv --env-file "$ETC/db.env" -f "$APP.new/deploy/compose.yml" up -d --wait
if [ $FIRST = 0 ]; then
  echo 'Sauvegarde avant la mise à jour…'
  bash "$APP.new/deploy/backup.sh"
fi
(cd "$APP.new" && node --env-file="$ETC/platform.env" scripts/migrate.ts)
# À chaque fois, et sans effet une fois le compte créé : une première installation coupée se termine en la relançant.
value() { sed -n "s/^$2=//p" "$ETC/$1.env"; }
NEW=$(cd "$APP.new" && NKSERV_AGENT_TOKEN=$(value agent NKSERV_AGENT_TOKEN) node --env-file="$ETC/platform.env" scripts/init.ts)

echo 'Démarrage…'
rm -rf "$APP.old" "$APP.failed"
[ ! -d "$APP" ] || mv "$APP" "$APP.old"
mv "$APP.new" "$APP"
for unit in "$APP"/deploy/nkserv-*; do
  unit=${unit##*/}
  sed "s|@NODE@|$NODE|g" "$APP/deploy/$unit" >"/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable nkserv-platform nkserv-agent nkserv-backup.timer nkserv-update.path
systemctl start nkserv-backup.timer nkserv-update.path

# La version n'est retenue que si la plateforme répond et que l'agent reste en marche.
# Un agent qui redémarre en boucle paraît actif un instant : il doit tenir sans redémarrage.
stays_up() {
  local before
  before=$(systemctl show -p NRestarts --value nkserv-agent)
  sleep 10
  systemctl is-active --quiet nkserv-agent && [ "$(systemctl show -p NRestarts --value nkserv-agent)" = "$before" ]
}

healthy() {
  systemctl restart nkserv-platform nkserv-agent
  local address
  address=$(sed -n 's/^NKSERV_HOST=//p' "$ETC/platform.env"):$(sed -n 's/^NKSERV_PORT=//p' "$ETC/platform.env")
  address=${address/#0.0.0.0/127.0.0.1}
  for _ in $(seq 30); do
    sleep 2
    node -e 'fetch(process.argv[1]).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' "http://$address/health" &&
      stays_up && return 0
  done
  return 1
}

if ! healthy; then
  [ -d "$APP.old" ] || die 'nkserv ne démarre pas : journalctl -u nkserv-platform -u nkserv-agent'
  mv "$APP" "$APP.failed"
  mv "$APP.old" "$APP"
  healthy || die 'ni la nouvelle version ni la précédente ne démarrent : journalctl -u nkserv-platform'
  die 'la nouvelle version ne démarre pas, la précédente a été remise en service'
fi

echo
echo 'nkserv est en service.'
if [ -n "$NEW" ]; then
  PORT=$(value platform NKSERV_PORT) SETUP_CODE=$(value platform NKSERV_SETUP_CODE)
  echo
  echo 'Ouvrez ce lien pour créer votre compte :'
  echo "  $(value platform NKSERV_PUBLIC_URL)/?code=$SETUP_CODE"
  echo
  if [ "$PORT" = 3080 ]; then
    echo "Dokploy tourne toujours. Pour le reprendre : Administration, puis Dokploy."
    echo "Si un pare-feu protège ce serveur, ouvrez-y les ports $PORT et 8880."
    echo
  fi
  echo "Copiez aussi $ETC/platform.env hors du serveur : sa clé chiffre les données."
fi
grep -q userns < <(docker info --format '{{.SecurityOptions}}') ||
  echo "Attention : userns-remap est absent. Lire docs/production.md avant d'accueillir des inconnus."
