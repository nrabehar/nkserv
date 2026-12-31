import { allFiles, filesOf } from '../services/service.files.ts'
import { EventEmitter } from 'node:events'
import { type DeploySpec } from '../../../shared/types.ts'
import { config } from '../../core/config.ts'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { recordUsage } from '../billing/usage.ts'
import { repositoryToken } from '../git/connections.service.ts'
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
  // Temps passé à télécharger les images de base, retiré des minutes de build.
  let pullStarted = 0
  let pulled = 0
  try {
    const service = (await queryOne('SELECT * FROM services WHERE id = $1', [deployment.service_id]))!
    const limits = mergeLimits(deployment)
    log(`[nkserv] Initialisation du déploiement de « ${service.name} »`)
    const plan: DeploymentPlan = JSON.parse(decrypt(deployment.snapshot.enc))
    if (plan.ignored?.length) log(`[nkserv] Options du fichier Compose sans effet ici : ${plan.ignored.join(', ')}`)
    const env = service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {}
    const project = await queryOne('SELECT env_enc FROM projects WHERE id = $1', [service.project_id])
    const environment = await queryOne('SELECT env_enc FROM environments WHERE id = $1', [service.environment_id])
    // L'environnement remplace le projet ; le service remplace les deux.
    const shared: Record<string, string> = Object.assign(
      {},
      ...(service.kind === 'database' ? [] : [project, environment]).map((source) =>
        source?.env_enc ? JSON.parse(decrypt(source.env_enc)) : {},
      ),
    )
    const files = allFiles(service)
    const usage = await getUsage(deployment.user_id)
    const token = await repositoryToken(service)
    if (token) secrets.push(token)
    for (const volume of [...Object.values(env), ...Object.values(shared)] as string[])
      if (volume.length >= 8) secrets.push(volume)
    const registries = (
      await queryMany('SELECT server, username, password_enc FROM registries WHERE user_id = $1', [deployment.user_id])
    ).map((row) => ({ server: row.server, username: row.username, password: decrypt(row.password_enc) }))
    secrets.push(...registries.map((registry) => registry.password))
    limits.imageMb = Math.max(1, Math.min(limits.imageMb, limits.diskMb - usage.disk_mb))
    if (plan.builds && !config.allowPrivateGit) await assertPublicGitUrl(plan.builds[0]!.url)
    const spec: DeploySpec = {
      deploymentId: deployment.id,
      serviceId: service.id,
      userId: deployment.user_id,
      networkId: service.environment_id,
      limits,
      web: plan.web,
      registries,
      units: plan.units.map((unit) => ({
        ...unit,
        files: [...(unit.files ?? []), ...filesOf(files, unit.alias ?? unit.name)],
        env: {
          ...(plan.web?.unit === (unit.alias ?? unit.name) && service.kind !== 'compose' ? { PORT: String(plan.web.port) } : {}),
          // Les variables partagées, que le service peut remplacer.
          ...shared,
          ...env,
          // Comme Docker Compose : ce qui est écrit dans le fichier l'emporte sur les variables du service.
          ...plan.composeEnv?.[unit.name],
        },
      })),
      release: service.release_command ?? undefined,
      builds: plan.builds?.map((build) => ({ ...build, token, env: { ...shared, ...env } })),
    }
    for (const unit of spec.units)
      log(`[nkserv] « ${unit.name} » : ${unit.cpu.toLocaleString('fr-FR')} cœur, ${unit.memoryMb} Mo`)
    const result = await callAgent<{ imageMb: number; webPort?: number }>(deployment.server_id, 'deploy', spec, (event) => {
      if (event.log) log(event.log)
      if (event.phase === 'pulling') pullStarted = Date.now()
      if (event.phase === 'building' && pullStarted) {
        pulled += Date.now() - pullStarted
        pullStarted = 0
      }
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
      if (plan.web && result.webPort && result.webPort !== plan.web.port) {
        // Le port trouvé vaut pour cette version, un retour vers elle, et les déploiements suivants.
        const web = { ...plan.web, port: result.webPort }
        await db.query(
          "UPDATE deployments SET snapshot = snapshot || jsonb_build_object('web', $2::jsonb, 'enc', $3::text) WHERE id = $1",
          [deployment.id, JSON.stringify(web), encrypt(JSON.stringify({ ...plan, web }))],
        )
        await db.query(
          "UPDATE services SET config = jsonb_set(config, '{port}', to_jsonb($2::int)) WHERE id = $1 AND (config->>'port')::int = $3",
          [service.id, web.port, plan.web.port],
        )
      }
    })
    log(`[nkserv] En ligne ✓ déploiement terminé en ${Math.round((Date.now() - started) / 1000)} s`)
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
        deployment.user_id,
        deployment.service_id,
        'build_minutes',
        // Un téléchargement interrompu est retiré lui aussi.
        ((ended || Date.now()) - started - pulled - (pullStarted ? Date.now() - pullStarted : 0)) / 60000,
      )
    deploymentLogBus.emit(deployment.id, '\u0000end')
  }
}

/** Le retrait a lieu quelques secondes après la bascule : un redémarrage de la plateforme entre les deux l'oublie. */
export async function retireForgotten(service: Row) {
  const deployment = await queryOne(
    `SELECT d.*, p.limits, u.limit_overrides FROM deployments d JOIN users u ON u.id = d.user_id JOIN plans p ON p.id = u.plan_id
     WHERE d.id = $1 AND d.finished_at < now() - interval '1 minute'`,
    [service.current_deployment],
  )
  if (deployment) await retirePrevious(service, deployment)
}

/** Garde les dernières images pour le retour arrière et supprime les plus anciennes. */
export async function retirePrevious(service: Row, deployment: Row) {
  const cur = await queryOne('SELECT current_deployment FROM services WHERE id = $1', [service.id])
  if (cur?.current_deployment !== deployment.id) return
  const kept = await queryMany(
    "SELECT id, snapshot->>'image' AS image, snapshot->'extra' AS extra FROM deployments WHERE service_id = $1 AND image_kept ORDER BY finished_at DESC",
    [service.id],
  )
  const keepImages = [...new Set(kept.map((k) => k.image))].slice(
    0,
    service.kind === 'git' || kept[0]?.image.startsWith('nkserv/') ? KEEP_IMAGES : 1,
  )
  const drop = kept.filter((k) => !keepImages.includes(k.image))
  const dup = kept.filter((k, i) => kept.findIndex((x) => x.image === k.image) !== i)
  await askAgent(deployment.server_id, 'finish', {
    serviceId: service.id,
    userId: deployment.user_id,
    keep: deployment.id,
    limits: mergeLimits(deployment),
    dropImages: [...new Set(drop.flatMap((x) => [x.image, ...(x.extra ?? [])]))],
  })
  await queryMany('UPDATE deployments SET image_kept = false WHERE id = ANY($1)', [[...drop, ...dup].map((x) => x.id)])
}
