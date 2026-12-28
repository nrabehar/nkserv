/** Un build ne peut charger que l'interpréteur de Dockerfile officiel. */
export const BUILDKIT_CONFIG = `[worker.oci]
  max-parallelism = 2
[frontend."gateway.v0"]
  allowedRepositories = ["docker/dockerfile", "docker.io/docker/dockerfile"]
`
const STATIC_SITE = `FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY . /usr/share/nginx/html
`
const NODE_APP = `FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY . .
RUN if [ -f package-lock.json ]; then npm ci --include=dev; else npm install --include=dev; fi && npm run build --if-present
USER node
CMD ["npm", "start"]
`
/** Dockerfile généré quand le dépôt n'en contient pas. */
export const GENERATED_DOCKERFILES = { static: STATIC_SITE, node: NODE_APP }
