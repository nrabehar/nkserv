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
// Le gestionnaire de paquets est celui du fichier de verrouillage présent dans le dépôt.
const NODE_BUILD = `WORKDIR /app
ENV NODE_ENV=production PORT=3000 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY . .
RUN --mount=type=secret,id=env . /run/secrets/env && set -e; \\
  if [ -f pnpm-lock.yaml ]; then corepack enable; pnpm install --frozen-lockfile --prod=false; run=pnpm; \\
  elif [ -f yarn.lock ]; then corepack enable; YARN_PRODUCTION=false yarn install; run=yarn; \\
  elif [ -f bun.lock ] || [ -f bun.lockb ]; then npm install -g bun; bun install --frozen-lockfile; run=bun; \\
  elif [ -f package-lock.json ]; then npm ci --include=dev; run=npm; \\
  else npm install --include=dev; run=npm; fi; \\
  if node -e 'process.exit(require("./package.json").scripts?.build ? 0 : 1)'; then $run run build; fi
`
const NODE_APP = `FROM node:24-alpine
${NODE_BUILD}USER node
CMD ["npm", "start"]
`
// Un site construit (Vite, Create React App, Astro, Next exporté…) : aucun programme ne tourne, Nginx sert le résultat.
// Une adresse inconnue rend index.html, pour les routes gérées dans le navigateur.
const BUILT_SITE = `FROM node:24-alpine AS build
${NODE_BUILD}RUN for d in dist build out public; do if [ -f "$d/index.html" ]; then mv "$d" /site; exit 0; fi; done; \\
  found=$(find dist -maxdepth 3 -name index.html 2>/dev/null | head -n 1); \\
  if [ -n "$found" ]; then mv "$(dirname "$found")" /site; exit 0; fi; \\
  echo "Aucun index.html dans dist, build, out ou public. Pour un serveur, ajouter un script start." >&2; exit 1

FROM nginxinc/nginx-unprivileged:1.30-alpine
ENV PORT=3000
USER root
RUN mkdir -p /etc/nginx/templates && printf '%s\\n' 'server {' '  listen \${PORT};' '  root /usr/share/nginx/html;' '  location / { try_files $uri $uri.html $uri/ /index.html; }' '}' > /etc/nginx/templates/default.conf.template
USER 101
COPY --from=build /site /usr/share/nginx/html
`
/** Démarre ce que le dépôt contient : Procfile, Django, puis FastAPI ou Flask dans un fichier au nom courant. */
const PYTHON_START = `#!/bin/sh
set -e
has() { python -c "import importlib.util, sys; sys.exit(importlib.util.find_spec(sys.argv[1]) is None)" "$1"; }
if [ -f Procfile ]; then
  web=$(sed -n 's/^web:[[:space:]]*//p' Procfile | head -n 1)
  [ -z "$web" ] || exec sh -c "exec $web"
fi
if [ -f manage.py ]; then
  settings=$(find . -maxdepth 3 -name wsgi.py -not -path './.venv/*' | head -n 1)
  if [ -n "$settings" ] && has gunicorn; then
    module=$(echo "$settings" | sed 's#^\\./##; s#\\.py$##; s#/#.#g')
    exec gunicorn --bind "0.0.0.0:$PORT" "$module"
  fi
  exec python manage.py runserver "0.0.0.0:$PORT"
fi
for file in main.py app.py server.py wsgi.py asgi.py app/main.py src/main.py; do
  [ -f "$file" ] || continue
  module=$(echo "$file" | sed 's#\\.py$##; s#/#.#g')
  name=$(sed -nE 's/^([A-Za-z_][A-Za-z0-9_]*)[^=]*=[[:space:]]*(FastAPI|Starlette|Flask)\\(.*/\\1 \\2/p' "$file" | head -n 1)
  case "$name" in
    *Flask) if has gunicorn; then exec gunicorn --bind "0.0.0.0:$PORT" "$module:\${name% *}"; fi
      exec python -m flask --app "$module:\${name% *}" run --host 0.0.0.0 --port "$PORT" ;;
    *FastAPI | *Starlette) if has uvicorn; then exec python -m uvicorn "$module:\${name% *}" --host 0.0.0.0 --port "$PORT"; fi ;;
  esac
  exec python "$file"
done
echo 'Rien à démarrer : ajouter un Procfile avec une ligne « web: commande ».' >&2
exit 1
`
// Flask, Django et FastAPI reçoivent un vrai serveur si le projet n'en déclare pas : le leur est fait pour le développement.
const PYTHON_APP = `FROM python:3.13-slim
WORKDIR /app
ENV PORT=3000 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_ROOT_USER_ACTION=ignore PATH=/app/.venv/bin:$PATH
COPY . .
RUN --mount=type=secret,id=env . /run/secrets/env && set -e; \\
  if [ -f uv.lock ]; then pip install -q uv; uv sync --frozen --no-dev; \\
  elif [ -f poetry.lock ]; then pip install -q poetry; POETRY_VIRTUALENVS_IN_PROJECT=true poetry install --only main --no-root --no-interaction; \\
  elif [ -f requirements.txt ]; then pip install -r requirements.txt; \\
  elif [ -f Pipfile ]; then pip install -q pipenv; pipenv install --system --skip-lock; \\
  elif [ -f pyproject.toml ]; then pip install .; fi; \\
  has() { python -c "import importlib.util, sys; sys.exit(importlib.util.find_spec(sys.argv[1]) is None)" "$1"; }; \\
  add() { has "$1" || /usr/local/bin/pip --python "$(command -v python)" install -q "$1"; }; \\
  if has django || has flask; then add gunicorn; fi; if has fastapi || has starlette; then add uvicorn; fi; \\
  if [ -f manage.py ] && grep -rqs STATIC_ROOT --include='*.py' .; then python manage.py collectstatic --noinput; fi
COPY <<'NKSERV' /usr/local/bin/demarrer
${PYTHON_START}NKSERV
RUN chmod 755 /usr/local/bin/demarrer && useradd --system --create-home app && chown -R app /app
USER app
CMD ["demarrer"]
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
export const GENERATED_DOCKERFILES = {
  static: STATIC_SITE,
  site: BUILT_SITE,
  node: NODE_APP,
  python: PYTHON_APP,
  php: PHP_APP,
  go: GO_APP,
}

/** Sans script « start », un projet qui se construit est un site : Nginx le sert. */
export function nodeMode(packageJson: string): 'node' | 'site' {
  try {
    const { scripts, main } = JSON.parse(packageJson)
    return scripts?.build && !scripts.start && !main ? 'site' : 'node'
  } catch {
    // Fichier illisible : npm l'expliquera mieux dans le journal.
    return 'node'
  }
}

/** Fichiers qui annoncent un projet Python. */
export const PYTHON_FILES = ['requirements.txt', 'pyproject.toml', 'Pipfile', 'manage.py']
