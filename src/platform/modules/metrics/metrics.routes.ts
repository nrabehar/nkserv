import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { livePoints } from './live.ts'

/** Trafic du mois en cours, en octets. */
async function monthTraffic(column: 'service_id' | 'user_id', id: string) {
  const row = await queryOne(
    `SELECT coalesce(sum(quantity) FILTER (WHERE metric = 'ingress_gb'), 0)::float * 1e9 AS "in",
            coalesce(sum(quantity) FILTER (WHERE metric = 'egress_gb'), 0)::float * 1e9 AS "out"
     FROM usage_daily WHERE ${column} = $1 AND day >= date_trunc('month', current_date)`,
    [id],
  )
  return { in: row!.in as number, out: row!.out as number }
}

export async function metricsRoutes(app: FastifyInstance) {
  // Tous les services visibles d'un coup : la page Surveillance n'interroge qu'une adresse par seconde.
  app.get<ApiRequest>('/api/live', async (req) => {
    const services = await queryMany(
      `SELECT s.id FROM services s JOIN projects p ON p.id = s.project_id
       LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
       WHERE p.user_id = $1 OR m.user_id IS NOT NULL`,
      [req.user.id],
    )
    return {
      services: Object.fromEntries(services.map(({ id }) => [id, livePoints(id)])),
      month: await monthTraffic('user_id', req.user.id),
    }
  })

  app.get<ApiRequest>('/api/services/:id/metrics', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'viewer')
    return { points: livePoints(service.id), month: await monthTraffic('service_id', service.id) }
  })
}
