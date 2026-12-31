#!/usr/bin/env bash
# Installe un vrai Dokploy comme le fait son script officiel. Pour une machine jetable seulement.
set -euo pipefail
VERSION=${1:-v0.32.2}
docker swarm init --advertise-addr 127.0.0.1 >/dev/null
docker network create --driver overlay --attachable dokploy-network >/dev/null
mkdir -p /etc/dokploy
chmod 777 /etc/dokploy
openssl rand -hex 16 | tr -d '\n' | docker secret create dokploy_postgres_password - >/dev/null
openssl rand -hex 32 | tr -d '\n' | docker secret create dokploy_auth_secret - >/dev/null
docker service create --quiet --name dokploy-postgres --network dokploy-network \
  --env POSTGRES_USER=dokploy --env POSTGRES_DB=dokploy \
  --env POSTGRES_PASSWORD_FILE=/run/secrets/postgres_password \
  --secret source=dokploy_postgres_password,target=/run/secrets/postgres_password \
  --mount type=volume,source=dokploy-postgres,target=/var/lib/postgresql/data postgres:16
docker service create --quiet --name dokploy --network dokploy-network \
  --mount type=bind,source=/var/run/docker.sock,target=/var/run/docker.sock \
  --mount type=bind,source=/etc/dokploy,target=/etc/dokploy \
  --mount type=volume,source=dokploy,target=/root/.docker \
  --secret source=dokploy_postgres_password,target=/run/secrets/postgres_password \
  --secret source=dokploy_auth_secret,target=/run/secrets/dokploy_auth_secret \
  --publish published=3000,target=3000,mode=host --update-order stop-first \
  -e ADVERTISE_ADDR=127.0.0.1 -e POSTGRES_PASSWORD_FILE=/run/secrets/postgres_password \
  -e BETTER_AUTH_SECRET_FILE=/run/secrets/dokploy_auth_secret "dokploy/dokploy:$VERSION"
for _ in $(seq 60); do
  curl -fs -o /dev/null http://127.0.0.1:3000/ && break
  sleep 2
done
docker run -d --name dokploy-traefik --restart always \
  -v /etc/dokploy/traefik/traefik.yml:/etc/traefik/traefik.yml \
  -v /etc/dokploy/traefik/dynamic:/etc/dokploy/traefik/dynamic \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  -p 80:80 -p 443:443 -p 443:443/udp traefik:v3 >/dev/null
docker network connect dokploy-network dokploy-traefik
