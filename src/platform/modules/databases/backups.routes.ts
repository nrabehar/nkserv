import type { FastifyInstance } from 'fastify'
import { encrypt } from '../../core/crypto.ts'
import { queryMany } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { assertPublicUrl } from '../../core/outbound.ts'
import { findOwned, findShared } from '../../core/ownership.ts'
import { badRequest, parseInteger, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { assertNoActiveDeployment, getServerId } from '../services/service.helpers.ts'
import { BACKUP_ENGINES, backupTarget, createBackup, deleteBackup, signedUrl } from './backups.service.ts'

export async function backupsRoutes(app: FastifyInstance) {
  const ownBackup = async (id: string, userId: string) => {
    const backup = await findOwned('backups', id, userId)
    return { backup, service: await findOwned('services', backup.service_id, userId) }
  }

  app.post<ApiRequest>('/api/services/:id/backups', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    if (!BACKUP_ENGINES.includes(service.config.engine)) badRequest('Sauvegarde non disponible pour ce moteur')
    const id = await createBackup(service)
    await audit(req, 'sauvegarde.creer', id)
    return { id }
  })

  app.put<ApiRequest>('/api/services/:id/backup-schedule', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const volumes = await queryMany('SELECT 1 FROM volumes WHERE service_id = $1', [service.id])
    if (!BACKUP_ENGINES.includes(service.config.engine) && !volumes.length) badRequest('Ce service n’a rien à sauvegarder')
    const hours = req.body?.everyHours ? parseInteger(req.body.everyHours, 'Fréquence', 1, 720) : null
    await queryMany('UPDATE services SET backup_every_hours = $2, backup_keep = $3 WHERE id = $1', [
      service.id,
      hours,
      parseInteger(req.body?.keep ?? 7, 'Nombre gardé', 1, 100),
    ])
    await audit(req, 'sauvegarde.programmer', service.id)
    return { ok: true }
  })

  app.post<ApiRequest>('/api/volumes/:id/backups', async (req) => {
    const volume = await findOwned('volumes', req.params.id, req.user.id)
    const service = await findOwned('services', volume.service_id, req.user.id)
    if (BACKUP_ENGINES.includes(service.config.engine)) badRequest('Cette base se sauvegarde par son export')
    const id = await createBackup(service, volume)
    await audit(req, 'sauvegarde.creer', id)
    return { id }
  })

  app.post<ApiRequest>('/api/backups/:id/restore', async (req) => {
    const { backup, service } = await ownBackup(req.params.id, req.user.id)
    if (backup.status !== 'done') badRequest('Sauvegarde inutilisable')
    await assertNoActiveDeployment(service.id)
    await audit(req, 'sauvegarde.restaurer', backup.id)
    await askAgent(await getServerId(service), 'restore', {
      serviceId: service.id,
      backupId: backup.id,
      engine: service.config.engine,
      volumeId: backup.volume_id ?? undefined,
    })
    return { ok: true }
  })

  app.get<ApiRequest>('/api/backups/:id/download', async (req) => {
    const { backup } = await ownBackup(req.params.id, req.user.id)
    const target = await backupTarget(req.user.id)
    if (!backup.offsite_key || !target) badRequest('Aucune copie externe')
    return { url: await signedUrl(target!, 'GET', backup.offsite_key, 300) }
  })

  app.delete<ApiRequest>('/api/backups/:id', async (req) => {
    const { backup, service } = await ownBackup(req.params.id, req.user.id)
    await deleteBackup(service, backup)
    return { ok: true }
  })

  app.get('/api/backup-target', async (req) => {
    const target = await backupTarget(req.user.id)
    return target ? { endpoint: target.endpoint, bucket: target.bucket, region: target.region } : null
  })

  app.put<ApiRequest>('/api/backup-target', async (req) => {
    if (req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
    let value: string | null = null
    if (req.body?.endpoint) {
      const bucket = parseString(req.body.bucket, 'Compartiment', 63)
      if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) badRequest('Compartiment : nom invalide')
      value = encrypt(
        JSON.stringify({
          endpoint: await assertPublicUrl(req.body.endpoint, 'Adresse du stockage'),
          bucket,
          region: parseString(req.body.region || 'auto', 'Région', 40),
          accessKey: parseString(req.body.accessKey, 'Clé d’accès', 200),
          secretKey: parseString(req.body.secretKey, 'Clé secrète', 200),
        }),
      )
    }
    await queryMany('UPDATE users SET backup_target_enc = $2 WHERE id = $1', [req.user.id, value])
    await audit(req, 'compte.stockage')
    return { ok: true }
  })
}
