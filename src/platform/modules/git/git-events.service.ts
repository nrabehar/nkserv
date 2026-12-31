// Ce qu'un push ou une demande de fusion déclenche sur un service, que le webhook vienne du dépôt
// ou de l'application GitHub.
import { type Db, queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { deployService } from '../deployments/deploy-service.ts'
import { notify } from '../notifications/notifications.service.ts'
import { followsRepository } from '../services/compose.repository.ts'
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
  // Lire le dépôt prend plus de temps que la forge n'en laisse : elle reçoit sa réponse avant.
  if (followsRepository(service)) {
    if (!(await firstDelivery(service, hook, body))) return { deployment: null }
    void deployService(service, `push ${hook.provider}`, { ref: body.after }).catch(async (error) => {
      console.error('push :', error.message)
      await notify(
        service.user_id,
        `push:${service.id}:${body.after}`,
        `« ${service.name} » n’a pas été déployé : ${error.message}`,
      )
    })
    return { reading: true }
  }
  const deployment = await transaction(async (db) => {
    const first = await firstDelivery(service, hook, body, db)
    return first ? enqueueDeployment(service, `push ${hook.provider}`, { ref: body.after }, db) : null
  })
  return { deployment: deployment?.id ?? null }
}

/** Une forge renvoie parfois le même événement : il ne compte qu'une fois. */
const firstDelivery = (service: Row, hook: Hook, body: any, db?: Db) =>
  queryOne(
    'INSERT INTO webhook_deliveries(service_id, delivery_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1',
    [service.id, String(hook.delivery || body.after).slice(0, 200)],
    db,
  )

/** L'application GitHub a un seul webhook : il faut retrouver les services qui suivent le dépôt. */
/** `connections` : celles de l'application qui a signé. Sans elles, l'application de la plateforme. */
export async function handleAppEvent(hook: Hook, body: any, connections?: string[]) {
  const installation = Number(body.installation?.id)
  if (!installation) return { ignored: 'installation' }
  if (hook.event === 'installation' && body.action === 'deleted') {
    await queryMany(
      'DELETE FROM git_connections WHERE installation_id = $1 AND CASE WHEN $2::uuid[] IS NULL THEN app_enc IS NULL ELSE id = ANY($2) END',
      [installation, connections ?? null],
    )
    return { removed: true }
  }
  if (hook.event !== 'push' && !isPullRequest(hook)) return { ignored: 'événement' }
  const services = await queryMany(
    `SELECT s.* FROM services s JOIN git_connections c ON c.id = s.git_connection_id
     WHERE c.installation_id = $1 AND s.preview_of IS NULL AND s.config->>'url' IS NOT NULL
     AND CASE WHEN $2::uuid[] IS NULL THEN c.app_enc IS NULL ELSE c.id = ANY($2) END`,
    [installation, connections ?? null],
  )
  const repository = String(body.repository?.full_name ?? '').toLowerCase()
  const results = []
  for (const service of services)
    if (service.config.url && repositoryPath(service.config.url).toLowerCase() === repository)
      results.push(await handleGitEvent(service, hook, body))
  return { services: results.length }
}
