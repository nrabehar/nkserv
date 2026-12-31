import type { FastifyInstance } from 'fastify'
import { type ApiRequest } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { followsRepository, syncCompose } from './compose.repository.ts'

export async function composeRoutes(app: FastifyInstance) {
  // Lire le dépôt sans déployer : ses conteneurs et ses volumes sont alors connus, pour un domaine ou un import.
  app.post<ApiRequest>('/api/services/:id/compose/read', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    if (!followsRepository(service)) badRequest('Ce service ne suit pas de dépôt')
    await syncCompose(service)
    await audit(req, 'service.lire-depot', service.id)
    return { ok: true }
  })
}
