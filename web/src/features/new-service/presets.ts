export type ImagePreset = { image: string; label: string; name: string; port: number; memoryMb: number; volume: string }

export const IMAGE_PRESETS: ImagePreset[] = [
  { image: 'nginx:1.29-alpine', label: 'Nginx', name: 'nginx', port: 80, memoryMb: 128, volume: '' },
  { image: 'caddy:2-alpine', label: 'Caddy', name: 'caddy', port: 80, memoryMb: 128, volume: '' },
  { image: 'traefik/whoami:latest', label: 'Whoami (test)', name: 'whoami', port: 80, memoryMb: 64, volume: '' },
  { image: 'adminer:latest', label: 'Adminer', name: 'adminer', port: 8080, memoryMb: 128, volume: '' },
  { image: 'louislam/uptime-kuma:1', label: 'Uptime Kuma', name: 'uptime', port: 3001, memoryMb: 256, volume: '/app/data' },
  { image: 'n8nio/n8n:latest', label: 'n8n', name: 'n8n', port: 5678, memoryMb: 512, volume: '/home/node/.n8n' },
  { image: 'gitea/gitea:1.24', label: 'Gitea', name: 'gitea', port: 3000, memoryMb: 384, volume: '/data' },
  { image: 'vaultwarden/server:latest', label: 'Vaultwarden', name: 'vault', port: 80, memoryMb: 128, volume: '/data' },
  {
    image: 'grafana/grafana-oss:latest',
    label: 'Grafana',
    name: 'grafana',
    port: 3000,
    memoryMb: 384,
    volume: '/var/lib/grafana',
  },
  { image: 'metabase/metabase:latest', label: 'Metabase', name: 'metabase', port: 3000, memoryMb: 1024, volume: '' },
  { image: 'nocodb/nocodb:latest', label: 'NocoDB', name: 'nocodb', port: 8080, memoryMb: 512, volume: '/usr/app/data' },
  { image: 'neosmemo/memos:stable', label: 'Memos', name: 'memos', port: 5230, memoryMb: 256, volume: '/var/opt/memos' },
  { image: 'corentinth/it-tools:latest', label: 'IT Tools', name: 'outils', port: 80, memoryMb: 128, volume: '' },
  { image: 'excalidraw/excalidraw:latest', label: 'Excalidraw', name: 'dessin', port: 80, memoryMb: 128, volume: '' },
  { image: 'stirlingtools/stirling-pdf:latest', label: 'Stirling PDF', name: 'pdf', port: 8080, memoryMb: 1024, volume: '' },
  { image: 'axllent/mailpit:latest', label: 'Mailpit', name: 'mailpit', port: 8025, memoryMb: 128, volume: '' },
  { image: 'ghost:5-alpine', label: 'Ghost', name: 'ghost', port: 2368, memoryMb: 512, volume: '/var/lib/ghost/content' },
]

/** Les versions, de la plus récente à la plus ancienne, comme `ENGINES` de la plateforme. */
export const ENGINES = [
  { value: 'postgres', label: 'PostgreSQL', versions: ['18', '17', '16', '15'] },
  { value: 'mysql', label: 'MySQL', versions: ['8.4', '8.0'] },
  { value: 'redis', label: 'Redis', versions: ['8', '7'] },
  { value: 'mariadb', label: 'MariaDB', versions: ['11.8', '11.4', '10.11'] },
  { value: 'mongodb', label: 'MongoDB', versions: ['8', '7'] },
]

export const COMPOSE_TEMPLATES = [
  { label: 'Site Nginx', text: 'services:\n  web:\n    image: nginx:1.29-alpine\n    ports: ["80"]\n    mem_limit: 128m\n' },
  {
    label: 'Application et cache Redis',
    text: 'services:\n  web:\n    image: traefik/whoami:latest\n    ports: ["80"]\n    mem_limit: 64m\n    depends_on: [cache]\n  cache:\n    image: redis:8-alpine\n    mem_limit: 64m\n',
  },
  {
    label: 'Depuis un dépôt',
    text: 'services:\n  web:\n    build: .\n    ports: ["3000"]\n    mem_limit: 256m\n  cache:\n    image: redis:8-alpine\n    mem_limit: 64m\n',
  },
]

/** Piles prêtes : « __SECRET__ » est remplacé par un mot de passe généré au moment du choix. */
const STACKS = [
  {
    label: 'WordPress et MySQL',
    text: `services:
  web:
    image: wordpress:6-apache
    ports: ["80"]
    mem_limit: 384m
    depends_on: [db]
    environment:
      WORDPRESS_DB_HOST: db
      WORDPRESS_DB_USER: wordpress
      WORDPRESS_DB_PASSWORD: __SECRET__
      WORDPRESS_DB_NAME: wordpress
    volumes: ["site:/var/www/html"]
  db:
    image: mysql:8.4
    mem_limit: 512m
    environment:
      MYSQL_DATABASE: wordpress
      MYSQL_USER: wordpress
      MYSQL_PASSWORD: __SECRET__
      MYSQL_RANDOM_ROOT_PASSWORD: "1"
    volumes: ["data:/var/lib/mysql"]
volumes:
  site:
  data:
`,
  },
  {
    label: 'Umami (statistiques)',
    text: `services:
  web:
    image: ghcr.io/umami-software/umami:postgresql-latest
    ports: ["3000"]
    mem_limit: 384m
    depends_on: [db]
    environment:
      DATABASE_URL: postgresql://umami:__SECRET__@db:5432/umami
      APP_SECRET: __SECRET__
  db:
    image: postgres:18-alpine
    mem_limit: 256m
    environment:
      POSTGRES_USER: umami
      POSTGRES_PASSWORD: __SECRET__
      POSTGRES_DB: umami
    volumes: ["data:/var/lib/postgresql"]
volumes:
  data:
`,
  },
]
COMPOSE_TEMPLATES.push(...STACKS)

export const VOLUME_PICKS = [
  { value: '', label: 'Aucun' },
  { value: '/data', label: '/data' },
  { value: '/app/data', label: '/app/data' },
  { value: '/app/uploads', label: '/app/uploads' },
]
