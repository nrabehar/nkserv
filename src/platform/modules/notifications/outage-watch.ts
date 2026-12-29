import { queryMany } from '../../core/database.ts'
import { containersByServer } from '../servers/agent-hub.ts'
import { notify } from './notifications.service.ts'
import { detectOutages, type Outage } from './outage.ts'

const DELAY = Number(process.env.NKSERV_ALERT_AFTER_MS ?? 60_000)
const states = new Map<string, Outage>()

export async function watchOutages(serverId: string) {
  const real = containersByServer.get(serverId) ?? []
  // Un service arrêté exprès, suspendu ou en cours de déploiement n'est pas en panne.
  const services = await queryMany(
    `SELECT s.id, s.name, s.user_id, s.current_deployment FROM services s
     JOIN projects p ON p.id = s.project_id JOIN users u ON u.id = s.user_id
     WHERE p.server_id = $1 AND s.desired = 'running' AND NOT s.asleep AND u.status = 'active' AND s.current_deployment IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying'))`,
    [serverId],
  )
  const watched = services.map((service) => {
    const mine = real.filter((c) => c.deploymentId === service.current_deployment)
    return {
      id: service.id,
      name: service.name,
      userId: service.user_id,
      up: mine.length > 0 && mine.every((c) => c.state === 'running'),
      restarts: mine.reduce((total, c) => total + c.restarts, 0),
    }
  })
  for (const { service, kind, since } of detectOutages(states, watched, Date.now(), DELAY))
    await notify(
      service.userId,
      `panne:${service.id}:${since}:${kind}`,
      kind === 'down' ? `L’application « ${service.name} » ne répond plus.` : `L’application « ${service.name} » est revenue.`,
    )
}
