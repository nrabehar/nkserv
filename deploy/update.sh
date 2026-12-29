#!/usr/bin/env bash
# Installe la version demandée depuis l'interface. Lancé par nkserv-update.service, en root.
# La demande vient de la plateforme, qui n'est pas de confiance ici : elle ne choisit qu'un numéro de version.
# Le dépôt et son jeton sont lus dans /etc/nkserv/update.env, que seul root peut modifier.
set -euo pipefail

REQUEST=/var/lib/nkserv/update-request
STATUS_DIR=/var/lib/nkserv-update

report() {
  local message
  # shellcheck disable=SC1003 # supprime les guillemets et les barres obliques inverses
  message=$(printf '%s' "${3:-}" | tr -d '"\\' | tr '\n' ' ')
  printf '{"state":"%s","version":"%s","message":"%s","at":"%s"}\n' \
    "$1" "$2" "$message" "$(date -u +%FT%TZ)" >"$STATUS_DIR/status.json.part"
  chmod 644 "$STATUS_DIR/status.json.part"
  mv "$STATUS_DIR/status.json.part" "$STATUS_DIR/status.json"
}

main() {
  # Un lien symbolique ferait lire un autre fichier avec les droits de root.
  if [ -L "$REQUEST" ] || [ ! -f "$REQUEST" ]; then
    rm -f -- "$REQUEST"
    return 0
  fi
  local version token
  version=$(head -n 1 -- "$REQUEST" | head -c 32 | tr -d '[:space:]')
  token=$(sed -n 2p -- "$REQUEST" | head -c 256 | tr -d '[:space:]')
  rm -f -- "$REQUEST"
  [[ $version =~ ^v?[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$ ]] || {
    echo 'Demande de mise à jour refusée : version illisible' >&2
    return 1
  }

  # shellcheck disable=SC1091
  . /etc/nkserv/update.env
  [ -n "${NKSERV_UPDATE_URL:-}" ] || {
    report échouée "$version" 'Aucun dépôt de versions réglé'
    return 1
  }
  # Un jeton saisi dans l'interface ne change que l'authentification auprès du dépôt réglé ci-dessus.
  if [[ $token =~ ^[A-Za-z0-9_-]{20,255}$ ]]; then NKSERV_UPDATE_TOKEN=$token; fi
  if [ -n "${NKSERV_UPDATE_TOKEN:-}" ]; then
    # Passé par l'environnement : un argument serait visible de tous les comptes du serveur.
    export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader
    GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$NKSERV_UPDATE_TOKEN" | base64 -w0)"
    export GIT_CONFIG_VALUE_0
  fi

  local current wanted
  current=$(node -p 'require("/opt/nkserv/package.json").version')
  wanted=${version#v}
  if [ "$wanted" = "$current" ] || [ "$(printf '%s\n%s\n' "$current" "$wanted" | sort -V | tail -n 1)" != "$wanted" ]; then
    report échouée "$version" "La version $current est déjà installée ou plus récente"
    return 1
  fi

  report 'en cours' "$version" 'Téléchargement'
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  GIT_TERMINAL_PROMPT=0 git clone -q --depth 1 --branch "$version" -- "$NKSERV_UPDATE_URL" "$work/source" || {
    report échouée "$version" 'Téléchargement impossible'
    return 1
  }
  if [ "$(node -p 'require(process.argv[1]).version' "$work/source/package.json")" != "$wanted" ]; then
    report échouée "$version" "L'étiquette ne correspond pas au numéro de version du code"
    return 1
  fi

  report 'en cours' "$version" 'Installation'
  if bash "$work/source/deploy/install.sh" 2>&1 | tee "$work/log"; then
    report réussie "$version"
  else
    report échouée "$version" "$(grep -m1 '^Erreur' "$work/log" || echo 'Voir : journalctl -u nkserv-update')"
    return 1
  fi
}

# Tout est lu avant d'exécuter : l'installation remplace ce fichier.
main "$@"
exit
