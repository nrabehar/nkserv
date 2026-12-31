import { randomUUID } from 'node:crypto'
import { type Db, queryOne, type Row } from '../../core/database.ts'
import { appsDomainOf } from '../servers/apps-domain.ts'
import { isConfigured } from '../services/service.input.ts'
import { composeTargets } from './route.input.ts'

/** Un service qui répond à des visiteurs, et dont la source est connue. */
const canBeReached = (service: Row) => service.kind !== 'database' && isConfigured(service.kind, service.config)

/** Donne une adresse de la plateforme à un service neuf : il est en ligne dès son premier déploiement. */
export async function addPlatformAddress(db: Db, service: Row): Promise<void> {
  if (!canBeReached(service)) return
  const server = (await queryOne(
    'SELECT s.name FROM servers s JOIN projects p ON p.server_id = s.id WHERE p.id = $1',
    [service.project_id],
    db,
  ))!
  const unit = service.kind === 'compose' ? (composeTargets(service).find((target) => target.front)?.name ?? null) : null
  await db.query(
    "INSERT INTO domains(service_id, user_id, hostname, platform, verified, token, unit) VALUES ($1,$2,$3,true,true,'',$4)",
    [service.id, service.user_id, `${service.name}-${randomUUID().slice(0, 8)}.${appsDomainOf(server.name)}`, unit],
  )
}
