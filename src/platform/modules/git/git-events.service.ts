// Ce qu'un push ou une demande de fusion déclenche sur un service, que le webhook vienne du dépôt
// ou de l'application GitHub.
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { repositoryPath } from './forge.ts'
import { handlePullRequest } from './previews.service.ts'
import { touchesFolder } from './push-paths.ts'
import { readPullRequest } from './pull-request.ts'
import { type Hook } from './webhook-signature.ts'

export const isPullRequest = (hook: Hook) => ['pull_request', 'Merge Request Hook'].includes(hook.event)

export async function handleGitEvent(service: Row, hook: Hook, body: any) {
  if (isPullRequest(hook)) {
    const request = readPullRequest(hook.provider, body)
    if (!request) return { ignored: 'demande de fusion' }
    return { deployment: await handlePullRequest(service, request) }
  }
  if (body.ref !== `refs/heads/${service.config.branch}` || /^0+$/.test(body.after ?? '')) return { ignored: 'autre branche' }
  if (!service.auto_deploy) return { ignored: 'déploiement automatique désactivé' }
  if (!/^[0-9a-f]{40,64}$/.test(body.after ?? '')) badRequest('Commit manquant')
  if (!touchesFolder(body, service.config.root)) return { ignored: 'aucun fichier du dossier' }
  const deployment = await transaction(async (db) => {
    const key = hook.delivery || body.after
    const first = await queryOne(
      'INSERT INTO webhook_deliveries(service_id, delivery_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1',
      [service.id, key.slice(0, 200)],
      db,
    )
    return first ? enqueueDeployment(service, `push ${hook.provider}`, { ref: body.after }, db) : null
  })
  return { deployment: deployment?.id ?? null }
}

/** L'application GitHub a un seul webhook : il faut retrouver les services qui suivent le dépôt. */
export async function handleAppEvent(hook: Hook, body: any) {
  const installation = Number(body.installation?.id)
  if (!installation) return { ignored: 'installation' }
  if (hook.event === 'installation' && body.action === 'deleted') {
    await queryMany('DELETE FROM git_connections WHERE installation_id = $1', [installation])
    return { removed: true }
  }
  if (hook.event !== 'push' && !isPullRequest(hook)) return { ignored: 'événement' }
  const services = await queryMany(
    `SELECT s.* FROM services s JOIN git_connections c ON c.id = s.git_connection_id
     WHERE c.installation_id = $1 AND s.preview_of IS NULL AND s.config->>'url' IS NOT NULL`,
    [installation],
  )
  const repository = String(body.repository?.full_name ?? '').toLowerCase()
  const results = []
  for (const service of services)
    if (service.config.url && repositoryPath(service.config.url).toLowerCase() === repository)
      results.push(await handleGitEvent(service, hook, body))
  return { services: results.length }
}
