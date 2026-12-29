import type { FastifyInstance } from 'fastify'
import { decrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseSlug } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { copyService } from '../services/copy.service.ts'
import { encryptJson } from '../services/service.helpers.ts'
import { parseEnv } from '../services/service.validation.ts'
import { environmentOf, findOwnedEnvironment, MAX_ENVIRONMENTS, PRODUCTION } from './environments.service.ts'

export async function environmentsRoutes(app: FastifyInstance) {
  // `from` : copie les variables et les services d'un environnement existant, arrêtés et sans données.
  app.post<ApiRequest>('/api/projects/:id/environments', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const name = parseSlug(req.body?.name, 'Nom de l’environnement')
    const source = req.body?.from ? await environmentOf(project.id, req.body.from) : null
    const created = await transaction(async (db) => {
      await db.query('SELECT 1 FROM projects WHERE id = $1 FOR UPDATE', [project.id])
      const { n } = (await queryOne('SELECT count(*)::int AS n FROM environments WHERE project_id = $1', [project.id], db))!
      if (n >= MAX_ENVIRONMENTS) throw new HttpError(409, `${MAX_ENVIRONMENTS} environnements au plus par projet`)
      const row = (await queryOne(
        'INSERT INTO environments(project_id, name, env_enc) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id, name',
        [project.id, name, source?.env_enc ?? null],
        db,
      ))!
      if (!row) badRequest('Un environnement porte déjà ce nom')
      if (source)
        for (const service of await queryMany(
          'SELECT * FROM services WHERE environment_id = $1 AND preview_of IS NULL ORDER BY created_at',
          [source.id],
          db,
        ))
          await copyService(db, req.user.id, service, { id: row.id, projectId: project.id }, service.name)
      return row
    })
    await audit(req, 'environnement.creer', created.id)
    return created
  })

  app.patch<ApiRequest>('/api/environments/:id', async (req) => {
    const environment = await findOwnedEnvironment(req.params.id, req.user.id)
    if (environment.is_default) badRequest(`L’environnement ${PRODUCTION} ne se renomme pas`)
    const name = parseSlug(req.body?.name, 'Nom de l’environnement')
    const taken = 'SELECT 1 FROM environments WHERE project_id = $1 AND name = $2 AND id <> $3'
    if (await queryOne(taken, [environment.project_id, name, environment.id])) badRequest('Un environnement porte déjà ce nom')
    await queryMany('UPDATE environments SET name = $2 WHERE id = $1', [environment.id, name])
    await audit(req, 'environnement.renommer', environment.id)
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/environments/:id', async (req) => {
    const environment = await findOwnedEnvironment(req.params.id, req.user.id)
    if (environment.is_default) badRequest(`L’environnement ${PRODUCTION} ne se supprime pas`)
    if (await queryOne('SELECT 1 FROM services WHERE environment_id = $1', [environment.id]))
      throw new HttpError(409, 'Supprimer ou déplacer d’abord ses services')
    await askAgent(environment.server_id, 'removeNetwork', { networkId: environment.id })
    await queryMany('DELETE FROM environments WHERE id = $1', [environment.id])
    await audit(req, 'environnement.supprimer', environment.id)
    return { ok: true }
  })

  app.get<ApiRequest>('/api/environments/:id/env', async (req) => {
    const environment = await findOwnedEnvironment(req.params.id, req.user.id)
    return { env: environment.env_enc ? JSON.parse(decrypt(environment.env_enc)) : {} }
  })

  app.put<ApiRequest>('/api/environments/:id/env', async (req) => {
    if (req.body?.env === undefined) throw new HttpError(400, 'Variables attendues')
    const environment = await findOwnedEnvironment(req.params.id, req.user.id)
    await queryMany('UPDATE environments SET env_enc = $2 WHERE id = $1', [environment.id, encryptJson(parseEnv(req.body.env))])
    await audit(req, 'environnement.variables', environment.id)
    return { ok: true }
  })
}
