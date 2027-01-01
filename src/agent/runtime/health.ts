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

/** Une application démarrée avant que sa base réponde s'arrête, puis repart : normal dans un fichier Compose. */
const RESTARTS = 8
const STEADY_MS = 4000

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

const LONGEST_MS = { healthy: 5 * 60_000, done: 15 * 60_000 }

/** « depends_on » : attend qu'un conteneur soit prêt, ou qu'une tâche unique ait réussi. */
export async function waitDependency(
  id: string,
  { unit, until }: { unit: string; until: 'healthy' | 'done' },
  log: (line: string) => void,
  signal: AbortSignal,
) {
  log(until === 'done' ? `[nkserv] Attente de la fin de « ${unit} »` : `[nkserv] Attente de « ${unit} »`)
  const end = Date.now() + LONGEST_MS[until]
  for (;;) {
    signal.throwIfAborted()
    const { State, RestartCount } = await dockerApi('GET', `/containers/${id}/json`)
    if (until === 'done') {
      if (State.Status === 'exited' && State.ExitCode === 0) return
      if (State.Status === 'exited') throw new Error(`« ${unit} » a échoué (code ${State.ExitCode})`)
    } else {
      if (State.Health?.Status === 'healthy') return
      if (State.Health?.Status === 'unhealthy') throw new Error(`« ${unit} » ne passe pas son contrôle de santé`)
      if (!State.Running || RestartCount > 0) throw new Error(`« ${unit} » s’est arrêté au démarrage (code ${State.ExitCode})`)
    }
    if (Date.now() > end) throw new Error(`« ${unit} » n’est pas prêt après ${LONGEST_MS[until] / 60_000} minutes`)
    await sleep(1000, undefined, { signal }).catch(() => {})
  }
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
    let busy = false
    let unsteady = false
    for (const [index, id] of ids.entries()) {
      const { State, RestartCount } = await dockerApi('GET', `/containers/${id}/json`)
      if (State.OOMKilled) throw new Error('L’application a dépassé sa mémoire au démarrage')
      if (spec.units[index]?.once) {
        // Finie, ou encore au travail : seul un échec définitif arrête le déploiement.
        if (State.Status === 'exited' && State.ExitCode !== 0)
          throw new Error(`« ${spec.units[index].name} » a échoué (code ${State.ExitCode})`)
        busy ||= State.Status !== 'exited'
        continue
      }
      if (spec.units.length > 1 && RestartCount <= RESTARTS && (State.Running || State.Restarting)) {
        unsteady ||= RestartCount > 0 && (State.Restarting || Date.now() - Date.parse(State.StartedAt) < STEADY_MS)
        continue
      }
      if (!State.Running || RestartCount > 0) throw new Error(`L’application s’est arrêtée au démarrage (code ${State.ExitCode})`)
    }
    if (!spec.web) {
      const elapsed = Date.now() - startedAt
      if (elapsed > STEADY_MS && !unsteady && (!busy || elapsed > max)) return undefined
    } else {
      if (!unsteady && (await allAnswer(spec))) {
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
