// Sauvegardes d'une base : sur son serveur, puis copiées vers le stockage de son propriétaire.
import { decrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { assertPublicUrl, fetchPublicUrl } from '../../core/outbound.ts'
import { objectUrl, presign, type S3Target } from '../../core/s3.ts'
import { notify } from '../notifications/notifications.service.ts'
import { getUsage, lockUser } from '../quotas/quotas.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { getServerId } from '../services/service.helpers.ts'

export const BACKUP_ENGINES = ['postgres', 'mysql', 'mariadb', 'mongodb']

export async function backupTarget(userId: string): Promise<S3Target | undefined> {
  const row = await queryOne('SELECT backup_target_enc FROM users WHERE id = $1', [userId])
  return row?.backup_target_enc ? JSON.parse(decrypt(row.backup_target_enc)) : undefined
}

export async function signedUrl(target: S3Target, method: 'GET' | 'PUT' | 'DELETE', key: string, expiresSec = 900) {
  await assertPublicUrl(target.endpoint, 'Stockage')
  return presign(objectUrl(target, key), method, target, expiresSec)
}

/** Au démarrage : une sauvegarde interrompue ne finira pas, et empêcherait toutes les suivantes. */
export const recoverBackups = () =>
  queryMany("UPDATE backups SET status = 'failed', error = 'Interrompue par un redémarrage' WHERE status = 'running'")

/** Au retour d'un serveur : le fichier d'une sauvegarde interrompue n'est compté nulle part. */
export async function discardFailedBackups(serverId: string) {
  const failed = await queryMany(
    `SELECT b.id FROM backups b JOIN services s ON s.id = b.service_id JOIN projects p ON p.id = s.project_id
     WHERE p.server_id = $1 AND b.status = 'failed' AND b.created_at > now() - interval '1 day'`,
    [serverId],
  )
  await Promise.all(failed.map(({ id }) => askAgent(serverId, 'removeBackup', { backupId: id })))
}

/** Avec `volume`, une archive de ce volume ; sinon l'export de la base. */
export async function createBackup(service: Row, volume?: Row): Promise<string> {
  const { backup, maxMb } = await transaction(async (db) => {
    const { user, limits } = await lockUser(service.user_id, db)
    const usage = await getUsage(user.id, db)
    const freeMb = limits.diskMb - usage.disk_mb
    if (freeMb < 1) throw new HttpError(409, 'Quota de disque atteint')
    if (await queryOne("SELECT 1 FROM backups WHERE user_id = $1 AND status = 'running'", [user.id], db))
      throw new HttpError(409, 'Une sauvegarde est déjà en cours')
    const sql = 'INSERT INTO backups(service_id, user_id, volume_id) VALUES ($1,$2,$3) RETURNING id'
    return { backup: (await queryOne(sql, [service.id, user.id, volume?.id ?? null], db))!, maxMb: freeMb }
  })
  const serverId = await getServerId(service)
  try {
    const result = await askAgent(serverId, 'backup', {
      serviceId: service.id,
      backupId: backup.id,
      engine: service.config.engine,
      volumeId: volume?.id,
      maxMb,
    })
    await queryMany("UPDATE backups SET status = 'done', size_mb = $2 WHERE id = $1", [backup.id, result.sizeMb])
  } catch (error) {
    await queryMany("UPDATE backups SET status = 'failed', error = $2 WHERE id = $1", [backup.id, (error as Error).message])
    throw new HttpError(502, (error as Error).message)
  }
  await copyOffsite(service, serverId, backup.id, volume ? 'tar.gz' : 'dump')
  return backup.id
}

/** Un envoi raté ne perd pas la sauvegarde locale : il est signalé à son propriétaire. */
async function copyOffsite(service: Row, serverId: string, backupId: string, extension: string) {
  const target = await backupTarget(service.user_id)
  if (!target) return
  const key = `nkserv/${service.name}-${service.id.slice(0, 8)}/${new Date().toISOString().replaceAll(':', '-')}.${extension}`
  try {
    await askAgent(serverId, 'uploadBackup', { backupId, url: await signedUrl(target, 'PUT', key, 3600) })
    await queryMany('UPDATE backups SET offsite_key = $2 WHERE id = $1', [backupId, key])
  } catch (error) {
    const message = (error as Error).message.slice(0, 300)
    await queryMany('UPDATE backups SET offsite_error = $2 WHERE id = $1', [backupId, message])
    await notify(service.user_id, `copie:${backupId}`, `La copie externe de « ${service.name} » a échoué : ${message}`)
  }
}

export async function deleteBackup(service: Row, backup: Row) {
  await askAgent(await getServerId(service), 'removeBackup', { backupId: backup.id })
  const target = backup.offsite_key ? await backupTarget(backup.user_id) : undefined
  if (target) {
    const response = await fetchPublicUrl(await signedUrl(target, 'DELETE', backup.offsite_key), 'Stockage', { method: 'DELETE' })
    await response.body?.cancel()
    if (response.status >= 300 && response.status !== 404) console.error('copie externe non supprimée :', response.status)
  }
  await queryMany('DELETE FROM backups WHERE id = $1', [backup.id])
}

/** Sauvegardes programmées dues, puis retrait des plus anciennes. */
export async function runScheduledBackups() {
  // Une tentative ratée compte aussi : pas de nouvel essai en boucle avant la prochaine échéance.
  const due = await queryMany(`SELECT s.* FROM services s JOIN users u ON u.id = s.user_id
    WHERE s.backup_every_hours IS NOT NULL AND s.desired = 'running' AND NOT s.asleep AND u.status = 'active' AND s.current_deployment IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM backups b WHERE b.service_id = s.id
      AND b.created_at > now() - make_interval(hours => s.backup_every_hours))`)
  for (const service of due) {
    try {
      // Une base s'exporte ; les autres services archivent chacun de leurs volumes.
      const targets = BACKUP_ENGINES.includes(service.config.engine)
        ? [undefined]
        : await queryMany('SELECT id FROM volumes WHERE service_id = $1', [service.id])
      for (const volume of targets) {
        await createBackup(service, volume)
        const old = await queryMany(
          `SELECT * FROM backups WHERE service_id = $1 AND status = 'done' AND volume_id IS NOT DISTINCT FROM $3
           ORDER BY created_at DESC OFFSET $2`,
          [service.id, service.backup_keep, volume?.id ?? null],
        )
        for (const backup of old) await deleteBackup(service, backup)
      }
    } catch (error) {
      const message = (error as Error).message
      const day = new Date().toISOString().slice(0, 10)
      await notify(
        service.user_id,
        `sauvegarde:${service.id}:${day}`,
        `La sauvegarde de « ${service.name} » a échoué : ${message}`,
      )
    }
  }
}
