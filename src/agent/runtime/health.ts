import { setTimeout as sleep } from 'node:timers/promises'
import { type DeploySpec, containerName } from '../../shared/types.ts'
import { dockerApi } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { PROXY_CONTAINER } from './proxy.ts'

/** Toutes les instances doivent répondre avant que le trafic bascule. */
async function allAnswer({ web, units, deploymentId }: DeploySpec) {
  for (const unit of units.filter((u) => (u.alias ?? u.name) === web!.unit)) {
    const url = `http://${containerName(deploymentId, unit.name)}:${web!.port}${web!.path}`
    const result = await execInContainer(PROXY_CONTAINER, ['wget', '-S', '-q', '-T', '3', '-O', '/dev/null', url])
    if (!/HTTP\/1\.\d [234]\d\d/.test(result.err)) return false
  }
  return true
}

export async function waitHealthy(spec: DeploySpec, ids: string[], log: (line: string) => void, signal: AbortSignal) {
  const startedAt = Date.now()
  const max = 120_000
  let reported = startedAt
  if (spec.web) log(`[nkserv] Contrôle de santé sur le port ${spec.web.port} ${spec.web.path}`)
  for (;;) {
    signal.throwIfAborted()
    for (const id of ids) {
      const { State, RestartCount } = await dockerApi('GET', `/containers/${id}/json`)
      if (State.OOMKilled) throw new Error('L’application a dépassé sa mémoire au démarrage')
      if (!State.Running || RestartCount > 0) throw new Error(`L’application s’est arrêtée au démarrage (code ${State.ExitCode})`)
    }
    if (!spec.web) {
      if (Date.now() - startedAt > 4000) return
    } else {
      if (await allAnswer(spec)) {
        log(`[nkserv] Application prête ✓ après ${Math.round((Date.now() - startedAt) / 1000)} s`)
        return
      }
      if (Date.now() - startedAt > max)
        throw new Error(`L’application ne répond pas sur le port ${spec.web.port} après ${max / 1000} s`)
    }
    if (spec.web && Date.now() - reported > 10_000) {
      reported = Date.now()
      log(`[nkserv] Toujours pas de réponse après ${Math.round((reported - startedAt) / 1000)} s`)
    }
    await sleep(1000, undefined, { signal }).catch(() => {})
  }
}
