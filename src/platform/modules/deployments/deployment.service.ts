import { decrypt, encrypt } from '../../core/crypto.ts'
import { type Db, queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { assertAccountActive, assertServiceFits, getUsage, lockUser } from '../quotas/quotas.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { type DeploymentPlan, planDeployment } from './deployment.planner.ts'
import { replicate } from './replicate.ts'
import { wakeQueue } from './deployment.queue.ts'
import { keepMemory } from '../services/raise-memory.ts'
import { isConfigured } from '../services/service.input.ts'

export async function enqueueDeployment(
  service: Row,
  trigger: string,
  options: { ref?: string; from?: Row } = {},
  outerTransaction?: Db,
): Promise<Row> {
  const run = async (db: Db) => {
    const { user, limits } = await lockUser(service.user_id, db)
    assertAccountActive(user)
    if (!options.from && !isConfigured(service.kind, service.config))
      throw new HttpError(409, 'Indiquez d’abord la source du service : dépôt, image ou fichier Compose')
    const usage = await getUsage(user.id, db)
    if (usage.disk_mb > limits.diskMb)
      throw new HttpError(409, `Quota de disque dépassé : ${usage.disk_mb} Mo sur ${limits.diskMb} Mo`)
    await db.query(
      "UPDATE deployments SET status = 'canceled', error = 'Remplacé par un déploiement plus récent', finished_at = now() WHERE service_id = $1 AND status = 'queued'",
      [service.id],
    )
    const queued = (await queryOne(
      "SELECT count(*)::int AS n FROM deployments WHERE user_id = $1 AND status = 'queued'",
      [user.id],
      db,
    ))!.n
    if (queued >= limits.queuedDeployments)
      throw new HttpError(429, `File pleine : ${limits.queuedDeployments} déploiements en attente au maximum`)
    await assertServiceFits(db, user, limits, {
      memoryMb: service.memory_mb * service.replicas,
      cpu: Number(service.cpu),
      volumesMb: 0,
      isNew: false,
      serviceId: service.id,
    })
    const id = (await queryOne('SELECT gen_random_uuid() AS id', [], db))!.id
    const { project_id } = service
    const project = (await queryOne('SELECT server_id FROM projects WHERE id = $1', [project_id], db))!
    let plan: DeploymentPlan
    if (options.from) {
      plan = JSON.parse(decrypt(options.from.snapshot.enc))
      delete plan.builds
      keepMemory(plan, service)
    } else {
      plan = planDeployment(service, await queryMany('SELECT * FROM volumes WHERE service_id = $1', [service.id], db), id)
      if (options.ref) for (const build of plan.builds ?? []) build.ref = options.ref
    }
    if (service.kind === 'git' || service.kind === 'image') plan = replicate(plan, service.replicas)
    // Les images construites par nkserv, à conserver puis supprimer ensemble. La première identifie la version.
    const built = plan.units.map((unit) => unit.image).filter((image) => image.startsWith('nkserv/'))
    const deployment = await queryOne(
      `INSERT INTO deployments(id, service_id, user_id, server_id, trigger, git_ref, needs_build, snapshot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        id,
        service.id,
        user.id,
        project.server_id,
        trigger,
        plan.builds?.[0]!.ref ?? options.from?.git_ref ?? null,
        !!plan.builds,
        JSON.stringify({
          enc: encrypt(JSON.stringify(plan)),
          web: plan.web ?? null,
          image: built[0] ?? plan.units[0]!.image,
          extra: built.slice(1),
        }),
      ],
      db,
    )
    await db.query("UPDATE services SET desired = 'running', asleep = false, last_activity = now() WHERE id = $1", [service.id])
    return deployment!
  }
  const deployment = outerTransaction ? await run(outerTransaction) : await transaction(run)
  wakeQueue()
  return deployment
}

export async function cancelDeployment(deployment: Row) {
  const canceled = await queryOne(
    "UPDATE deployments SET status = 'canceled', error = 'Annulé', finished_at = now() WHERE id = $1 AND status = 'queued' RETURNING id",
    [deployment.id],
  )
  if (!canceled && ['building', 'deploying'].includes(deployment.status))
    await askAgent(deployment.server_id, 'cancel', { deploymentId: deployment.id })
}

/** Au retour d'un serveur : ce qui a été déclaré échoué pendant la coupure y tourne peut-être encore. */
export async function cancelAbandoned(serverId: string) {
  const ended = await queryMany(
    `SELECT id FROM deployments WHERE server_id = $1 AND status IN ('failed','canceled')
     AND started_at IS NOT NULL AND finished_at > now() - interval '1 day'`,
    [serverId],
  )
  await Promise.all(ended.map(({ id }) => askAgent(serverId, 'cancel', { deploymentId: id })))
}

/** Au démarrage : ce qui était en cours est repris une fois, puis déclaré en échec. */
export async function recoverDeployments() {
  for (const deployment of await queryMany("SELECT id, attempt FROM deployments WHERE status IN ('building','deploying')")) {
    const again =
      deployment.attempt < 2 &&
      (await queryMany("UPDATE deployments SET status = 'queued' WHERE id = $1 RETURNING id", [deployment.id]).then(
        (r) => r.length,
        () => 0,
      ))
    if (!again)
      await queryMany(
        "UPDATE deployments SET status = 'failed', error = 'Interrompu par un redémarrage', finished_at = now() WHERE id = $1",
        [deployment.id],
      )
  }
}
