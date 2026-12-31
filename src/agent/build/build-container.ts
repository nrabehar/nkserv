// Conteneur BuildKit sans root, jetable et plafonné : un par build.
import type { DeploySpec } from '../../shared/types.ts'
import { agentConfig } from '../config.ts'
import { dockerApi, dockerRequest, ignoreMissing, readText } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { setUserCap } from '../runtime/cgroups.ts'
import { BUILD_NETWORK, createBuildNetwork } from '../runtime/egress.ts'
import type { createBuildLog } from './build-log.ts'

const MAX_PROCESSES = 2048
const MB = 1048576
export const CACHE_DIR = '/home/user/.local/share/buildkit'
/** Caches en cours d'usage : BuildKit n'accepte qu'un démon par dossier. */
const busy = new Set<string>()

/** Un cache par utilisateur et par construction simultanée. Jamais partagé entre utilisateurs. */
function takeCache(userId: string): string | undefined {
  if (!agentConfig.buildCacheMb) return undefined
  let slot = 0
  while (busy.has(`nk-cache-${userId}-${slot}`)) slot++
  const name = `nk-cache-${userId}-${slot}`
  busy.add(name)
  return name
}

export class BuildContainer {
  readonly name: string
  cache?: string
  readonly #signal: AbortSignal
  readonly #output: ReturnType<typeof createBuildLog>

  private constructor(name: string, signal: AbortSignal, output: ReturnType<typeof createBuildLog>) {
    this.name = name
    this.#signal = signal
    this.#output = output
  }

  static async start(
    spec: Pick<DeploySpec, 'deploymentId' | 'userId' | 'limits'>,
    signal: AbortSignal,
    output: ReturnType<typeof createBuildLog>,
  ): Promise<BuildContainer> {
    const { limits } = spec
    const container = new BuildContainer(`nk-build-${spec.deploymentId}`, signal, output)
    const parent = await setUserCap('build', spec.userId, {
      cpu: limits.buildCpu * limits.concurrentBuilds,
      memoryMb: limits.buildMemoryMb * limits.concurrentBuilds,
      pids: MAX_PROCESSES * limits.concurrentBuilds,
    })
    await ensureBuilderImage(signal)
    await createBuildNetwork()
    container.cache = takeCache(spec.userId)
    await dockerApi('POST', `/containers/create?name=${container.name}`, {
      Image: agentConfig.builderImage,
      Entrypoint: ['sleep'],
      // Le téléchargement des images de base a son propre délai, en plus de la construction.
      Cmd: [String(limits.buildTimeoutSec + agentConfig.pullTimeoutSec + 120)],
      Labels: { 'nkserv.build': spec.deploymentId },
      HostConfig: {
        NetworkMode: BUILD_NETWORK,
        Mounts: container.cache ? [{ Type: 'volume', Source: container.cache, Target: CACHE_DIR }] : [],
        Init: true,
        CgroupParent: parent,
        Memory: limits.buildMemoryMb * MB,
        MemorySwap: limits.buildMemoryMb * MB,
        NanoCpus: Math.round(limits.buildCpu * 1e9),
        PidsLimit: MAX_PROCESSES,
        // Exigé par BuildKit sans root. Le conteneur reste non privilégié et sans accès à Docker.
        SecurityOpt: ['seccomp=unconfined', 'apparmor=unconfined'],
        MaskedPaths: [],
        ReadonlyPaths: [],
        LogConfig: { Type: 'local', Config: { 'max-size': '1m', 'max-file': '1', compress: 'false' } },
        ...(agentConfig.allowPrivateGit ? { ExtraHosts: ['host.docker.internal:host-gateway'] } : {}),
      },
    })
    await dockerApi('POST', `/containers/${container.name}/start`)
    signal.throwIfAborted()
    return container
  }

  /** Ramène le cache à sa taille permise, puis le rend disponible. */
  async releaseCache() {
    if (!this.cache) return
    const size = String(agentConfig.buildCacheMb)
    await execInContainer(this.name, ['buildctl-daemonless.sh', 'prune', `--keep-storage=${size}`], {
      env: ['BUILDKITD_FLAGS=--oci-worker-no-process-sandbox'],
      signal: AbortSignal.timeout(60_000),
    }).catch((error) => console.error('cache de construction :', error.message))
  }

  static freeCache(name?: string) {
    if (name) busy.delete(name)
  }

  /** Exécute une commande dont la sortie va dans le journal du build. Renvoie le code de sortie. */
  async run(command: string[], env: string[] = []): Promise<number> {
    const { code } = await execInContainer(this.name, command, {
      env,
      signal: this.#signal,
      onOut: (chunk) => this.#output.push(chunk),
    })
    this.#output.end()
    this.#signal.throwIfAborted()
    return code
  }

  /** Exécute une commande interne et renvoie sa sortie. */
  async read(command: string[]): Promise<{ code: number; out: string }> {
    const result = await execInContainer(this.name, command, { signal: this.#signal })
    this.#signal.throwIfAborted()
    return result
  }

  async writeFile(path: string, content: string) {
    const script = 'mkdir -p "$(dirname "$1")" && printf %s "$2" > "$1"'
    const { code } = await this.read(['sh', '-c', script, 'sh', path, content])
    if (code) throw new Error('Préparation du build impossible')
  }

  /** Espace occupé, en Ko, par chaque dossier demandé. */
  async diskUsage(...paths: string[]): Promise<Map<string, number>> {
    const { out } = await execInContainer(this.name, ['sh', '-c', 'du -sk "$@" 2>/dev/null || true', 'sh', ...paths])
    return new Map(
      out
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [size, path] = line.split('\t')
          return [path!, Number(size)]
        }),
    )
  }

  async ranOutOfMemory(): Promise<boolean> {
    return (await dockerApi('GET', `/containers/${this.name}/json`)).State.OOMKilled
  }

  static async remove(deploymentId: string) {
    await dockerApi('DELETE', `/containers/nk-build-${deploymentId}?force=1&v=1`)
      .catch(ignoreMissing)
      .catch((error) => console.error('nettoyage du build :', error.message))
  }
}

async function ensureBuilderImage(signal: AbortSignal) {
  const image = agentConfig.builderImage
  try {
    await dockerApi('GET', `/images/${image}/json`)
  } catch {
    await readText(await dockerRequest('POST', `/images/create?fromImage=${encodeURIComponent(image)}`, { signal }))
  }
}
