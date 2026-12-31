import { createWriteStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execInContainer } from '../docker/exec.ts'

const MB = 1048576

/**
 * Écrit dans un fichier ce qu'une commande produit dans un conteneur. La lecture suit la vitesse du disque : une grosse
 * base ne s'accumule pas en mémoire. En cas d'échec, y compris un disque plein, le fichier est retiré.
 */
export async function saveOutput(container: string, command: string[], file: string, maxMb: number): Promise<{ sizeMb: number }> {
  await mkdir(dirname(file), { recursive: true })
  let size = 0
  let failure: Error | undefined
  const output = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length
      if (size > maxMb * MB) done(new Error('Sauvegarde arrêtée : quota de disque atteint'))
      else done(null, chunk)
    },
  })
  const saved = pipeline(output, createWriteStream(file, { mode: 0o600 })).catch((error) => {
    failure = error
  })
  try {
    const { code, err } = await execInContainer(container, command, { output })
    output.end()
    await saved
    if (failure) throw failure
    if (code || !size) throw new Error(`La sauvegarde a échoué : ${err.slice(-500)}`)
    return { sizeMb: Math.ceil(size / MB) }
  } catch (error) {
    // La cause d'origine, avant que la fermeture n'en ajoute une autre.
    const cause = failure ?? error
    output.destroy()
    await saved
    await rm(file, { force: true })
    throw cause
  }
}
