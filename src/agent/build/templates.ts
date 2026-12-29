/** Un build ne peut charger que l'interpréteur de Dockerfile officiel. */
export const BUILDKIT_CONFIG = `[worker.oci]
  max-parallelism = 2
[frontend."gateway.v0"]
  allowedRepositories = ["docker/dockerfile", "docker.io/docker/dockerfile"]
`
// Nginx écoute sur PORT comme les autres modèles : son point d'entrée remplit le gabarit au démarrage.
const STATIC_SITE = `FROM nginxinc/nginx-unprivileged:1.30-alpine
ENV PORT=3000
USER root
RUN mkdir -p /etc/nginx/templates && printf '%s\\n' 'server {' '  listen \${PORT};' '  root /usr/share/nginx/html;' '}' > /etc/nginx/templates/default.conf.template
USER 101
COPY . /usr/share/nginx/html
`
const NODE_APP = `FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY . .
RUN --mount=type=secret,id=env . /run/secrets/env && if [ -f package-lock.json ]; then npm ci --include=dev; else npm install --include=dev; fi && npm run build --if-present
USER node
CMD ["npm", "start"]
`
// Apache écoute sur PORT ; le dossier « public » est servi quand il existe (Laravel, Symfony).
const PHP_APP = `FROM php:8.4-apache
ENV PORT=3000
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/html
COPY . .
RUN sed -ri 's/^Listen 80$/Listen \${PORT}/' /etc/apache2/ports.conf && sed -ri 's/:80>/:\${PORT}>/' /etc/apache2/sites-available/000-default.conf && a2enmod rewrite
RUN if [ -d public ]; then sed -ri 's#/var/www/html#/var/www/html/public#' /etc/apache2/sites-available/000-default.conf; fi
RUN --mount=type=secret,id=env . /run/secrets/env && if [ -f composer.json ]; then apt-get update -qq && apt-get install -y -qq unzip && composer install --no-dev --no-interaction --optimize-autoloader; fi
RUN chown -R www-data:www-data /var/www/html
`
const GO_APP = `FROM golang:1.26-alpine AS build
WORKDIR /src
COPY . .
RUN --mount=type=secret,id=env . /run/secrets/env && CGO_ENABLED=0 go build -trimpath -o /out/app .

FROM alpine:3
RUN apk add --no-cache ca-certificates tzdata
ENV PORT=3000
WORKDIR /app
COPY --from=build /src /app
COPY --from=build /out/app /usr/local/bin/app
USER nobody
CMD ["app"]
`
/** Dockerfile généré quand le dépôt n'en contient pas. */
export const GENERATED_DOCKERFILES = { static: STATIC_SITE, node: NODE_APP, php: PHP_APP, go: GO_APP }
