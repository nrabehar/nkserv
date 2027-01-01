import { Readable } from 'node:stream'
import { APP_CAPABILITIES } from '../../shared/capabilities.ts'
import { type Unit } from '../../shared/types.ts'
import { DockerError, dockerApi, dockerRequest, ignoreMissing, readText, withQuery } from '../docker/client.ts'
import { tar } from '../docker/tar.ts'
import { onLast, sampleContainer } from './metrics.ts'
import { networkName, volumeName } from './names.ts'
import { PROXY_CONTAINER, repairProxyPort } from './proxy.ts'
import { assertNotRestoring } from './restore-lock.ts'
import { appCaps } from './user-caps.ts'

export const listContainers = (serviceId: string, all = true) =>
  dockerApi<any[]>('GET', withQuery('/containers/json', { all, filters: { label: [`nkserv.service=${serviceId}`] } }))

const SECOND = 1e9
const dropsAll = (unit: Unit) => !!unit.capDrop?.includes('ALL')

/** Ce que le fichier Compose resserre. Rien ici ne donne plus que ce qu'a tout autre conteneur. */
const tightened = (unit: Unit) => ({
  // Docker refuse d'écrire des fichiers dans une racine en lecture seule : ceux de la configuration passent avant.
  ReadonlyRootfs: !!unit.readOnly && !unit.files?.length,
  ...(unit.tmpfs?.length
    ? {
        Tmpfs: Object.fromEntries(
          // Compté dans la mémoire du conteneur, donc jamais plus grand qu'elle.
          unit.tmpfs.map(({ path, options }) => [path, ['nosuid', 'nodev', `size=${unit.memoryMb}m`, ...options].join(',')]),
        ),
      }
    : {}),
  ...(unit.shmMb ? { ShmSize: Math.min(unit.shmMb, unit.memoryMb) * 1048576 } : {}),
})

export const containerConfig = (unit: Unit, image: string, network: string, parent: string, labels: Record<string, string>) => ({
  Image: image,
  Cmd: unit.command,
  Entrypoint: unit.entrypoint,
  User: unit.user,
  WorkingDir: unit.workingDir,
  Env: Object.entries(unit.env).map(([name, value]) => `${name}=${value}`),
  Labels: labels,
  Hostname: unit.name,
  ...(unit.healthcheck
    ? {
        Healthcheck: {
          Test: unit.healthcheck.test,
          Interval: unit.healthcheck.intervalSec * SECOND,
          Timeout: unit.healthcheck.timeoutSec * SECOND,
          Retries: unit.healthcheck.retries,
          StartPeriod: unit.healthcheck.startSec * SECOND,
        },
      }
    : {}),
  HostConfig: {
    CgroupParent: parent,
    Memory: unit.memoryMb * 1048576,
    MemorySwap: unit.memoryMb * 1048576,
    NanoCpus: Math.round(unit.cpu * 1e9),
    PidsLimit: Math.min(unit.pids ?? 256, 256),
    CapDrop: dropsAll(unit)
      ? ['ALL']
      : ['NET_RAW', 'MKNOD', 'AUDIT_WRITE', 'SETFCAP', 'SYS_CHROOT', 'SETPCAP', ...(unit.capDrop ?? [])],
    CapAdd: dropsAll(unit) ? (unit.capAdd ?? []).filter((entry) => APP_CAPABILITIES.includes(entry)) : [],
    ...tightened(unit),
    SecurityOpt: ['no-new-privileges'],
    Privileged: false,
    // Relancée avec les autres, une migration peut trouver sa base encore fermée : elle réessaie quelques fois.
    RestartPolicy: unit.once ? { Name: 'on-failure', MaximumRetryCount: 10 } : { Name: 'unless-stopped' },
    NetworkMode: network,
    Init: true,
    LogConfig: { Type: 'local', Config: { 'max-size': '10m', 'max-file': '3' } },
    Mounts: unit.volumes.map((v) => ({ Type: 'volume', Source: volumeName(v.id), Target: v.path })),
  },
  NetworkingConfig: { EndpointsConfig: { [network]: { Aliases: [unit.alias ?? unit.name] } } },
})

/** Pose les fichiers de configuration dans un conteneur encore arrêté. Docker reste enfermé dans la racine du conteneur. */
export async function writeFiles(id: string, files: Unit['files']) {
  if (!files?.length) return
  const headers = { 'content-type': 'application/x-tar' }
  const stream = Readable.from([tar(files)])
  await readText(await dockerRequest('PUT', `/containers/${id}/archive?path=/`, { stream, headers, timeout: 60_000 }))
}

export async function removeContainer(id: string) {
  const sample = await sampleContainer(id).catch(() => null)
  if (sample) onLast([sample]) // dernière mesure avant suppression
  await dockerApi('POST', `/containers/${id}/stop?t=10`).catch(ignoreMissing)
  await dockerApi('DELETE', `/containers/${id}?force=1&v=1`).catch(async (error) => {
    if (!(error instanceof DockerError && error.status === 409 && /already in progress/.test(error.message)))
      return ignoreMissing(error)
    // Un déploiement retire déjà ce conteneur : attendre qu'il ait disparu, ses volumes et son réseau en dépendent.
    await dockerApi('POST', `/containers/${id}/wait?condition=removed`).catch(ignoreMissing)
  })
}

/** Les conteneurs d'une version. Une autre version encore présente ne doit pas repartir sur les mêmes volumes. */
const versionContainers = async (serviceId: string, deploymentId?: string) =>
  (await listContainers(serviceId)).filter((c) => !deploymentId || c.Labels['nkserv.deployment'] === deploymentId)

/** `deploymentId` : la version à démarrer. Un arrêt vaut pour toutes. */
export async function setServiceRunning(params: { serviceId: string; run: boolean; deploymentId?: string }) {
  if (params.run) assertNotRestoring(params.serviceId)
  const containers = await versionContainers(params.serviceId, params.run ? params.deploymentId : undefined)
  for (const container of containers) {
    if (!params.run) {
      const sample = await sampleContainer(container.Id).catch(() => null)
      if (sample) onLast([sample])
    }
    await dockerApi('POST', `/containers/${container.Id}/${params.run ? 'start' : 'stop?t=10'}`).catch(ignoreMissing)
  }
  if (params.run && containers[0]) await appCaps.reapply(containers[0].Labels['nkserv.user'])
}

/** Sans redémarrage : la nouvelle limite vaut tout de suite. */
export async function setMemory(params: { serviceId: string; deploymentId: string; unit: string; memoryMb: number }) {
  const bytes = params.memoryMb * 1048576
  for (const container of await versionContainers(params.serviceId, params.deploymentId))
    if (container.Labels['nkserv.unit'] === params.unit)
      await dockerApi('POST', `/containers/${container.Id}/update`, { Memory: bytes, MemorySwap: bytes })
}

export async function restartService(params: { serviceId: string; deploymentId?: string }) {
  assertNotRestoring(params.serviceId)
  for (const container of await versionContainers(params.serviceId, params.deploymentId))
    await dockerApi('POST', `/containers/${container.Id}/restart?t=10`)
}

export async function removeService(params: { serviceId: string; volumes: string[]; images: string[] }) {
  for (const container of await listContainers(params.serviceId)) await removeContainer(container.Id)
  for (const volume of params.volumes) await dockerApi('DELETE', `/volumes/${volumeName(volume)}`).catch(ignoreMissing)
  for (const image of params.images)
    if (image.startsWith('nkserv/')) await dockerApi('DELETE', `/images/${image}`).catch(() => {})
}

export async function removeNetwork(params: { networkId: string }) {
  // Un environnement jamais déployé n'a pas le proxy sur son réseau. La suppression qui suit signale les vrais problèmes.
  await dockerApi('POST', `/networks/${networkName(params.networkId)}/disconnect`, {
    Container: PROXY_CONTAINER,
    Force: true,
  }).catch(() => {})
  await dockerApi('DELETE', `/networks/${networkName(params.networkId)}`).catch(ignoreMissing)
  await repairProxyPort()
}

/** Trouve le conteneur d'un service : l'étiquette est revérifiée ici, l'identifiant n'est jamais fourni par le client. */
export async function findContainer(serviceId: string, unit?: string): Promise<string> {
  const container = (await listContainers(serviceId, false)).find((x) => !unit || x.Labels['nkserv.unit'] === unit)
  if (!container) throw new Error('Aucun conteneur en marche')
  return container.Id
}
