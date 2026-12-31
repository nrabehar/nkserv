// Crée, met à jour et retire les aperçus d'un service Git.
import { randomUUID } from 'node:crypto'
import { config } from '../../core/config.ts'
import { encrypt, randomToken } from '../../core/crypto.ts'
import { queryOne, type Row, transaction } from '../../core/database.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { notify } from '../notifications/notifications.service.ts'
import { assertAccountActive, assertServiceFits, lockUser } from '../quotas/quotas.service.ts'
import { destroyService } from '../services/service.removal.ts'
import { type PullRequest } from './pull-request.ts'

const find = (parent: Row, number: number) =>
  queryOne('SELECT * FROM services WHERE preview_of = $1 AND preview_number = $2', [parent.id, number])

/** Même dépôt, mêmes variables et mêmes plafonds que l'origine, sans volume : les données ne sont pas partagées. */
async function create(parent: Row, request: PullRequest): Promise<Row> {
  const name = `${parent.name.slice(0, 24)}-pr-${request.number}`
  return transaction(async (db) => {
    const { user, limits } = await lockUser(parent.user_id, db)
    assertAccountActive(user)
    await assertServiceFits(db, user, limits, { memoryMb: parent.memory_mb, cpu: Number(parent.cpu), volumesMb: 0, isNew: true })
    const created = await queryOne(
      `INSERT INTO services(project_id, environment_id, user_id, name, kind, config, env_enc, git_token_enc, hook_secret_enc, cpu, memory_mb, auto_deploy, desired, preview_of, preview_number, sleep_after_minutes, git_connection_id, files_enc)
       VALUES ($1,$13,$2,$3,'git',$4,$5,$6,$7,$8,$9,false,'stopped',$10,$11,$12,$14,$15) RETURNING *`,
      [
        parent.project_id,
        parent.user_id,
        name,
        JSON.stringify({ ...parent.config, branch: request.branch }),
        parent.env_enc,
        parent.git_token_enc,
        encrypt(randomToken()),
        parent.cpu,
        parent.memory_mb,
        parent.id,
        request.number,
        // Un aperçu se consulte par moments : il dort le reste du temps.
        parent.config.port ? 60 : null,
        parent.environment_id,
        parent.git_connection_id,
        parent.files_enc,
      ],
      db,
    )
    // Un aperçu n'est en ligne que si son origine l'est.
    if (await queryOne('SELECT 1 FROM domains WHERE service_id = $1', [parent.id], db))
      await db.query(
        'INSERT INTO domains(service_id, user_id, hostname, platform, verified, token) VALUES ($1,$2,$3,true,true,$4)',
        [created!.id, user.id, `${name}-${randomUUID().slice(0, 8)}.${config.appsDomain}`, ''],
      )
    return created!
  })
}

export async function handlePullRequest(parent: Row, request: PullRequest): Promise<string | null> {
  const existing = await find(parent, request.number)
  if (request.action === 'close') {
    if (existing) await destroyService(existing)
    return null
  }
  if (!parent.previews_enabled) return null
  try {
    const preview = existing ?? (await create(parent, request))
    return (await enqueueDeployment(preview, `aperçu #${request.number}`, { ref: request.commit })).id
  } catch (error) {
    const message = (error as Error).message
    await notify(parent.user_id, `apercu:${parent.id}:${request.number}`, `Aperçu #${request.number} impossible : ${message}`)
    return null
  }
}
