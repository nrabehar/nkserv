import type { FastifyInstance } from 'fastify'
import { randomToken } from '../../core/crypto.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { parseSlug } from '../../core/validation.ts'
import { readSession } from '../auth/session.ts'
import { assertAccountActive } from '../quotas/quotas.service.ts'
import { terminalTickets } from './terminal.gateway.ts'

export async function terminalRoutes(app: FastifyInstance) {
  // --- Terminal : ticket à usage unique, lié à l'utilisateur, au service et à la session
  app.post<ApiRequest>('/api/services/:id/terminal', async (req) => {
    if (req.via !== 'session') throw new HttpError(403, 'Terminal réservé à l’interface web')
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const ticket = randomToken()
    assertAccountActive(req.user)
    for (const [key, value] of terminalTickets) if (value.until < Date.now()) terminalTickets.delete(key)
    terminalTickets.set(ticket, {
      user: req.user.id,
      actor: req.user.actor_id ?? undefined,
      service: service.id,
      unit: req.body?.unit ? parseSlug(req.body.unit, 'Conteneur') : undefined,
      session: readSession(req)!,
      until: Date.now() + 30_000,
    })
    return { ticket: ticket }
  })
}
