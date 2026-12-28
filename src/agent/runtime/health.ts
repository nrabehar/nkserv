import { setTimeout as sleep } from 'node:timers/promises'
import { type DeploySpec, containerName } from '../../shared/types.ts'
import { dockerApi } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { PROXY_CONTAINER } from './proxy.ts'

export async function waitHealthy(spec: DeploySpec, ids: string[], log: (line: string) => void, signal: AbortSignal) {
  const startedAt = Date.now()
  const max = 120_000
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
      const url = `http://${containerName(spec.deploymentId, spec.web.unit)}:${spec.web.port}${spec.web.path}`
      const result = await execInContainer(PROXY_CONTAINER, ['wget', '-S', '-q', '-T', '3', '-O', '/dev/null', url])
      if (/HTTP\/1\.\d [234]\d\d/.test(result.err)) {
        log('[nkserv] Application prête')
        return
      }
      if (Date.now() - startedAt > max)
        throw new Error(`L’application ne répond pas sur le port ${spec.web.port} après ${max / 1000} s`)
    }
    await sleep(1000, undefined, { signal }).catch(() => {})
  }
}
