// Tâches périodiques et réactions aux messages des agents.
import { queryMany } from './core/database.ts'
import { enforceBalances } from './modules/billing/enforcement.service.ts'
import { closeWindows } from './modules/billing/ledger.service.ts'
import { ingestSamples, meterDisk } from './modules/billing/metering.service.ts'
import { wakeQueue } from './modules/deployments/deployment.queue.ts'
import { agentEvents } from './modules/servers/agent-hub.ts'
import { reconcileServer } from './modules/servers/reconciler.ts'
import { checkVolumes } from './modules/services/volume-monitor.ts'

const interval = (name: string, fallback: number) => Number(process.env[name] ?? fallback)

async function billingCycle() {
  await meterDisk()
  await closeWindows()
  await enforceBalances()
}

async function purgeExpired() {
  await queryMany('DELETE FROM sessions WHERE expires_at < now()')
  await queryMany("DELETE FROM webhook_deliveries WHERE at < now() - interval '30 days'")
  await queryMany("DELETE FROM container_counters WHERE at < now() - interval '7 days'")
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
  agentEvents.on('containers', (serverId) => void reconcileServer(serverId).catch(logFailure('rapprochement')))
  agentEvents.on('online', () => wakeQueue())
  const timers = [
    every('facturation', interval('NKSERV_BILLING_MS', 30_000), billingCycle),
    every('volumes', interval('NKSERV_VOLUME_MS', 120_000), checkVolumes),
    every('ménage', 3_600_000, purgeExpired),
  ]
  return () => timers.forEach(clearInterval)
}
