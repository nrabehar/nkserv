// Archive d'un volume, faite par un conteneur jetable sans réseau. Le volume n'est jamais exposé au serveur.
import { createReadStream } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { dockerApi, ignoreMissing } from '../docker/client.ts'
import { ensureImage } from '../docker/ensure-image.ts'
import { execInContainer } from '../docker/exec.ts'
import { listContainers } from './containers.ts'
import { backupPath, importPath, volumeName } from './names.ts'
import { whileRestoring } from './restore-lock.ts'
import { saveOutput } from './save-output.ts'
import { ensureVolume } from './volumes.ts'

const MB = 1048576
const IMAGE = 'busybox:stable'
export type VolumeTarget = { serviceId: string; backupId: string; volumeId: string }

async function withHelper<T>(volumeId: string, writable: boolean, use: (container: string) => Promise<T>): Promise<T> {
  await ensureImage(IMAGE)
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

export const backupVolume = (params: VolumeTarget & { maxMb: number }) =>
  withHelper(params.volumeId, false, (container) =>
    saveOutput(container, ['tar', '-czf', '-', '-C', '/volume', '.'], backupPath(params.backupId), params.maxMb),
  )

/** Le service est arrêté le temps de remplacer le contenu, puis relancé. */
export const restoreVolume = (params: VolumeTarget) =>
  whileRestoring(params.serviceId, () => replaceContent({ ...params, file: backupPath(params.backupId) }))

/** Remplit un volume depuis une archive envoyée par morceaux. Le service peut n'avoir encore jamais été déployé. */
export async function importVolume(params: {
  serviceId: string
  userId: string
  volumeId: string
  sizeMb: number
  importId: string
}) {
  const file = importPath(params.importId)
  try {
    await ensureVolume(params.volumeId, params.sizeMb, { 'nkserv.user': params.userId, 'nkserv.service': params.serviceId })
    await whileRestoring(params.serviceId, () => replaceContent({ ...params, file }))
  } finally {
    await rm(file, { force: true })
  }
}

async function replaceContent(params: { serviceId: string; volumeId: string; file: string }) {
  const { file } = params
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
