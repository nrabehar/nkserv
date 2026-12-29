// Vues d'exploitation qui traversent les projets : conteneurs, requêtes reçues et planifications.
import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { badRequest, UUID_TEXT } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { askAgent, isServerOnline, latestSamples } from '../servers/agent-hub.ts'

/** Les services que la personne possède ou dont elle est membre ; tous pour l'administrateur qui le demande. */
const accessible = (userId: string, everything: boolean) =>
  queryMany(
    `SELECT s.id, s.name, p.name AS project, p.server_id, u.email AS owner,
       CASE WHEN p.user_id = $1 THEN 'owner' ELSE coalesce(m.role, 'viewer') END AS access
     FROM services s JOIN projects p ON p.id = s.project_id JOIN users u ON u.id = p.user_id
     LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
     WHERE $2 OR p.user_id = $1 OR m.user_id IS NOT NULL ORDER BY p.name, s.name`,
    [userId, everything],
  )

const byServer = (services: Row[]) => {
  const groups = new Map<string, Row[]>()
  for (const service of services) groups.set(service.server_id, [...(groups.get(service.server_id) ?? []), service])
  return [...groups].filter(([serverId]) => isServerOnline(serverId))
}

export async function consoleRoutes(app: FastifyInstance) {
  app.get('/api/containers', async (req) => {
    const everything = req.user.role === 'admin' && (req.query as { all?: string }).all === '1'
    const services = await accessible(req.user.id, everything)
    const found = await Promise.all(
      byServer(services).map(async ([serverId, group]) => {
        const containers = await askAgent<any[]>(serverId, 'containers', { serviceIds: group.map((service) => service.id) })
        return containers.map((container) => {
          const service = group.find((entry) => entry.id === container.serviceId)!
          return {
            ...container,
            cpu: latestSamples.get(container.id)?.cpu ?? 0,
            service: service.name,
            project: service.project,
            access: service.access,
            owner: everything ? service.owner : undefined,
          }
        })
      }),
    )
    return found.flat().sort((a, b) => `${a.project}/${a.service}/${a.unit}`.localeCompare(`${b.project}/${b.service}/${b.unit}`))
  })

  app.get('/api/requests', async (req) => {
    const services = await accessible(req.user.id, false)
    // Seulement des adresses vérifiées : un domaine réclamé sans preuve ne montre rien.
    const domains = await queryMany('SELECT hostname, service_id FROM domains WHERE verified AND service_id = ANY($1)', [
      services.map((service) => service.id),
    ])
    const found = await Promise.all(
      byServer(services).map(async ([serverId, group]) => {
        const ids = new Set(group.map((service) => service.id))
        const hosts = domains.filter((domain) => ids.has(domain.service_id)).map((domain) => domain.hostname)
        return hosts.length ? askAgent<any[]>(serverId, 'accessLog', { hosts, limit: 300 }) : []
      }),
    )
    return found
      .flat()
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 300)
      .map((entry) => {
        const serviceId = domains.find((domain) => domain.hostname === entry.host)?.service_id
        return { ...entry, serviceId, service: services.find((service) => service.id === serviceId)?.name }
      })
  })

  app.get('/api/schedules', async (req) => {
    const services = await accessible(req.user.id, false)
    const ids = services.map((service) => service.id)
    const tasks = await queryMany(
      `SELECT id, service_id, name, schedule, enabled, command, last_run AS "lastRun", last_code AS "lastCode"
       FROM cron_tasks WHERE service_id = ANY($1) ORDER BY name`,
      [ids],
    )
    const backups = await queryMany(
      'SELECT id AS service_id, backup_every_hours AS every, backup_keep AS keep FROM services WHERE id = ANY($1) AND backup_every_hours IS NOT NULL',
      [ids],
    )
    const about = (serviceId: string) => {
      const service = services.find((entry) => entry.id === serviceId)!
      return { serviceId, service: service.name, project: service.project, access: service.access }
    }
    return {
      tasks: tasks.map(({ service_id, command, ...task }) => ({
        ...task,
        ...about(service_id),
        command: about(service_id).access === 'viewer' ? '' : command,
      })),
      backups: backups.map(({ service_id, ...backup }) => ({ ...backup, ...about(service_id) })),
    }
  })
}

export async function serverMaintenanceRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  const server = async (id: string) => {
    if (!UUID_TEXT.test(id) || !(await queryOne('SELECT 1 FROM servers WHERE id = $1', [id]))) badRequest('Serveur inconnu')
    if (!isServerOnline(id)) throw new HttpError(409, 'Serveur injoignable')
    return id
  }

  app.get<ApiRequest>('/api/admin/servers/:id/disk', async (req) => askAgent(await server(req.params.id), 'diskUsage', {}))

  app.post<ApiRequest>('/api/admin/servers/:id/cleanup', async (req) => {
    const result = await askAgent(await server(req.params.id), 'cleanup', {})
    await audit(req, 'serveur.nettoyer', req.params.id)
    return result
  })

  app.post<ApiRequest>('/api/admin/servers/:id/restart-proxy', async (req) => {
    await askAgent(await server(req.params.id), 'restartProxy', {})
    await audit(req, 'serveur.proxy.redemarrer', req.params.id)
    return { ok: true }
  })
}
