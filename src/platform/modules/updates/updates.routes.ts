import type { FastifyInstance } from 'fastify'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { audit } from '../audit/audit.service.ts'
import { checkForUpdate, requestUpdate, saveRepositoryToken, updateState } from './update.service.ts'

export async function updateRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin/update', async () => updateState())

  app.post('/api/admin/update/check', async () => {
    await checkForUpdate()
    return updateState()
  })

  app.put<ApiRequest>('/api/admin/update/token', async (req) => {
    await saveRepositoryToken(req.body?.token)
    await audit(req, 'admin.jeton-mises-a-jour', 'dépôt')
    return updateState()
  })

  app.post<ApiRequest>('/api/admin/update', async (req) => {
    await requestUpdate(req.body?.version)
    await audit(req, 'admin.mise-a-jour', String(req.body.version))
    return updateState()
  })
}
