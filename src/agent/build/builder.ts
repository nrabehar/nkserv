import { agentConfig } from '../config.ts'
import type { BuildSpec, DeploySpec, Limits } from '../../shared/types.ts'
import { BuildContainer, CACHE_DIR } from './build-container.ts'
import { isNetworkFailure, retryNetwork } from '../network-retry.ts'
import { baseImages } from './base-images.ts'
import { buildArgs, envFile } from './build-env.ts'
import { createBuildLog } from './build-log.ts'
import { exportImage, IMAGE_PATH } from './image-export.ts'
import { fetchSource, SOURCE_DIR } from './source.ts'
import { dockerConfig } from '../runtime/registry.ts'
import { BUILDKIT_CONFIG, GENERATED_DOCKERFILES, nodeMode, PYTHON_FILES } from './templates.ts'

const HOME = '/home/user'
type Log = (line: string) => void

/** Construit l'image d'un dépôt. Renvoie sa taille en Mo. */
export async function build(
  spec: DeploySpec,
  source: BuildSpec,
  log: Log,
  cancelled: AbortSignal,
  phase: (name: 'pulling' | 'building') => void,
): Promise<number> {
  const { limits } = spec
  const guard = new AbortController()
  const signal = AbortSignal.any([cancelled, guard.signal])
  const stop = (reason: string) => guard.abort(new Error(reason))
  const limit = (seconds: number, reason: string) => setTimeout(() => stop(reason), seconds * 1000)
  let deadline = limit(limits.buildTimeoutSec, `Build arrêté : durée maximale de ${limits.buildTimeoutSec} s atteinte`)
  let watcher: NodeJS.Timeout | undefined
  let container: BuildContainer | undefined
  try {
    container = await BuildContainer.start(spec, signal, createBuildLog(limits.buildLogKb, log))
    // Le cache déjà là ne compte pas dans le disque de cette construction.
    const cached = (await container.diskUsage(CACHE_DIR)).get(CACHE_DIR) ?? 0
    const checkDisk = createDiskCheck(container, limits, stop, cached)
    watcher = setInterval(checkDisk, 3000)

    if (spec.registries?.length) await container.writeFile(`${HOME}/.docker/config.json`, dockerConfig(spec.registries))
    await fetchSource(container, source, log)
    await checkDisk()
    signal.throwIfAborted()

    const context = `${SOURCE_DIR}/${source.root}`.replace(/\/\.?$/, '')
    const dockerfile = await prepareDockerfile(container, source, context, log)
    await container.writeFile(`${HOME}/.config/buildkit/buildkitd.toml`, BUILDKIT_CONFIG)
    clearTimeout(deadline)
    const { pullTimeoutSec } = agentConfig
    deadline = limit(pullTimeoutSec, `Téléchargement des images de base interrompu après ${pullTimeoutSec / 60} minutes`)
    // Ce temps n'est pas facturé : il dépend du réseau du serveur, pas de l'application.
    phase('pulling')
    await pullBaseImages(container, `${dockerfile.directory}/${dockerfile.file}`, log, signal)
    signal.throwIfAborted()
    phase('building')
    clearTimeout(deadline)
    deadline = limit(limits.buildTimeoutSec, `Build arrêté : durée maximale de ${limits.buildTimeoutSec} s atteinte`)
    await runBuildkit(container, source, context, dockerfile, limits)
    clearInterval(watcher)
    const sizeMb = await exportImage(container, source.tag, limits.imageMb, signal)
    log(`[nkserv] Image prête : ${sizeMb} Mo`)
    return sizeMb
  } catch (error) {
    throw signal.aborted ? signal.reason : error
  } finally {
    clearTimeout(deadline)
    clearInterval(watcher)
    if (!signal.aborted) await container?.releaseCache()
    await BuildContainer.remove(spec.deploymentId)
    BuildContainer.freeCache(container?.cache)
  }
}

function createDiskCheck(container: BuildContainer, limits: Limits, stop: (reason: string) => void, cachedKb: number) {
  const maxTotalKb = (limits.sourceMb + limits.imageMb * 3) * 1024
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      const usage = await container.diskUsage(SOURCE_DIR, HOME)
      const sourceKb = usage.get(SOURCE_DIR) ?? 0
      if (sourceKb > limits.sourceMb * 1024) stop(`Build refusé : sources au-delà de ${limits.sourceMb} Mo`)
      else if ((usage.get(HOME) ?? 0) - cachedKb + sourceKb > maxTotalKb) stop('Build arrêté : espace disque du build dépassé')
    } catch {
      // Conteneur déjà arrêté : la cause est signalée par l'étape en cours.
    } finally {
      busy = false
    }
  }
}

const NETWORK_ERROR = 'téléchargement coupé par le réseau du serveur. Relancez le déploiement dans quelques minutes'
const lastError = (output: string) => output.trim().split('\n').at(-1) ?? ''

/** Une image de base lente à télécharger ne doit pas compter comme du temps de construction. */
async function pullBaseImages(container: BuildContainer, dockerfile: string, log: Log, signal: AbortSignal) {
  const images = baseImages((await container.read(['cat', dockerfile])).out)
  for (const [index, image] of images.entries()) {
    log(`[nkserv] Téléchargement de l'image de base ${image}`)
    const directory = `${HOME}/warm-${index}`
    // La copie oblige BuildKit à déplier l'image, même sans interpréteur dedans.
    await container.writeFile(`${directory}/Dockerfile`, `FROM ${image}\nCOPY Dockerfile /.nkserv\n`)
    const pull = async () => {
      const code = await container.run(
        [
          'buildctl-daemonless.sh',
          'build',
          '--progress=plain',
          '--frontend=dockerfile.v0',
          `--local=context=${directory}`,
          `--local=dockerfile=${directory}`,
        ],
        ['BUILDKITD_FLAGS=--oci-worker-no-process-sandbox'],
      )
      if (code && isNetworkFailure(lastError(container.tail))) throw new Error(lastError(container.tail))
      return code
    }
    const code = await retryNetwork(pull, log, signal).catch((error) => {
      throw signal.aborted ? error : new Error(`${image} : ${NETWORK_ERROR}`)
    })
    // Sans gravité : la construction dira elle-même ce qui ne va pas.
    if (code) log('[nkserv] Image de base non préparée')
  }
}

async function runBuildkit(
  container: BuildContainer,
  source: BuildSpec,
  context: string,
  { directory, file }: { directory: string; file: string },
  limits: Limits,
) {
  const secret = `${HOME}/build-env`
  await container.writeFile(secret, envFile(source.env ?? {}))
  const code = await container.run(
    [
      'buildctl-daemonless.sh',
      'build',
      '--progress=plain',
      '--frontend=dockerfile.v0',
      `--local=context=${context}`,
      `--local=dockerfile=${directory}`,
      `--opt=filename=${file}`,
      `--secret=id=env,src=${secret}`,
      ...buildArgs({ ...source.env, ...source.args }),
      ...(source.target ? [`--opt=target=${source.target}`] : []),
      `--output=type=docker,name=${source.tag},dest=${IMAGE_PATH}`,
    ],
    ['BUILDKITD_FLAGS=--oci-worker-no-process-sandbox'],
  )
  if (code === 0) return
  const outOfMemory = code === 137 || (await container.ranOutOfMemory())
  if (outOfMemory)
    throw new Error(
      `Build arrêté : mémoire dépassée (${limits.buildMemoryMb} Mo). Limite « Une construction, Mémoire » du compte ou de son offre`,
    )
  throw new Error(
    isNetworkFailure(lastError(container.tail)) ? `Construction : ${NETWORK_ERROR}` : 'La construction a échoué, voir le journal',
  )
}

async function prepareDockerfile(container: BuildContainer, source: BuildSpec, context: string, log: Log) {
  const mode = source.mode === 'auto' ? await detectMode(container, source, context) : source.mode
  log(`[nkserv] Construction en mode ${mode}`)
  if (mode === 'dockerfile') {
    const parts = source.dockerfile.split('/')
    const file = parts.pop()!
    return { directory: [context, ...parts].join('/'), file }
  }
  const directory = `${HOME}/generated`
  await container.writeFile(`${directory}/Dockerfile`, GENERATED_DOCKERFILES[mode])
  return { directory, file: 'Dockerfile' }
}

async function detectMode(
  container: BuildContainer,
  source: BuildSpec,
  context: string,
): Promise<'dockerfile' | keyof typeof GENERATED_DOCKERFILES> {
  const exists = async (file: string) => (await container.read(['test', '-f', `${context}/${file}`])).code === 0
  if (await exists(source.dockerfile)) return 'dockerfile'
  // PHP avant Node : un projet Laravel a les deux fichiers.
  if ((await exists('composer.json')) || (await exists('index.php'))) return 'php'
  if (await exists('go.mod')) return 'go'
  // Python avant Node : un projet Django a souvent un package.json pour ses styles.
  for (const file of PYTHON_FILES) if (await exists(file)) return 'python'
  if (await exists('package.json')) return nodeMode((await container.read(['cat', `${context}/package.json`])).out)
  if (await exists('index.html')) return 'static'
  throw new Error(
    'Type d’application non reconnu : ajouter un Dockerfile, un package.json, un requirements.txt, un composer.json, un go.mod ou un index.html',
  )
}
