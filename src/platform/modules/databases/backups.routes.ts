import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { getUsage, lockUser } from '../quotas/quotas.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { getServerId } from '../services/service.helpers.ts'

export async function backupsRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/services/:id/backups', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    if (service.config.engine !== 'postgres') badRequest('Sauvegarde disponible pour PostgreSQL uniquement')
    const { backup, maxMb } = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      const usage = await getUsage(user.id, db)
      const freeMb = limits.diskMb - usage.disk_mb
      if (freeMb < 1) throw new HttpError(409, 'Quota de disque atteint')
      if (await queryOne("SELECT 1 FROM backups WHERE user_id = $1 AND status = 'running'", [user.id], db))
        throw new HttpError(409, 'Une sauvegarde est déjà en cours')
      return {
        backup: (await queryOne(
          'INSERT INTO backups(service_id, user_id) VALUES ($1,$2) RETURNING id',
          [service.id, user.id],
          db,
        ))!,
        maxMb: freeMb,
      }
    })
    try {
      const result = await askAgent(await getServerId(service), 'backup', {
        serviceId: service.id,
        backupId: backup.id,
        maxMb,
      })
      await queryMany("UPDATE backups SET status = 'done', size_mb = $2 WHERE id = $1", [backup.id, result.sizeMb])
    } catch (error) {
      await queryMany("UPDATE backups SET status = 'failed', error = $2 WHERE id = $1", [backup.id, (error as Error).message])
      throw new HttpError(502, (error as Error).message)
    }
    await audit(req, 'sauvegarde.creer', backup.id)
    return { id: backup.id }
  })

  app.post<ApiRequest>('/api/backups/:id/restore', async (req) => {
    const backup = await findOwned('backups', req.params.id, req.user.id)
    const service = await findOwned('services', backup.service_id, req.user.id)
    if (backup.status !== 'done') badRequest('Sauvegarde inutilisable')
    await audit(req, 'sauvegarde.restaurer', backup.id)
    await askAgent(await getServerId(service), 'restore', { serviceId: service.id, backupId: backup.id })
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/backups/:id', async (req) => {
    const backup = await findOwned('backups', req.params.id, req.user.id)
    const service = await findOwned('services', backup.service_id, req.user.id)
    await askAgent(await getServerId(service), 'removeBackup', { backupId: backup.id })
    await queryMany('DELETE FROM backups WHERE id = $1', [backup.id])
    return { ok: true }
  })
}
