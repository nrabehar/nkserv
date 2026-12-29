// Commandes ponctuelles : tâche planifiée dans le conteneur en marche, commande avant déploiement dans un conteneur jetable.
import { dockerApi, dockerRequest, ignoreMissing, readText } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { findContainer } from './containers.ts'
import { tailLogs } from './logs.ts'

const TASK_TIMEOUT = 15 * 60_000

export async function runTask(params: { serviceId: string; command: string }): Promise<{ code: number; output: string }> {
  let output = ''
  const { code } = await execInContainer(await findContainer(params.serviceId), ['sh', '-c', params.command], {
    signal: AbortSignal.timeout(TASK_TIMEOUT),
    onOut: (chunk) => (output = (output + chunk).slice(-4000)),
  })
  return { code, output }
}

/** Démarre le conteneur préparé, attend sa fin et recopie son journal. Une sortie non nulle arrête le déploiement. */
export async function runToCompletion(id: string, log: (line: string) => void, signal: AbortSignal): Promise<void> {
  try {
    await dockerApi('POST', `/containers/${id}/start`)
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(TASK_TIMEOUT)])
    const options = { signal: deadline, timeout: TASK_TIMEOUT }
    const { StatusCode } = JSON.parse(await readText(await dockerRequest('POST', `/containers/${id}/wait`, options)))
    await tailLogs(id, 200, log)
    if (StatusCode !== 0) throw new Error(`La commande avant déploiement a échoué (code ${StatusCode})`)
  } finally {
    await dockerApi('DELETE', `/containers/${id}?force=1&v=1`).catch(ignoreMissing)
  }
}
