#!/usr/bin/env bash
# Installation en une commande sur un serveur Linux neuf : Docker, Node.js, puis nkserv.
#
#   curl -fsSL https://raw.githubusercontent.com/nrabehar/nkserv/main/deploy/get.sh | sudo bash
#
# Dépôt privé : sudo NKSERV_TOKEN=<jeton GitHub en lecture> bash get.sh
set -euo pipefail

REPOSITORY=${NKSERV_REPOSITORY:-https://github.com/nrabehar/nkserv.git}
SOURCE=/opt/nkserv-source

die() {
  echo "Erreur : $1" >&2
  exit 1
}

main() {
  [ "$(id -u)" = 0 ] || die 'à lancer avec sudo'
  [ -d /run/systemd/system ] || die 'un serveur Linux avec systemd est nécessaire'
  command -v apt-get >/dev/null || command -v dnf >/dev/null || die 'Debian, Ubuntu, Fedora ou RHEL sont pris en charge'

  local missing=()
  for tool in curl git xz; do command -v "$tool" >/dev/null || missing+=("$tool"); done
  command -v ss >/dev/null || missing+=(ss)
  if [ ${#missing[@]} -gt 0 ]; then
    echo 'Outils de base…'
    if command -v apt-get >/dev/null; then
      apt-get update -qq
      DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl git xz-utils iproute2 iptables >/dev/null
    else
      dnf install -y -q ca-certificates curl git xz iproute iptables >/dev/null
    fi
  fi

  if ! command -v docker >/dev/null; then
    echo 'Docker…'
    curl -fsSL https://get.docker.com | sh
  fi
  systemctl enable --now docker >/dev/null

  if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
    echo 'Node.js 24…'
    install_node
  fi

  echo 'Téléchargement de nkserv…'
  if [ -n "${NKSERV_TOKEN:-}" ]; then
    # Par l'environnement : un argument serait visible de tous les comptes du serveur.
    export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader
    GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$NKSERV_TOKEN" | base64 -w0)"
    export GIT_CONFIG_VALUE_0
  fi
  rm -rf "$SOURCE"
  GIT_TERMINAL_PROMPT=0 git clone -q --depth 1 "$REPOSITORY" "$SOURCE" ||
    die 'dépôt inaccessible : pour un dépôt privé, ajouter NKSERV_TOKEN'

  local options=()
  [ -z "${NKSERV_TOKEN:-}" ] || options=(--updates "$REPOSITORY" --updates-token "$NKSERV_TOKEN")
  bash "$SOURCE/deploy/install.sh" "${options[@]}" "$@"
}

install_node() {
  local arch base file work
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) die "processeur non pris en charge : $(uname -m)" ;;
  esac
  base=https://nodejs.org/dist/latest-v24.x
  work=$(mktemp -d)
  curl -fsSL "$base/SHASUMS256.txt" -o "$work/sums"
  file=$(grep -o "node-v[0-9.]*-linux-$arch.tar.xz" "$work/sums" | head -n 1)
  [ -n "$file" ] || die 'Node.js 24 introuvable'
  curl -fsSL "$base/$file" -o "$work/$file"
  (cd "$work" && grep " $file\$" sums | sha256sum -c --quiet -) || die 'Node.js : empreinte incorrecte'
  tar -xJf "$work/$file" -C /usr/local --strip-components=1 --no-same-owner
  rm -rf "$work"
}

# Tout est lu avant d'exécuter : un téléchargement coupé ne lance rien à moitié.
main "$@"
