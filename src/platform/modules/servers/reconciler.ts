import { queryMany, queryOne } from '../../core/database.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { askAgent, containersByServer } from './agent-hub.ts'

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
  for (const service of want) {
    if (service.busy || !service.current_deployment) continue
    const mine = real.filter((c) => c.deploymentId === service.current_deployment)
    const shouldRun = service.desired === 'running' && service.user_status === 'active'
    if (!shouldRun && real.some((c) => c.serviceId === service.id && c.state !== 'exited'))
      await act(`stop:${service.id}`, () => askAgent(serverId, 'setRunning', { serviceId: service.id, run: false }))
    else if (shouldRun && !mine.length)
      await act(`absent:${service.id}`, async () =>
        enqueueDeployment(service, 'reprise', {
          from: await queryOne('SELECT * FROM deployments WHERE id = $1', [service.current_deployment]),
        }),
      )
    else if (shouldRun && mine.some((c) => c.state === 'exited' || c.state === 'created'))
      await act(`start:${service.id}`, () => askAgent(serverId, 'setRunning', { serviceId: service.id, run: true }))
  }
  for (const id of new Set(real.map((c) => c.serviceId)))
    if (!want.some((s) => s.id === id))
      await act(`orphan:${id}`, () => askAgent(serverId, 'removeService', { serviceId: id, volumes: [], images: [] }))
}
