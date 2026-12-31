import { Database, Globe, Layers } from 'lucide-react'
import { type ComponentType, createElement } from 'react'
import type { ServiceConfig, ServiceKind } from '@/api/types'
import {
  DockerIcon,
  GithubIcon,
  GitIcon,
  GitlabIcon,
  MariadbIcon,
  MongodbIcon,
  MysqlIcon,
  PostgresqlIcon,
  RedisIcon,
} from './logos.tsx'

type Icon = ComponentType<{ className?: string }>

export const ENGINE_ICONS: Record<string, Icon> = {
  postgres: PostgresqlIcon,
  mysql: MysqlIcon,
  mariadb: MariadbIcon,
  mongodb: MongodbIcon,
  redis: RedisIcon,
}

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname : '')

/** Le logo de la source ; un dessin neutre tant qu'elle n'est pas choisie. */
function iconOf({ kind, config }: { kind: ServiceKind; config: ServiceConfig }): Icon {
  if (kind === 'database') return ENGINE_ICONS[config.engine ?? ''] ?? Database
  if (kind === 'compose') return Layers
  if (kind === 'image') return config.image ? DockerIcon : Globe
  if (!config.url) return Globe
  const host = hostOf(config.url)
  return host === 'github.com' ? GithubIcon : host.startsWith('gitlab') ? GitlabIcon : GitIcon
}

type Props = { service: { kind: ServiceKind; config: ServiceConfig }; className?: string }

export const ServiceIcon = ({ service, className }: Props) => (
  <span aria-hidden className="contents">
    {createElement(iconOf(service), { className })}
  </span>
)
