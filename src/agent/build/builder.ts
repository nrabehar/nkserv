import type { BuildSpec, DeploySpec, Limits } from '../../shared/types.ts'
import { BuildContainer } from './build-container.ts'
import { createBuildLog } from './build-log.ts'
import { exportImage, IMAGE_PATH } from './image-export.ts'
import { fetchSource, SOURCE_DIR } from './source.ts'
import { BUILDKIT_CONFIG, GENERATED_DOCKERFILES } from './templates.ts'

const HOME = '/home/user'
type Log = (line: string) => void

/** Construit l'image d'un dépôt. Renvoie sa taille en Mo. */
export async function build(spec: DeploySpec, source: BuildSpec, log: Log, cancelled: AbortSignal): Promise<number> {
  const { limits } = spec
  const guard = new AbortController()
  const signal = AbortSignal.any([cancelled, guard.signal])
  const stop = (reason: string) => guard.abort(new Error(reason))
  const deadline = setTimeout(
    () => stop(`Build arrêté : durée maximale de ${limits.buildTimeoutSec} s atteinte`),
    limits.buildTimeoutSec * 1000,
  )
  let watcher: NodeJS.Timeout | undefined
  try {
    const container = await BuildContainer.start(spec, signal, createBuildLog(limits.buildLogKb, log))
    const checkDisk = createDiskCheck(container, limits, stop)
    watcher = setInterval(checkDisk, 3000)

    await fetchSource(container, source, log)
    await checkDisk()
    signal.throwIfAborted()

    await runBuildkit(container, source, limits, log)
    clearInterval(watcher)
    const sizeMb = await exportImage(container, source.tag, limits.imageMb, signal)
    log(`[nkserv] Image prête : ${sizeMb} Mo`)
    return sizeMb
  } catch (error) {
    throw signal.aborted ? signal.reason : error
  } finally {
    clearTimeout(deadline)
    clearInterval(watcher)
    await BuildContainer.remove(spec.deploymentId)
  }
}

function createDiskCheck(container: BuildContainer, limits: Limits, stop: (reason: string) => void) {
  const maxTotalKb = (limits.sourceMb + limits.imageMb * 3) * 1024
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      const usage = await container.diskUsage(SOURCE_DIR, HOME)
      const sourceKb = usage.get(SOURCE_DIR) ?? 0
      if (sourceKb > limits.sourceMb * 1024) stop(`Build refusé : sources au-delà de ${limits.sourceMb} Mo`)
      else if ((usage.get(HOME) ?? 0) + sourceKb > maxTotalKb) stop('Build arrêté : espace disque du build dépassé')
    } catch {
      // Conteneur déjà arrêté : la cause est signalée par l'étape en cours.
    } finally {
      busy = false
    }
  }
}

async function runBuildkit(container: BuildContainer, source: BuildSpec, limits: Limits, log: Log) {
  const context = `${SOURCE_DIR}/${source.root}`.replace(/\/\.?$/, '')
  const { directory, file } = await prepareDockerfile(container, source, context, log)
  await container.writeFile(`${HOME}/.config/buildkit/buildkitd.toml`, BUILDKIT_CONFIG)
  const code = await container.run(
    [
      'buildctl-daemonless.sh',
      'build',
      '--progress=plain',
      '--frontend=dockerfile.v0',
      `--local=context=${context}`,
      `--local=dockerfile=${directory}`,
      `--opt=filename=${file}`,
      `--output=type=docker,name=${source.tag},dest=${IMAGE_PATH}`,
    ],
    ['BUILDKITD_FLAGS=--oci-worker-no-process-sandbox'],
  )
  if (code === 0) return
  const outOfMemory = code === 137 || (await container.ranOutOfMemory())
  throw new Error(
    outOfMemory ? `Build arrêté : mémoire dépassée (${limits.buildMemoryMb} Mo)` : 'La construction a échoué, voir le journal',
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
): Promise<'dockerfile' | 'node' | 'static'> {
  const exists = async (file: string) => (await container.read(['test', '-f', `${context}/${file}`])).code === 0
  if (await exists(source.dockerfile)) return 'dockerfile'
  if (await exists('package.json')) return 'node'
  if (await exists('index.html')) return 'static'
  throw new Error('Type d’application non reconnu : ajouter un Dockerfile, un package.json ou un index.html')
}
