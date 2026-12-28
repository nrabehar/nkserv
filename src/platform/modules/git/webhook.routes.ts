import type { FastifyInstance } from 'fastify'
import { decrypt } from '../../core/crypto.ts'
import { queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { badRequest } from '../../core/validation.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { verifyHook } from './webhook-signature.ts'

export async function webhookRoutes(app: FastifyInstance) {
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 5 << 20 }, (_r, b, done) => done(null, b))
  app.post<{ Params: { id: string }; Body: Buffer }>('/hooks/:id', async (req, reply) => {
    const service = /^[0-9a-f-]{36}$/.test(req.params.id)
      ? await queryOne("SELECT * FROM services WHERE id = $1 AND kind = 'git'", [req.params.id])
      : undefined
    const hook = service && Buffer.isBuffer(req.body) ? verifyHook(req.headers, req.body, decrypt(service.hook_secret_enc)) : null
    if (!service || !hook) throw new HttpError(401, 'Signature invalide')
    if (hook.event !== 'push') return { ignored: 'événement' }
    let body: any
    try {
      body = JSON.parse(req.body.toString('utf8'))
    } catch {
      return badRequest('JSON attendu')
    }
    if (body.ref !== `refs/heads/${service.config.branch}` || /^0+$/.test(body.after ?? '')) return { ignored: 'autre branche' }
    if (!service.auto_deploy) return { ignored: 'déploiement automatique désactivé' }
    if (!/^[0-9a-f]{40,64}$/.test(body.after ?? '')) badRequest('Commit manquant')
    const deployment = await transaction(async (db) => {
      const key = hook.delivery || body.after
      if (
        !(await queryOne(
          'INSERT INTO webhook_deliveries(service_id, delivery_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1',
          [service.id, key.slice(0, 200)],
          db,
        ))
      )
        return null
      return enqueueDeployment(service, `push ${hook.provider}`, { ref: body.after }, db)
    })
    return reply.code(202).send({ deployment: deployment?.id ?? null })
  })
}
