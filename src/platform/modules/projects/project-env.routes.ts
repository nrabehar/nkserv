import type { FastifyInstance } from 'fastify'
import { decrypt } from '../../core/crypto.ts'
import { queryMany } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { audit } from '../audit/audit.service.ts'
import { encryptJson } from '../services/service.helpers.ts'
import { parseEnv } from '../services/service.validation.ts'

export async function projectEnvRoutes(app: FastifyInstance) {
  app.get<ApiRequest>('/api/projects/:id/env', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    return { env: project.env_enc ? JSON.parse(decrypt(project.env_enc)) : {} }
  })

  app.put<ApiRequest>('/api/projects/:id/env', async (req) => {
    if (req.body?.env === undefined) throw new HttpError(400, 'Variables attendues')
    const project = await findOwned('projects', req.params.id, req.user.id)
    await queryMany('UPDATE projects SET env_enc = $2 WHERE id = $1', [project.id, encryptJson(parseEnv(req.body.env))])
    await audit(req, 'projet.variables', project.id)
    return { ok: true }
  })
}
