import type { FastifyInstance } from 'fastify'
import { databaseVariable } from '../../../shared/database-variable.ts'
import { decrypt } from '../../core/crypto.ts'
import { queryOne, transaction } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { databasePassword, databaseUrl } from '../databases/engines.ts'
import { deployService } from '../deployments/deploy-service.ts'
import { encryptJson } from './service.helpers.ts'

export async function linkRoutes(app: FastifyInstance) {
  /** Donne à une application l'adresse d'une base, et la redéploie si elle tourne déjà. */
  app.post<ApiRequest>('/api/services/:id/link', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const database = await findShared('services', String(req.body?.databaseId ?? ''), req.user.id, 'developer')
    if (!['git', 'image'].includes(service.kind)) badRequest('Seule une application se relie à une base')
    if (database.kind !== 'database') badRequest('Choisissez une base de données')
    if (database.environment_id !== service.environment_id) badRequest('La base doit être dans le même environnement')
    const url = databaseUrl(database, databasePassword(JSON.parse(decrypt(database.env_enc)))!)
    const variable = await transaction(async (db) => {
      const { env_enc } = (await queryOne('SELECT env_enc FROM services WHERE id = $1 FOR UPDATE', [service.id], db))!
      const env: Record<string, string> = env_enc ? JSON.parse(decrypt(env_enc)) : {}
      const name = databaseVariable(database.config.engine, database.name, env, url)
      await db.query('UPDATE services SET env_enc = $2 WHERE id = $1', [service.id, encryptJson({ ...env, [name]: url })])
      return name
    })
    await audit(req, 'service.relier', service.id, { base: database.name, variable })
    const deployment =
      service.current_deployment && service.desired === 'running' ? (await deployService(service, 'manuel')).id : null
    return { variable, deployment }
  })
}
