import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { IMAGE_GONE } from '../../../shared/types.ts'
import { deployService } from '../deployments/deploy-service.ts'
import { wakeQueue } from '../deployments/deployment.queue.ts'
import { retireForgotten } from '../deployments/deployment.runner.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { lockUser } from '../quotas/quotas.service.ts'
import { raiseMemory } from '../services/raise-memory.ts'
import { askAgent, containersByServer } from './agent-hub.ts'

/** Trois échecs de suite : le suivant attend une heure, au lieu de recommencer sans fin. */
const ATTEMPTS = 3

/** Relance la version en service, sauf si elle a été arrêtée ou supprimée depuis le relevé. */
async function redeploy(seen: Row) {
  const recent = await queryMany(
    `SELECT status, error FROM deployments WHERE service_id = $1 AND trigger = 'reprise' AND created_at > now() - interval '1 hour'
     ORDER BY created_at DESC LIMIT $2`,
    [seen.id, ATTEMPTS],
  )
  if (recent.length === ATTEMPTS && recent.every((deployment) => deployment.status === 'failed')) return
  // Son image a été effacée avec ses conteneurs, par un nettoyage de Docker : il faut la reconstruire.
  if (recent.some((deployment) => deployment.status === 'failed' && deployment.error === IMAGE_GONE)) {
    await deployService(seen, 'reprise')
    return
  }
  await transaction(async (db) => {
    await lockUser(seen.user_id, db)
    const service = await queryOne("SELECT * FROM services WHERE id = $1 AND desired = 'running' FOR UPDATE", [seen.id], db)
    if (!service) return
    const from = await queryOne('SELECT * FROM deployments WHERE id = $1', [service.current_deployment], db)
    await enqueueDeployment(service, 'reprise', { from }, db)
  })
  wakeQueue()
}

/** Rapproche l'état voulu de l'état réel, à chaque relevé d'un serveur. */
export const recentActions = new Map<string, number>()

export async function reconcileServer(serverId: string) {
  const real = containersByServer.get(serverId) ?? []
  const want = await queryMany(
    `SELECT s.*, u.status AS user_status, (SELECT count(*) FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying'))::int AS busy
    FROM services s JOIN projects p ON p.id = s.project_id JOIN users u ON u.id = s.user_id WHERE p.server_id = $1`,
    [serverId],
  )
  const act = async (key: string, action: () => Promise<unknown>) => {
    if (Date.now() - (recentActions.get(key) ?? 0) < 30_000) return
    recentActions.set(key, Date.now())
    await action().catch((e) => console.error('rapprochement', key, e.message))
  }
  // Une version en échec encore présente est retirée avant tout démarrage : deux versions partageraient les volumes.
  const others = real.filter((c) => !want.some((s) => s.current_deployment === c.deploymentId)).map((c) => c.deploymentId)
  const past = others.length
    ? await queryMany(
        "SELECT id, service_id, status FROM deployments WHERE id = ANY($1) AND status IN ('failed','canceled','replaced')",
        [[...new Set(others)]],
      )
    : []
  for (const service of want) {
    if (service.busy) continue
    const old = past.filter((deployment) => deployment.service_id === service.id)
    const leftovers = old.filter((deployment) => deployment.status !== 'replaced')
    for (const { id } of leftovers)
      await act(`échec:${id}`, () => askAgent(serverId, 'removeDeployment', { serviceId: service.id, deploymentId: id }))
    if (leftovers.length || !service.current_deployment) continue
    const starved = real.filter((c) => c.deploymentId === service.current_deployment && c.oomKilled)
    if (service.desired === 'running' && starved.length)
      await act(`mémoire:${service.id}`, () => raiseMemory(serverId, service, starved))
    if (old.length) await act(`ancien:${service.id}`, () => retireForgotten(service))
    const mine = real.filter((c) => c.deploymentId === service.current_deployment)
    const shouldRun = service.desired === 'running' && !service.asleep && service.user_status === 'active'
    if (!shouldRun && real.some((c) => c.serviceId === service.id && c.state !== 'exited'))
      await act(`stop:${service.id}`, () => askAgent(serverId, 'setRunning', { serviceId: service.id, run: false }))
    else if (shouldRun && !mine.length) await act(`absent:${service.id}`, () => redeploy(service))
    else if (shouldRun && mine.some((c) => c.state === 'exited' || c.state === 'created'))
      await act(`start:${service.id}`, () =>
        askAgent(serverId, 'setRunning', { serviceId: service.id, run: true, deploymentId: service.current_deployment }),
      )
  }
  for (const id of new Set(real.map((c) => c.serviceId)))
    if (!want.some((s) => s.id === id))
      await act(`orphan:${id}`, () => askAgent(serverId, 'removeService', { serviceId: id, volumes: [], images: [] }))
}
