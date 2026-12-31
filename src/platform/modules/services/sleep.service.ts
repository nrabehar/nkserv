// Mise en veille : un service sans trafic est arrêté, puis relancé à la première visite.
import { queryMany, queryOne } from '../../core/database.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { getServerId } from './service.helpers.ts'

export async function sleepIdleServices() {
  // Jamais pendant un déploiement : il a besoin de ses conteneurs.
  const idle = await queryMany(`UPDATE services s SET asleep = true
    WHERE s.sleep_after_minutes IS NOT NULL AND NOT s.asleep AND s.desired = 'running' AND s.current_deployment IS NOT NULL
    AND s.last_activity < now() - make_interval(mins => s.sleep_after_minutes)
    AND NOT EXISTS (SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying'))
    RETURNING s.*`)
  for (const service of idle)
    await askAgent(await getServerId(service), 'setRunning', { serviceId: service.id, run: false }).catch((error) =>
      console.error('mise en veille :', error.message),
    )
}

export async function wakeService(serviceId: string) {
  const service = await queryOne(
    'UPDATE services SET asleep = false, last_activity = now() WHERE id = $1 AND asleep RETURNING *',
    [serviceId],
  )
  if (service)
    await askAgent(await getServerId(service), 'setRunning', {
      serviceId: service.id,
      run: true,
      deploymentId: service.current_deployment ?? undefined,
    }).catch((error) => console.error('réveil :', error.message))
}
