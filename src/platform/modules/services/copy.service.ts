// Copie d'un service, pour le dupliquer, dupliquer un environnement ou un projet entier.
import { encrypt, randomToken } from '../../core/crypto.ts'
import { type Db, queryMany, queryOne, type Row } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { assertAccountActive, assertServiceFits, lockUser } from '../quotas/quotas.service.ts'

/** La copie est arrêtée, sans déploiement automatique ni données : on la relit avant de la lancer. */
export async function copyService(
  db: Db,
  userId: string,
  source: Row,
  target: { id: string; projectId: string },
  name: string,
): Promise<string> {
  const { user, limits } = await lockUser(userId, db)
  assertAccountActive(user)
  const volumes = await queryMany('SELECT name, mount_path, size_mb FROM volumes WHERE service_id = $1', [source.id], db)
  await assertServiceFits(db, user, limits, {
    memoryMb: 0,
    cpu: Number(source.cpu),
    volumesMb: volumes.reduce((total, volume) => total + volume.size_mb, 0),
    isNew: true,
  })
  const created = await queryOne(
    `INSERT INTO services(project_id, environment_id, user_id, name, kind, config, env_enc, git_token_enc, hook_secret_enc,
       cpu, memory_mb, replicas, auth_enc, auth_user, maintenance_title, maintenance_message, release_command, backup_every_hours, backup_keep, auto_deploy, desired, git_connection_id, files_enc, repository_files_enc, redirects)
     SELECT $2, $5, user_id, $3, kind, config, env_enc, git_token_enc, $4, cpu, memory_mb,
       replicas, auth_enc, auth_user, maintenance_title, maintenance_message, release_command, backup_every_hours, backup_keep, false, 'stopped', git_connection_id, files_enc, repository_files_enc, redirects
     FROM services WHERE id = $1 ON CONFLICT DO NOTHING RETURNING id`,
    [source.id, target.projectId, name, encrypt(randomToken()), target.id],
    db,
  )
  if (!created) return badRequest('Un service porte déjà ce nom')
  for (const volume of volumes)
    await db.query('INSERT INTO volumes(service_id, user_id, name, mount_path, size_mb) VALUES ($1,$2,$3,$4,$5)', [
      created.id,
      userId,
      volume.name,
      volume.mount_path,
      volume.size_mb,
    ])
  await db.query(
    `INSERT INTO cron_tasks(service_id, user_id, name, schedule, command, enabled)
     SELECT $2, user_id, name, schedule, command, enabled FROM cron_tasks WHERE service_id = $1`,
    [source.id, created.id],
  )
  return created.id
}
