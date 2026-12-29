import { type Row } from '../../core/database.ts'

export const ENGINES = {
  postgres: { image: 'postgres:18-alpine', path: '/var/lib/postgresql' },
  mysql: { image: 'mysql:8.4', path: '/var/lib/mysql' },
  redis: { image: 'redis:8-alpine', path: '/data' },
  mariadb: { image: 'mariadb:11.8', path: '/var/lib/mysql' },
  mongodb: { image: 'mongo:8', path: '/data/db' },
} as const

export type Engine = keyof typeof ENGINES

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

export const databasePath = (engine: string) => ENGINES[engine as Engine].path

export const databaseUrl = (service: Row, password: string) =>
  ({
    postgres: `postgres://postgres:${password}@${service.name}:5432/app`,
    mysql: `mysql://root:${password}@${service.name}:3306/app`,
    redis: `redis://:${password}@${service.name}:6379`,
    mariadb: `mysql://root:${password}@${service.name}:3306/app`,
    mongodb: `mongodb://root:${password}@${service.name}:27017/app?authSource=admin`,
  })[service.config.engine as Engine]
