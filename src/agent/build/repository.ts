// Lecture de quelques fichiers d'un dépôt, dans le même conteneur jetable et fermé que les constructions.
import { randomUUID } from 'node:crypto'
import type { Limits } from '../../shared/types.ts'
import { agentConfig } from '../config.ts'
import { ensureImage } from '../docker/ensure-image.ts'
import { BuildContainer } from './build-container.ts'
import { createBuildLog } from './build-log.ts'
import { fetchSource, SOURCE_DIR } from './source.ts'

const TIMEOUT = 120_000
const MAX_FILES = 50
const MAX_BYTES = 512 * 1024

type Request = { userId: string; url: string; ref: string; token?: string; paths: string[]; limits: Limits }

/** Chaque chemin demandé est un fichier, ou un dossier dont tous les fichiers sont renvoyés. */
export async function readRepository(request: Request): Promise<{ path: string; content: string }[]> {
  // Hors du délai de lecture : le premier téléchargement dépend du réseau du serveur.
  await ensureImage(agentConfig.builderImage, AbortSignal.timeout(agentConfig.pullTimeoutSec * 1000))
  const id = randomUUID()
  const guard = new AbortController()
  const timer = setTimeout(() => guard.abort(new Error('Lecture du dépôt trop longue')), TIMEOUT)
  const stop = (reason: string) => guard.abort(new Error(reason))
  let watcher: NodeJS.Timeout | undefined
  let container: BuildContainer | undefined
  try {
    const started = await BuildContainer.start(
      { ...request, deploymentId: id },
      guard.signal,
      createBuildLog(64, () => {}),
    )
    container = started
    watcher = setInterval(async () => {
      const used = (await started.diskUsage(SOURCE_DIR).catch(() => new Map())).get(SOURCE_DIR) ?? 0
      if (used > request.limits.sourceMb * 1024) stop(`Sources au-delà de ${request.limits.sourceMb} Mo`)
    }, 3000)
    await fetchSource(started, { url: request.url, ref: request.ref, token: request.token }, () => {})
    return await readFiles(started, request.paths)
  } catch (error) {
    throw guard.signal.aborted ? guard.signal.reason : error
  } finally {
    clearTimeout(timer)
    clearInterval(watcher)
    await BuildContainer.remove(id)
    BuildContainer.freeCache(container?.cache)
  }
}

async function readFiles(container: BuildContainer, paths: string[]) {
  const files: { path: string; content: string }[] = []
  let total = 0
  for (const wanted of paths) {
    const { out } = await container.read(['find', `${SOURCE_DIR}/${wanted}`, '-type', 'f'])
    const found = out.split('\n').filter((line) => line.startsWith(`${SOURCE_DIR}/`))
    if (files.length + found.length > MAX_FILES) throw new Error(`Plus de ${MAX_FILES} fichiers à monter : utiliser un volume`)
    for (const file of found) {
      const { out: content } = await container.read(['head', '-c', String(MAX_BYTES + 1), file])
      total += Buffer.byteLength(content)
      if (total > MAX_BYTES) throw new Error('Les fichiers à monter dépassent 512 Ko : utiliser un volume')
      const path = file.slice(SOURCE_DIR.length + 1).replace(/^(\.\/)+/, '')
      if (content.includes('\uFFFD')) throw new Error(`${path} n’est pas un fichier texte : utiliser un volume`)
      files.push({ path, content })
    }
  }
  return files
}
