import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest, openEventStream } from '../../core/http.ts'
import { findShared } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { deployService } from './deploy-service.ts'
import { deploymentLogBus } from './deployment.runner.ts'
import { cancelDeployment, enqueueDeployment } from './deployment.service.ts'
import { deploymentView } from './deployment.view.ts'

export async function deploymentsRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/services/:id/deploy', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    let from: Row | undefined
    if (req.body?.rollbackTo) {
      from = await findShared('deployments', String(req.body.rollbackTo), req.user.id, 'developer')
      if (from.service_id !== service.id || !['live', 'replaced'].includes(from.status)) badRequest('Version non disponible')
      if (service.kind === 'git' && !from.image_kept) throw new HttpError(409, 'Cette version n’est plus conservée')
      // Un push suivant ne doit pas annuler le retour arrière sans que l'utilisateur le décide.
      await queryMany('UPDATE services SET auto_deploy = false WHERE id = $1', [service.id])
    }
    const deployment = from
      ? await enqueueDeployment(service, 'retour arrière', { from })
      : await deployService(service, 'manuel')
    await audit(req, 'service.deployer', service.id, { deploiement: deployment.id })
    return deploymentView(deployment)
  })

  app.get<ApiRequest>('/api/deployments/:id/logs', async (req, reply) => {
    const deployment = await findShared('deployments', req.params.id, req.user.id, 'viewer')
    const out = openEventStream(req, reply)
    let last = 0
    let end = !['queued', 'building', 'deploying'].includes(deployment.status)
    const onLog = (line: string) => {
      if (line === '\u0000end') end = true
    }
    deploymentLogBus.on(deployment.id, onLog)
    let open = true
    void out.end.then(() => {
      open = false
      deploymentLogBus.off(deployment.id, onLog)
    })
    while (open) {
      const stop = end
      const rows = await queryMany(
        'SELECT id, line FROM deployment_logs WHERE deployment_id = $1 AND id > $2 ORDER BY id LIMIT 2000',
        [deployment.id, last],
      )
      for (const row of rows) {
        out.line(row.line)
        last = row.id
      }
      if (rows.length === 2000) continue
      if (stop) {
        out.done()
        break
      }
      await new Promise((ok) => setTimeout(ok, 500))
      if (
        !end &&
        !(await queryOne("SELECT 1 FROM deployments WHERE id = $1 AND status IN ('queued','building','deploying')", [
          deployment.id,
        ]))
      )
        end = true
    }
  })

  app.post<ApiRequest>('/api/deployments/:id/cancel', async (req) => {
    const deployment = await findShared('deployments', req.params.id, req.user.id, 'developer')
    await cancelDeployment(deployment)
    await audit(req, 'deploiement.annuler', deployment.id)
    return { ok: true }
  })
}
