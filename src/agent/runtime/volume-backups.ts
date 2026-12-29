// Archive d'un volume, faite par un conteneur jetable sans réseau. Le volume n'est jamais exposé au serveur.
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { dockerApi, dockerRequest, ignoreMissing, readText, withQuery } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'
import { listContainers } from './containers.ts'
import { backupPath, volumeName } from './names.ts'

const MB = 1048576
const IMAGE = 'busybox:stable'
export type VolumeTarget = { serviceId: string; backupId: string; volumeId: string }

async function withHelper<T>(volumeId: string, writable: boolean, use: (container: string) => Promise<T>): Promise<T> {
  await dockerApi('GET', `/images/${IMAGE}/json`).catch(async () => {
    await readText(await dockerRequest('POST', withQuery('/images/create', { fromImage: 'busybox', tag: 'stable' })))
  })
  const { Id } = await dockerApi('POST', '/containers/create', {
    Image: IMAGE,
    Cmd: ['sleep', '3600'],
    Labels: { 'nkserv.helper': volumeId },
    HostConfig: {
      NetworkMode: 'none',
      Memory: 256 * MB,
      PidsLimit: 64,
      Mounts: [{ Type: 'volume', Source: volumeName(volumeId), Target: '/volume', ReadOnly: !writable }],
    },
  })
  try {
    await dockerApi('POST', `/containers/${Id}/start`)
    return await use(Id)
  } finally {
    await dockerApi('DELETE', `/containers/${Id}?force=1&v=1`).catch(ignoreMissing)
  }
}

export async function backupVolume(params: VolumeTarget & { maxMb: number }): Promise<{ sizeMb: number }> {
  const file = backupPath(params.backupId)
  await mkdir(dirname(file), { recursive: true })
  const target = createWriteStream(file, { mode: 0o600 })
  const abort = new AbortController()
  let size = 0
  let errors = ''
  try {
    const { code } = await withHelper(params.volumeId, false, (container) =>
      execInContainer(container, ['tar', '-czf', '-', '-C', '/volume', '.'], {
        signal: abort.signal,
        onOut: (chunk, isError) => {
          if (isError) return void (errors = (errors + chunk).slice(-500))
          size += chunk.length
          if (size > params.maxMb * MB) abort.abort(new Error('Sauvegarde arrêtée : quota de disque atteint'))
          else target.write(Buffer.from(chunk))
        },
      }),
    )
    await new Promise<void>((resolve, reject) => {
      target.on('error', reject)
      target.end(resolve)
    })
    if (code || !size) throw new Error(`La sauvegarde a échoué : ${errors}`)
    return { sizeMb: Math.ceil(size / MB) }
  } catch (error) {
    target.destroy()
    await rm(file, { force: true })
    throw error
  }
}

/** Le service est arrêté le temps de remplacer le contenu, puis relancé. */
export async function restoreVolume(params: VolumeTarget) {
  const file = backupPath(params.backupId)
  const { size } = await stat(file)
  const running = await listContainers(params.serviceId, false)
  for (const container of running) await dockerApi('POST', `/containers/${container.Id}/stop?t=20`).catch(ignoreMissing)
  try {
    await withHelper(params.volumeId, true, async (container) => {
      // L'archive est lue en entier avant d'effacer : un fichier abîmé ne détruit rien.
      const check = await execInContainer(container, ['sh', '-c', 'head -c "$1" | tar -tzf - >/dev/null', 'sh', String(size)], {
        input: createReadStream(file),
      })
      if (check.code) throw new Error(`Archive illisible : ${check.err.slice(-300)}`)
      const script = 'find /volume -mindepth 1 -delete && head -c "$1" | tar -xzpf - -C /volume'
      const { code, err } = await execInContainer(container, ['sh', '-c', script, 'sh', String(size)], {
        input: createReadStream(file),
      })
      if (code) throw new Error(`Restauration interrompue : ${err.slice(-300)}`)
    })
  } finally {
    for (const container of running) await dockerApi('POST', `/containers/${container.Id}/start`).catch(ignoreMissing)
  }
}
