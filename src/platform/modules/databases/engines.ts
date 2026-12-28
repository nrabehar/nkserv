import { type Row } from '../../core/database.ts'

export const ENGINES = {
  postgres: { image: 'postgres:18-alpine', path: '/var/lib/postgresql' },
  mysql: { image: 'mysql:8.4', path: '/var/lib/mysql' },
  redis: { image: 'redis:8-alpine', path: '/data' },
} as const

export type Engine = keyof typeof ENGINES

export const databaseEnv = (engine: Engine, password: string): Record<string, string> =>
  engine === 'postgres'
    ? { POSTGRES_PASSWORD: password, POSTGRES_DB: 'app' }
    : engine === 'mysql'
      ? { MYSQL_ROOT_PASSWORD: password, MYSQL_DATABASE: 'app' }
      : { REDIS_PASSWORD: password }

export const databasePath = (engine: string) => ENGINES[engine as Engine].path

export const databaseUrl = (service: Row, password: string) =>
  ({
    postgres: `postgres://postgres:${password}@${service.name}:5432/app`,
    mysql: `mysql://root:${password}@${service.name}:3306/app`,
    redis: `redis://:${password}@${service.name}:6379`,
  })[service.config.engine as Engine]
