import { EventEmitter } from 'node:events'
import { type DeploySpec } from '../../../shared/types.ts'
import { config } from '../../core/config.ts'
import { decrypt } from '../../core/crypto.ts'
import { pool, queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { recordUsage } from '../billing/metering.service.ts'
import { assertPublicGitUrl } from '../git/git-url.ts'
import { notify } from '../notifications/notifications.service.ts'
import { getUsage, mergeLimits } from '../quotas/quotas.service.ts'
import { AgentLost, askAgent, callAgent } from '../servers/agent-hub.ts'
import { type DeploymentPlan } from './deployment.planner.ts'

export const KEEP_IMAGES = 3

export const deploymentLogBus = new EventEmitter<Record<string, [string]>>()

deploymentLogBus.setMaxListeners(0)

export async function runDeployment(deployment: Row) {
  let buf: string[] = []
  let chain = Promise.resolve()
  const flush = () => {
    const lines = buf
    buf = []
    if (lines.length)
      chain = chain
        .then(() =>
          queryMany('INSERT INTO deployment_logs(deployment_id, line) SELECT $1, x FROM unnest($2::text[]) x', [
            deployment.id,
            lines,
          ]),
        )
        .then(
          () => {},
          (e) => console.error('journal :', e.message),
        )
  }
  const log = (line: string) => {
    line = line.replaceAll('\0', '')
    for (const service of secrets) line = line.replaceAll(service, '••••••')
    buf.push(line)
    deploymentLogBus.emit(deployment.id, line)
  }
  const secrets: string[] = []
  const every = setInterval(flush, 500)
  const started = Date.now()
  let ended = 0
  try {
    const service = (await queryOne('SELECT * FROM services WHERE id = $1', [deployment.service_id]))!
    const limits = mergeLimits(deployment)
    const plan: DeploymentPlan = JSON.parse(decrypt(deployment.snapshot.enc))
    const env = service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {}
    const usage = await getUsage(deployment.user_id)
    const token = service.git_token_enc ? decrypt(service.git_token_enc) : undefined
    if (token) secrets.push(token)
    for (const volume of Object.values(env) as string[]) if (volume.length >= 8) secrets.push(volume)
    limits.imageMb = Math.max(1, Math.min(limits.imageMb, limits.diskMb - usage.disk_mb))
    if (plan.build && !config.allowPrivateGit) await assertPublicGitUrl(plan.build.url)
    const spec: DeploySpec = {
      deploymentId: deployment.id,
      serviceId: service.id,
      userId: deployment.user_id,
      projectId: service.project_id,
      limits,
      web: plan.web,
      units: plan.units.map((unit) => ({
        ...unit,
        env: {
          ...(plan.web?.unit === unit.name && service.kind !== 'compose' ? { PORT: String(plan.web.port) } : {}),
          ...plan.composeEnv?.[unit.name],
          ...env,
        },
      })),
      build: plan.build ? { ...plan.build, token } : undefined,
    }
    const result = await callAgent<{ imageMb: number }>(deployment.server_id, 'deploy', spec, (event) => {
      if (event.log) log(event.log)
      if (event.phase === 'deploying' && deployment.needs_build) {
        ended = Date.now()
        void queryMany("UPDATE deployments SET status = 'deploying' WHERE id = $1 AND status = 'building'", [deployment.id])
      }
    }).done
    await transaction(async (db) => {
      await db.query("UPDATE deployments SET status = 'replaced' WHERE service_id = $1 AND status = 'live'", [service.id])
      await db.query(
        "UPDATE deployments SET status = 'live', finished_at = now(), image_mb = $2, image_kept = true WHERE id = $1",
        [deployment.id, result.imageMb],
      )
      await db.query('UPDATE services SET current_deployment = $2 WHERE id = $1', [service.id, deployment.id])
    })
    log('[nkserv] En ligne')
    setTimeout(() => void retirePrevious(service, deployment).catch((e) => console.error('retrait :', e.message)), 6000) // le temps que le proxy bascule
  } catch (error) {
    const lost = error instanceof AgentLost
    const msg = (error as Error).message
    const canceled = msg === 'Annulé'
    log(`[nkserv] ${canceled ? 'Annulé' : 'Échec : ' + msg}`)
    if (
      lost &&
      deployment.attempt < 1 &&
      (await queryMany("UPDATE deployments SET status = 'queued' WHERE id = $1 RETURNING id", [deployment.id]).then(
        (r) => r.length,
        () => 0,
      ))
    )
      return
    await queryMany('UPDATE deployments SET status = $2, error = $3, finished_at = now() WHERE id = $1', [
      deployment.id,
      canceled ? 'canceled' : 'failed',
      msg.slice(0, 1000),
    ])
    if (!canceled) await notify(deployment.user_id, `echec:${deployment.id}`, `Un déploiement a échoué : ${msg.slice(0, 200)}`)
  } finally {
    clearInterval(every)
    flush()
    await chain
    if (deployment.needs_build)
      await recordUsage(
        pool,
        deployment.user_id,
        deployment.service_id,
        'build_minutes',
        ((ended || Date.now()) - started) / 60000,
      )
    deploymentLogBus.emit(deployment.id, '\u0000end')
  }
}

/** Garde les dernières images pour le retour arrière et supprime les plus anciennes. */
export async function retirePrevious(service: Row, deployment: Row) {
  const cur = await queryOne('SELECT current_deployment FROM services WHERE id = $1', [service.id])
  if (cur?.current_deployment !== deployment.id) return
  const kept = await queryMany(
    "SELECT id, snapshot->>'image' AS image FROM deployments WHERE service_id = $1 AND image_kept ORDER BY finished_at DESC",
    [service.id],
  )
  const keepImages = [...new Set(kept.map((k) => k.image))].slice(0, service.kind === 'git' ? KEEP_IMAGES : 1)
  const drop = kept.filter((k) => !keepImages.includes(k.image))
  const dup = kept.filter((k, i) => kept.findIndex((x) => x.image === k.image) !== i)
  await askAgent(deployment.server_id, 'finish', {
    serviceId: service.id,
    userId: deployment.user_id,
    keep: deployment.id,
    limits: mergeLimits(deployment),
    dropImages: [...new Set(drop.map((x) => x.image))],
  })
  await queryMany('UPDATE deployments SET image_kept = false WHERE id = ANY($1)', [[...drop, ...dup].map((x) => x.id)])
}
