import { config } from '../../core/config.ts'
import { queryMany, transaction } from '../../core/database.ts'
import { isServerOnline } from '../servers/agent-hub.ts'
import { runDeployment } from './deployment.runner.ts'
import { pickNext } from './fair-scheduler.ts'

let timer: NodeJS.Timeout | undefined
let stopping = false

export const wakeQueue = () => {
  if (!stopping) {
    clearTimeout(timer)
    timer = setTimeout(() => void queueLoop(), 50)
  }
}

export const stopQueue = () => {
  stopping = true
  clearTimeout(timer)
}

export async function queueLoop() {
  try {
    while (!stopping && (await dispatchNext()));
  } catch (error) {
    console.error('file :', (error as Error).message)
  }
  if (!stopping) {
    clearTimeout(timer)
    timer = setTimeout(() => void queueLoop(), 2000)
  }
}

export async function dispatchNext(): Promise<boolean> {
  const deployment = await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727003)')
    const active = await queryMany(
      "SELECT id, user_id, service_id, server_id, needs_build FROM deployments WHERE status IN ('building','deploying')",
      [],
      db,
    )
    const queued = await queryMany(
      `SELECT d.*, u.status AS user_status, p.limits, u.limit_overrides, (SELECT extract(epoch FROM max(started_at)) FROM deployments x WHERE x.user_id = d.user_id) AS last_start
      FROM deployments d JOIN users u ON u.id = d.user_id JOIN plans p ON p.id = u.plan_id WHERE d.status = 'queued'`,
      [],
      db,
    )
    const next = pickNext(queued, active, config.globalBuilds, isServerOnline)
    if (next)
      await db.query('UPDATE deployments SET status = $2, started_at = now(), attempt = attempt + 1 WHERE id = $1', [
        next.id,
        next.needs_build ? 'building' : 'deploying',
      ])
    return next
  })
  if (deployment)
    void runDeployment(deployment)
      .catch((e) => console.error('déploiement', deployment.id, e))
      .finally(wakeQueue)
  return !!deployment
}
