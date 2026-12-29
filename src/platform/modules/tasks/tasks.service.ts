import { queryMany, queryOne, type Row } from '../../core/database.ts'
import { notify } from '../notifications/notifications.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { getServerId } from '../services/service.helpers.ts'
import { parseCron } from './cron.ts'

/** Exécute la commande dans le conteneur en marche : elle reste dans ses limites. */
export async function runTask(task: Row): Promise<void> {
  const service = (await queryOne('SELECT * FROM services WHERE id = $1', [task.service_id]))!
  let code: number
  let output: string
  try {
    const result = await askAgent(await getServerId(service), 'runTask', { serviceId: service.id, command: task.command })
    ;({ code, output } = result as { code: number; output: string })
  } catch (error) {
    code = -1
    output = (error as Error).message
  }
  await queryMany('UPDATE cron_tasks SET last_code = $2, last_output = $3 WHERE id = $1', [task.id, code, output])
  if (code !== 0) {
    const day = new Date().toISOString().slice(0, 10)
    await notify(task.user_id, `tache:${task.id}:${day}`, `La tâche « ${task.name} » de « ${service.name} » a échoué.`)
  }
}

export async function runDueTasks(now = new Date()) {
  const tasks =
    await queryMany(`SELECT t.* FROM cron_tasks t JOIN services s ON s.id = t.service_id JOIN users u ON u.id = t.user_id
    WHERE t.enabled AND s.desired = 'running' AND NOT s.asleep AND u.status = 'active'`)
  for (const task of tasks) {
    if (!parseCron(task.schedule)(now)) continue
    // Réservée par la base : une seule exécution par minute, même si la vérification repasse.
    const taken = await queryOne(
      `UPDATE cron_tasks SET last_run = $2 WHERE id = $1
       AND (last_run IS NULL OR date_trunc('minute', last_run) < date_trunc('minute', $2::timestamptz)) RETURNING id`,
      [task.id, now],
    )
    if (taken) void runTask(task).catch((error) => console.error('tâche :', error.message))
  }
}
