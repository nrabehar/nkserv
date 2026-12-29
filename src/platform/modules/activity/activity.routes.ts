// Vues qui traversent les projets : les siens et ceux où l'on est membre.
import type { FastifyInstance } from 'fastify'
import { queryMany } from '../../core/database.ts'
import { deploymentView } from '../deployments/deployment.view.ts'
import { appUrl } from '../domains/app-url.ts'

const MINE = `JOIN projects p ON p.id = s.project_id
  LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
  WHERE (p.user_id = $1 OR m.user_id IS NOT NULL)`

export async function activityRoutes(app: FastifyInstance) {
  app.get('/api/deployments', async (req) => {
    const rows = await queryMany(
      `SELECT d.*, s.name AS service_name, p.name AS project_name
       FROM deployments d JOIN services s ON s.id = d.service_id ${MINE}
       ORDER BY d.created_at DESC LIMIT 100`,
      [req.user.id],
    )
    return rows.map((row) => ({
      ...deploymentView(row),
      serviceId: row.service_id,
      service: row.service_name,
      project: row.project_name,
    }))
  })

  app.get('/api/domains', async (req) => {
    const rows = await queryMany(
      `SELECT d.id, d.hostname, d.platform, d.verified, d.service_id, s.name AS service_name, p.name AS project_name,
         s.maintenance, s.main_domain
       FROM domains d JOIN services s ON s.id = d.service_id ${MINE}
       ORDER BY p.name, s.name, d.created_at`,
      [req.user.id],
    )
    return rows.map((row) => ({
      id: row.id,
      hostname: row.hostname,
      url: appUrl(row.hostname),
      platform: row.platform,
      verified: row.verified,
      main: row.main_domain === row.id,
      maintenance: row.maintenance,
      serviceId: row.service_id,
      service: row.service_name,
      project: row.project_name,
    }))
  })
}
