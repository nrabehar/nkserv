#!/usr/bin/env bash
# Sauvegarde la base de nkserv et ses réglages (dont la clé de chiffrement). Garde les 14 dernières.
# Les sauvegardes restent sur ce serveur : les copier ailleurs.
set -euo pipefail
umask 077
DIR=/var/backups/nkserv
STAMP=$(date +%Y%m%d-%H%M%S)
docker exec nkserv-postgres pg_dump -U nkserv nkserv | gzip >"$DIR/base-$STAMP.sql.gz.part"
mv "$DIR/base-$STAMP.sql.gz.part" "$DIR/base-$STAMP.sql.gz"
tar -C /etc -czf "$DIR/reglages-$STAMP.tar.gz" nkserv
for kind in base reglages; do
  # shellcheck disable=SC2012 # noms créés par ce script, sans espaces
  ls -1t "$DIR/$kind"-*.gz | tail -n +15 | while read -r old; do rm -- "$old"; done
done
