import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { dockerRequest, readText } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import type { BuildContainer } from './build-container.ts'
import { checkImageArchive, readTarJson } from './image-archive.ts'

export const IMAGE_PATH = '/home/user/image.tar'
const MB = 1048576

/** Contrôle la taille et le contenu de l'image construite, puis la charge dans Docker. Renvoie sa taille en Mo. */
export async function exportImage(container: BuildContainer, tag: string, maxMb: number, signal: AbortSignal): Promise<number> {
  const bytes = Number((await container.read(['stat', '-c', '%s', IMAGE_PATH])).out)
  if (!(bytes > 0)) throw new Error('Image construite introuvable')
  const sizeMb = Math.ceil(bytes / MB)
  if (bytes > maxMb * MB) throw new Error(`Image de ${sizeMb} Mo : maximum ${maxMb} Mo`)

  const file = join('data', 'tmp', `${container.name}.tar`)
  await mkdir(dirname(file), { recursive: true })
  try {
    await copyOut(container, file, bytes, signal)
    checkImageArchive(await readTarJson(file, ['manifest.json', 'index.json']), tag)
    const headers = { 'content-type': 'application/x-tar' }
    const response = await dockerRequest('POST', '/images/load?quiet=1', { stream: createReadStream(file), headers, signal })
    if (/"error"/.test(await readText(response))) throw new Error('Chargement de l’image refusé par Docker')
  } finally {
    await rm(file, { force: true })
  }
  return sizeMb
}

/** Copie bornée à la taille annoncée : le fichier peut encore changer dans le conteneur. */
async function copyOut(container: BuildContainer, file: string, bytes: number, signal: AbortSignal) {
  const target = createWriteStream(file)
  let received = 0
  const { code } = await execInContainer(container.name, ['head', '-c', String(bytes), IMAGE_PATH], {
    signal,
    onOut: (chunk, isError) => {
      if (isError) return
      received += chunk.length
      if (received <= bytes) target.write(Buffer.from(chunk))
    },
  })
  await new Promise<void>((resolve, reject) => {
    target.on('error', reject)
    target.end(resolve)
  })
  if (code || received !== bytes) throw new Error('Copie de l’image incomplète')
}
