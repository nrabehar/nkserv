// Sauvegardes PostgreSQL : un fichier par sauvegarde, nommé par identifiant.
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { execInContainer } from '../docker/exec.ts'
import { findContainer } from './containers.ts'
import { backupPath } from './names.ts'

const MB = 1048576
const DUMP = ['pg_dump', '-U', 'postgres', '-Fc', 'app']
// La taille annoncée marque la fin des données : l'entrée du conteneur n'a pas besoin d'être fermée.
const RESTORE = 'head -c "$1" | pg_restore -U postgres -d app --clean --if-exists --single-transaction'

export async function createBackup(params: { serviceId: string; backupId: string; maxMb: number }): Promise<{ sizeMb: number }> {
  const file = backupPath(params.backupId)
  await mkdir(dirname(file), { recursive: true })
  const target = createWriteStream(file, { mode: 0o600 })
  const abort = new AbortController()
  let size = 0
  let errors = ''
  try {
    const { code } = await execInContainer(await findContainer(params.serviceId), DUMP, {
      signal: abort.signal,
      onOut: (chunk, isError) => {
        if (isError) {
          errors = (errors + chunk).slice(-500)
          return
        }
        size += chunk.length
        if (size > params.maxMb * MB) abort.abort(new Error('Sauvegarde arrêtée : quota de disque atteint'))
        else target.write(Buffer.from(chunk))
      },
    })
    await new Promise<void>((resolve, reject) => {
      target.on('error', reject)
      target.end(resolve)
    })
    if (code || !size) throw new Error(`pg_dump a échoué : ${errors}`)
    return { sizeMb: Math.ceil(size / MB) }
  } catch (error) {
    target.destroy()
    await rm(file, { force: true })
    throw error
  }
}

export async function restoreBackup(params: { serviceId: string; backupId: string }) {
  const file = backupPath(params.backupId)
  const { size } = await stat(file)
  const container = await findContainer(params.serviceId)
  const { code, err } = await execInContainer(container, ['sh', '-c', RESTORE, 'sh', String(size)], {
    input: createReadStream(file),
  })
  if (code) throw new Error(`Restauration annulée : ${err.slice(-300)}`)
}

export const removeBackup = (params: { backupId: string }) => rm(backupPath(params.backupId), { force: true })
