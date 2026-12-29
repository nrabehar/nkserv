import { type Unit } from '../../shared/types.ts'
import { dockerApi, ignoreMissing, withQuery } from '../docker/client.ts'
import { onLast, sampleContainer } from './metrics.ts'
import { networkName, volumeName } from './names.ts'
import { PROXY_CONTAINER, repairProxyPort } from './proxy.ts'

export const listContainers = (serviceId: string, all = true) =>
  dockerApi<any[]>('GET', withQuery('/containers/json', { all, filters: { label: [`nkserv.service=${serviceId}`] } }))

export const containerConfig = (unit: Unit, image: string, network: string, parent: string, labels: Record<string, string>) => ({
  Image: image,
  Cmd: unit.command,
  Entrypoint: unit.entrypoint,
  Env: Object.entries(unit.env).map(([name, value]) => `${name}=${value}`),
  Labels: labels,
  Hostname: unit.name,
  HostConfig: {
    CgroupParent: parent,
    Memory: unit.memoryMb * 1048576,
    MemorySwap: unit.memoryMb * 1048576,
    NanoCpus: Math.round(unit.cpu * 1e9),
    PidsLimit: 256,
    CapDrop: ['NET_RAW', 'MKNOD', 'AUDIT_WRITE', 'SETFCAP', 'SYS_CHROOT', 'SETPCAP'],
    SecurityOpt: ['no-new-privileges'],
    Privileged: false,
    RestartPolicy: { Name: 'unless-stopped' },
    NetworkMode: network,
    Init: true,
    LogConfig: { Type: 'local', Config: { 'max-size': '10m', 'max-file': '3' } },
    Mounts: unit.volumes.map((v) => ({ Type: 'volume', Source: volumeName(v.id), Target: v.path })),
  },
  NetworkingConfig: { EndpointsConfig: { [network]: { Aliases: [unit.alias ?? unit.name] } } },
})

export async function removeContainer(id: string) {
  const sample = await sampleContainer(id).catch(() => null)
  if (sample) onLast([sample]) // dernière mesure avant suppression
  await dockerApi('POST', `/containers/${id}/stop?t=10`).catch(ignoreMissing)
  await dockerApi('DELETE', `/containers/${id}?force=1&v=1`).catch(ignoreMissing)
}

export async function setServiceRunning(params: { serviceId: string; run: boolean }) {
  for (const container of await listContainers(params.serviceId)) {
    if (!params.run) {
      const sample = await sampleContainer(container.Id).catch(() => null)
      if (sample) onLast([sample])
    }
    await dockerApi('POST', `/containers/${container.Id}/${params.run ? 'start' : 'stop?t=10'}`).catch(ignoreMissing)
  }
}

export async function restartService(params: { serviceId: string }) {
  for (const container of await listContainers(params.serviceId))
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
