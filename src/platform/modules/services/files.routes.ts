import type { FastifyInstance } from 'fastify'
import { queryMany } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { composeTargets } from '../domains/route.input.ts'
import { parseFiles, readFiles } from './service.files.ts'
import { encryptJson } from './service.helpers.ts'

export async function filesRoutes(app: FastifyInstance) {
  app.get<ApiRequest>('/api/services/:id/files', async (req) => ({
    files: readFiles(await findShared('services', req.params.id, req.user.id, 'developer')),
  }))

  app.put<ApiRequest>('/api/services/:id/files', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    if (service.kind === 'database') badRequest('Une base de données n’a pas de fichiers de configuration')
    const targets = service.kind === 'compose' ? composeTargets(service).map((target) => target.name) : []
    if (service.kind === 'compose' && !targets.length) badRequest('Enregistrer d’abord le fichier Compose')
    const files = parseFiles(req.body?.files, targets)
    await queryMany('UPDATE services SET files_enc = $2 WHERE id = $1', [service.id, files.length ? encryptJson(files) : null])
    await audit(req, 'service.fichiers', service.id, { fichiers: files.map((file) => file.path) })
    return { ok: true }
  })
}
