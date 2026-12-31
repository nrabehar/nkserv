import { setTimeout as sleep } from 'node:timers/promises'
import { type DeploySpec, containerName } from '../../shared/types.ts'
import { dockerApi } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { listeningPorts } from './listening-ports.ts'
import { PROXY_CONTAINER } from './proxy.ts'

/** Toutes les instances doivent répondre avant que le trafic bascule. */
async function allAnswer({ web, units, deploymentId }: DeploySpec, port = web!.port) {
  for (const unit of units.filter((u) => (u.alias ?? u.name) === web!.unit)) {
    const url = `http://${containerName(deploymentId, unit.name)}:${port}${web!.path}`
    const result = await execInContainer(PROXY_CONTAINER, ['wget', '-S', '-q', '-T', '3', '-O', '/dev/null', url])
    if (!/HTTP\/1\.\d [234]\d\d/.test(result.err)) return false
  }
  return true
}

/** Laisse à l'application le temps d'ouvrir le port prévu avant d'en chercher un autre. */
const PATIENCE_MS = 10_000

/** Les ports réellement écoutés par le conteneur web ; à défaut de `cat` dans l'image, ceux qu'elle annonce. */
async function portsOf(id: string) {
  const { out } = await execInContainer(id, ['cat', '/proc/net/tcp', '/proc/net/tcp6']).catch(() => ({ out: '' }))
  // Sans `cat`, Docker écrit son propre message d'erreur sur la sortie.
  if (out.includes('local_address')) return listeningPorts(out)
  const { Config } = await dockerApi('GET', `/containers/${id}/json`)
  const exposed = Object.keys(Config.ExposedPorts ?? {}).filter((port) => port.endsWith('/tcp'))
  return { open: exposed.map((port) => parseInt(port)), local: [] }
}

/** Le seul autre port qui répond. Plusieurs réponses : rien ne dit lequel est le bon. */
async function otherPort(spec: DeploySpec, open: number[]) {
  const answering: number[] = []
  for (const port of open.filter((entry) => entry !== spec.web!.port).slice(0, 10))
    if (await allAnswer(spec, port)) answering.push(port)
  return answering.length === 1 ? answering[0] : undefined
}

/** Rend le port qui répond : il peut différer de celui prévu, que la personne n'a pas toujours choisi. */
export async function waitHealthy(
  spec: DeploySpec,
  ids: string[],
  log: (line: string) => void,
  signal: AbortSignal,
): Promise<number | undefined> {
  const startedAt = Date.now()
  const max = 120_000
  let reported = startedAt
  let local: number[] = []
  const webId = ids[spec.units.findIndex((unit) => (unit.alias ?? unit.name) === spec.web?.unit)]
  if (spec.web) log(`[nkserv] Contrôle de santé sur le port ${spec.web.port} ${spec.web.path}`)
  for (;;) {
    signal.throwIfAborted()
    for (const id of ids) {
      const { State, RestartCount } = await dockerApi('GET', `/containers/${id}/json`)
      if (State.OOMKilled) throw new Error('L’application a dépassé sa mémoire au démarrage')
      if (!State.Running || RestartCount > 0) throw new Error(`L’application s’est arrêtée au démarrage (code ${State.ExitCode})`)
    }
    if (!spec.web) {
      if (Date.now() - startedAt > 4000) return undefined
    } else {
      if (await allAnswer(spec)) {
        log(`[nkserv] Application prête ✓ après ${Math.round((Date.now() - startedAt) / 1000)} s`)
        return spec.web.port
      }
      if (Date.now() - startedAt > max)
        throw new Error(
          `L’application ne répond pas sur le port ${spec.web.port} après ${max / 1000} s` +
            (local.length ? `. Elle n’écoute que sur 127.0.0.1:${local[0]} : faites-la écouter sur 0.0.0.0` : ''),
        )
    }
    if (spec.web && Date.now() - reported > PATIENCE_MS) {
      reported = Date.now()
      const ports = webId ? await portsOf(webId) : { open: [], local: [] }
      local = ports.local
      const found = await otherPort(spec, ports.open)
      if (found) {
        log(`[nkserv] L’application répond sur le port ${found}, pas ${spec.web.port} : nkserv utilise le ${found} ✓`)
        return found
      }
      log(`[nkserv] Toujours pas de réponse après ${Math.round((reported - startedAt) / 1000)} s`)
    }
    await sleep(1000, undefined, { signal }).catch(() => {})
  }
}
