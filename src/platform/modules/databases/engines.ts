import { type Row } from '../../core/database.ts'

// Le contenu d'un volume suit la version majeure : elle est enregistrée à la création et ne change plus.
// Une version retirée de l'offre garde sa ligne ici, sinon les bases qui l'utilisent ne se déploieraient plus.
export const ENGINES = {
  postgres: { image: (version: string) => `postgres:${version}-alpine`, versions: ['18', '17', '16', '15'] },
  mysql: { image: (version: string) => `mysql:${version}`, versions: ['8.4', '8.0'] },
  redis: { image: (version: string) => `redis:${version}-alpine`, versions: ['8', '7'] },
  mariadb: { image: (version: string) => `mariadb:${version}`, versions: ['11.8', '11.4', '10.11'] },
  mongodb: { image: (version: string) => `mongo:${version}`, versions: ['8', '7'] },
}

export type Engine = keyof typeof ENGINES

/** Celle des bases créées avant que la version soit enregistrée. Ne doit jamais changer. */
const UNRECORDED: Record<Engine, string> = { postgres: '18', mysql: '8.4', redis: '8', mariadb: '11.8', mongodb: '8' }

export const databaseImage = (engine: Engine, version = UNRECORDED[engine]) => ENGINES[engine].image(version)

/** PostgreSQL 18 range ses données un dossier plus haut que les versions précédentes. */
export function databasePath(engine: Engine, version: string): string {
  if (engine === 'postgres') return Number(version) >= 18 ? '/var/lib/postgresql' : '/var/lib/postgresql/data'
  return { mysql: '/var/lib/mysql', mariadb: '/var/lib/mysql', redis: '/data', mongodb: '/data/db' }[engine]
}

export const databaseEnv = (engine: Engine, password: string): Record<string, string> =>
  ({
    postgres: { POSTGRES_PASSWORD: password, POSTGRES_DB: 'app' },
    mysql: { MYSQL_ROOT_PASSWORD: password, MYSQL_DATABASE: 'app' },
    redis: { REDIS_PASSWORD: password },
    mariadb: { MARIADB_ROOT_PASSWORD: password, MARIADB_DATABASE: 'app' },
    mongodb: { MONGO_INITDB_ROOT_USERNAME: 'root', MONGO_INITDB_ROOT_PASSWORD: password },
  })[engine]

/** Les réglages d'une base, que l'utilisateur ne peut pas remplacer. */
export const DATABASE_KEYS =
  /^(POSTGRES_(PASSWORD|DB)|(MYSQL|MARIADB)_(ROOT_PASSWORD|DATABASE)|REDIS_PASSWORD|MONGO_INITDB_ROOT_(USERNAME|PASSWORD))$/

export const databasePassword = (env: Record<string, string>) =>
  env.POSTGRES_PASSWORD ??
  env.MYSQL_ROOT_PASSWORD ??
  env.MARIADB_ROOT_PASSWORD ??
  env.REDIS_PASSWORD ??
  env.MONGO_INITDB_ROOT_PASSWORD

export const databaseUrl = (service: Row, password: string) =>
  ({
    postgres: `postgres://postgres:${password}@${service.name}:5432/app`,
    mysql: `mysql://root:${password}@${service.name}:3306/app`,
    redis: `redis://:${password}@${service.name}:6379`,
    mariadb: `mysql://root:${password}@${service.name}:3306/app`,
    mongodb: `mongodb://root:${password}@${service.name}:27017/app?authSource=admin`,
  })[service.config.engine as Engine]
