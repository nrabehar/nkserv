import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseInteger } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { wakeService } from './sleep.service.ts'

export async function sleepRoutes(app: FastifyInstance) {
  app.put<ApiRequest>('/api/services/:id/sleep', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    if (service.kind === 'database') badRequest('Une base ne se met pas en veille : rien ne pourrait la réveiller')
    if (!(await queryOne('SELECT 1 FROM domains WHERE service_id = $1', [service.id])))
      badRequest('Sans adresse publique, rien ne pourrait le réveiller')
    const minutes = req.body?.minutes ? parseInteger(req.body.minutes, 'Délai (minutes)', 1, 10_080) : null
    await queryMany('UPDATE services SET sleep_after_minutes = $2, last_activity = now() WHERE id = $1', [service.id, minutes])
    if (!minutes) await wakeService(service.id)
    await audit(req, 'service.veille', service.id)
    return { ok: true }
  })
}
