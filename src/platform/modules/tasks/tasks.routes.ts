import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned, findShared } from '../../core/ownership.ts'
import { badRequest, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { parseCron } from './cron.ts'
import { runTask } from './tasks.service.ts'

const MAX_TASKS = 10

export async function tasksRoutes(app: FastifyInstance) {
  app.get<ApiRequest>('/api/services/:id/tasks', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'viewer')
    const tasks = await queryMany(
      `SELECT id, name, schedule, command, enabled, last_run AS "lastRun", last_code AS "lastCode", last_output AS "lastOutput"
         FROM cron_tasks WHERE service_id = $1 ORDER BY name`,
      [service.id],
    )
    if (service.access !== 'viewer') return { releaseCommand: service.release_command, tasks }
    return {
      releaseCommand: null,
      tasks: tasks.map((task) => ({ ...task, command: '', lastOutput: null })),
    }
  })

  app.put<ApiRequest>('/api/services/:id/release-command', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    if (!['git', 'image'].includes(service.kind)) badRequest('Réservé aux services Git et image')
    const command = req.body?.command ? parseString(req.body.command, 'Commande', 2000) : null
    await queryMany('UPDATE services SET release_command = $2 WHERE id = $1', [service.id, command])
    await audit(req, 'service.modifier', service.id, { champs: ['releaseCommand'] })
    return { ok: true }
  })

  app.put<ApiRequest>('/api/services/:id/previews', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    if (service.kind !== 'git' || service.preview_of) badRequest('Réservé aux services Git')
    await queryMany('UPDATE services SET previews_enabled = $2 WHERE id = $1', [service.id, req.body?.enabled === true])
    await audit(req, 'service.modifier', service.id, { champs: ['previews'] })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/services/:id/tasks', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const count = (await queryOne('SELECT count(*)::int AS n FROM cron_tasks WHERE service_id = $1', [service.id]))!.n
    if (count >= MAX_TASKS) badRequest(`${MAX_TASKS} tâches au plus par service`)
    const schedule = parseString(req.body?.schedule, 'Calendrier', 100)
    try {
      parseCron(schedule)
    } catch (error) {
      badRequest((error as Error).message)
    }
    const task = await queryOne(
      'INSERT INTO cron_tasks(service_id, user_id, name, schedule, command) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',
      [
        service.id,
        service.user_id,
        parseString(req.body?.name, 'Nom', 60),
        schedule,
        parseString(req.body?.command, 'Commande', 2000),
      ],
    )
    if (!task) badRequest('Nom déjà utilisé')
    await audit(req, 'tache.creer', task!.id)
    return task
  })

  app.post<ApiRequest>('/api/tasks/:id/run', async (req) => {
    const task = await findShared('cron_tasks', req.params.id, req.user.id, 'developer')
    await queryMany('UPDATE cron_tasks SET last_run = now() WHERE id = $1', [task.id])
    await runTask(task)
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/tasks/:id', async (req) => {
    const task = await findShared('cron_tasks', req.params.id, req.user.id, 'developer')
    await queryMany('DELETE FROM cron_tasks WHERE id = $1', [task.id])
    await audit(req, 'tache.supprimer', task.id)
    return { ok: true }
  })
}
