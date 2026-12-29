// Dupliquer ou déplacer un service, dupliquer un projet entier.
import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseSlug } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { environmentOf, insertProject } from '../environments/environments.service.ts'
import { lockUser } from '../quotas/quotas.service.ts'
import { copyService } from './copy.service.ts'
import { assertNoActiveDeployment } from './service.helpers.ts'

export async function copyRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/services/:id/duplicate', async (req) => {
    const source = await findOwned('services', req.params.id, req.user.id)
    const name = parseSlug(req.body?.name, 'Nom')
    const target = await environmentOf(source.project_id, req.body?.environmentId ?? source.environment_id)
    const id = await transaction((db) =>
      copyService(db, req.user.id, source, { id: target.id, projectId: source.project_id }, name),
    )
    await audit(req, 'service.dupliquer', id)
    return { id }
  })

  // Le service change de réseau : un service en marche est redéployé pour rejoindre le nouveau.
  app.post<ApiRequest>('/api/services/:id/move', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const target = await environmentOf(service.project_id, req.body?.environmentId)
    if (target.id === service.environment_id) badRequest('Le service est déjà dans cet environnement')
    await assertNoActiveDeployment(service.id)
    if (await queryOne('SELECT 1 FROM services WHERE environment_id = $1 AND name = $2', [target.id, service.name]))
      badRequest(`Un service ${service.name} existe déjà dans ${target.name}`)
    // Les aperçus suivent le service dont ils viennent.
    await queryMany('UPDATE services SET environment_id = $2 WHERE id = $1 OR preview_of = $1', [service.id, target.id])
    await audit(req, 'service.deplacer', service.id, { environnement: target.name })
    const running = service.desired === 'running' && service.current_deployment
    const deployment = running ? (await enqueueDeployment({ ...service, environment_id: target.id }, 'déplacement')).id : null
    return { deployment }
  })

  app.post<ApiRequest>('/api/projects/:id/duplicate', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const name = parseSlug(req.body?.name, 'Nom du projet')
    // Environnements et noms des services sont gardés : ils se joignent entre eux comme dans l'original.
    const id = await transaction(async (db) => {
      const { limits } = await lockUser(req.user.id, db)
      const count = (await queryOne('SELECT count(*)::int AS n FROM projects WHERE user_id = $1', [req.user.id], db))!.n
      if (count >= limits.services) throw new HttpError(409, 'Quota dépassé (projets)')
      const created = (await insertProject(db, req.user.id, project.server_id, name, project.env_enc))!
      if (!created) badRequest('Un projet porte déjà ce nom')
      const sources = await queryMany('SELECT * FROM environments WHERE project_id = $1 ORDER BY created_at', [project.id], db)
      for (const source of sources) {
        const target = source.is_default
          ? { id: created.id }
          : (await queryOne(
              'INSERT INTO environments(project_id, name) VALUES ($1,$2) RETURNING id',
              [created.id, source.name],
              db,
            ))!
        await db.query('UPDATE environments SET env_enc = $2 WHERE id = $1', [target.id, source.env_enc])
        const services = await queryMany(
          'SELECT * FROM services WHERE environment_id = $1 AND preview_of IS NULL ORDER BY created_at',
          [source.id],
          db,
        )
        for (const service of services)
          await copyService(db, req.user.id, service, { id: target.id, projectId: created.id }, service.name)
      }
      return created.id as string
    })
    await audit(req, 'projet.dupliquer', id)
    return { id }
  })
}
