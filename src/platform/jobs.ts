// Tâches périodiques et réactions aux messages des agents.
import { queryMany } from './core/database.ts'
import { enforceSubscriptions } from './modules/billing/subscription.service.ts'
import { ingestSamples } from './modules/billing/usage.ts'
import { discardFailedBackups, runScheduledBackups } from './modules/databases/backups.service.ts'
import { verifyPendingDomains } from './modules/domains/verification.service.ts'
import { wakeQueue } from './modules/deployments/deployment.queue.ts'
import { cancelAbandoned } from './modules/deployments/deployment.service.ts'
import { watchOutages } from './modules/notifications/outage-watch.ts'
import { applyLimitsToServer } from './modules/quotas/apply-limits.ts'
import { agentEvents } from './modules/servers/agent-hub.ts'
import { reconcileServer } from './modules/servers/reconciler.ts'
import { runDueTasks } from './modules/tasks/tasks.service.ts'
import { sleepIdleServices } from './modules/services/sleep.service.ts'
import { configureProxy } from './modules/settings/address.service.ts'
import { checkForUpdate } from './modules/updates/update.service.ts'
import { checkVolumes } from './modules/services/volume-monitor.ts'

const interval = (name: string, fallback: number) => Number(process.env[name] ?? fallback)

async function purgeExpired() {
  await queryMany('DELETE FROM sessions WHERE expires_at < now()')
  await queryMany("DELETE FROM webhook_deliveries WHERE at < now() - interval '30 days'")
  await queryMany("DELETE FROM container_counters WHERE at < now() - interval '7 days'")
  await queryMany('DELETE FROM usage_daily WHERE day < current_date - 400')
  await queryMany("DELETE FROM deployment_logs WHERE at < now() - interval '30 days'")
}

/** Lance une tâche à intervalle régulier, sans jamais la superposer à elle-même. */
function every(name: string, intervalMs: number, job: () => Promise<unknown>): NodeJS.Timeout {
  let busy = false
  return setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await job()
    } catch (error) {
      logFailure(name)(error)
    } finally {
      busy = false
    }
  }, intervalMs)
}
const logFailure = (name: string) => (error: unknown) => console.error(`${name} :`, (error as Error).message)

/** Renvoie la fonction d'arrêt. */
export function startJobs(): () => void {
  agentEvents.on('samples', (serverId, samples) => void ingestSamples(serverId, samples).catch(logFailure('mesure')))
  // Le rapprochement attend que les déploiements abandonnés soient annulés, pour ne rien relancer à côté d'eux.
  const settled = new Map<string, Promise<void>>()
  agentEvents.on('online', (serverId) =>
    settled.set(serverId, cancelAbandoned(serverId).catch(logFailure('déploiements abandonnés'))),
  )
  agentEvents.on('online', (serverId) => void discardFailedBackups(serverId).catch(logFailure('sauvegardes')))
  agentEvents.on('online', (serverId) => void applyLimitsToServer(serverId).catch(logFailure('plafonds')))
  agentEvents.on(
    'containers',
    (serverId) =>
      void Promise.resolve(settled.get(serverId))
        .then(() => reconcileServer(serverId))
        .catch(logFailure('rapprochement')),
  )
  agentEvents.on('containers', (serverId) => void watchOutages(serverId).catch(logFailure('surveillance')))
  agentEvents.on('online', () => wakeQueue())
  agentEvents.on('online', () => void configureProxy().catch(logFailure('proxy')))
  const timers = [
    every('abonnements', interval('NKSERV_BILLING_MS', 30_000), () => enforceSubscriptions()),
    every('volumes', interval('NKSERV_VOLUME_MS', 120_000), checkVolumes),
    every('sauvegardes', interval('NKSERV_BACKUP_CHECK_MS', 60_000), runScheduledBackups),
    every('veille', interval('NKSERV_SLEEP_MS', 60_000), sleepIdleServices),
    every('domaines', interval('NKSERV_DOMAIN_CHECK_MS', 60_000), () => verifyPendingDomains()),
    every('tâches', 20_000, () => runDueTasks()),
    every('ménage', 3_600_000, purgeExpired),
  ]
  // Un premier contrôle peu après le démarrage, sans le retarder.
  const firstCheck = setTimeout(() => void checkForUpdate().catch(logFailure('mises à jour')), 5000)
  timers.push(every('mises à jour', interval('NKSERV_UPDATE_CHECK_MS', 6 * 3_600_000), checkForUpdate))
  return () => {
    clearTimeout(firstCheck)
    timers.forEach(clearInterval)
  }
}
