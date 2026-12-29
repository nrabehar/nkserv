import { diskBytes } from './metrics.ts'
// Lecture de ce qui tourne sur le serveur : conteneurs, requêtes reçues et place occupée.
import { dockerApi, dockerRequest, ignoreMissing, withQuery } from '../docker/client.ts'
import { demuxStream, splitLines } from '../docker/streams.ts'
import { PROXY_CONTAINER } from './proxy.ts'

/** Sans `serviceIds`, tous les conteneurs de la plateforme : réservé à l'administrateur. */
export async function listInventory({ serviceIds }: { serviceIds?: string[] }) {
  const wanted = serviceIds && new Set(serviceIds)
  const list = await dockerApi<any[]>('GET', withQuery('/containers/json', { all: true, filters: { label: ['nkserv.service'] } }))
  const mine = list.filter((container) => !wanted || wanted.has(container.Labels['nkserv.service']))
  return Promise.all(
    mine.map(async (container) => {
      const info = await dockerApi('GET', `/containers/${container.Id}/json`).catch(() => null)
      const stats = info?.State.Running
        ? await dockerApi('GET', `/containers/${container.Id}/stats?stream=false&one-shot=true`).catch(() => null)
        : null
      const networks: any[] = Object.values(stats?.networks ?? {})
      return {
        id: container.Id as string,
        serviceId: container.Labels['nkserv.service'] as string,
        unit: container.Labels['nkserv.unit'] as string,
        image: container.Image as string,
        state: (info?.State.Status ?? container.State) as string,
        health: (info?.State.Health?.Status ?? null) as string | null,
        startedAt: info?.State.Running ? (info.State.StartedAt as string) : null,
        restarts: (info?.RestartCount ?? 0) as number,
        memoryBytes: (stats?.memory_stats?.usage ?? 0) as number,
        received: networks.reduce((sum, n) => sum + n.rx_bytes, 0) as number,
        sent: networks.reduce((sum, n) => sum + n.tx_bytes, 0) as number,
        read: diskBytes(stats, 'read'),
        written: diskBytes(stats, 'write'),
      }
    }),
  )
}

export type AccessEntry = {
  at: string
  method: string
  host: string
  path: string
  status: number
  ms: number
  client: string
}

/** Les dernières requêtes reçues par le proxy pour ces adresses. La chaîne de requête est retirée. */
export async function accessLog({ hosts, limit }: { hosts: string[]; limit: number }): Promise<AccessEntry[]> {
  const wanted = new Set(hosts)
  const found: AccessEntry[] = []
  const lines = splitLines((line) => {
    if (!line.startsWith('{')) return
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      return
    }
    const host = String(entry.RequestHost ?? '').toLowerCase()
    if (!entry.RequestMethod || !wanted.has(host)) return
    found.push({
      at: entry.StartUTC ?? entry.time,
      method: entry.RequestMethod,
      host,
      path: String(entry.RequestPath ?? '')
        .split('?')[0]!
        .slice(0, 200),
      status: entry.DownstreamStatus ?? 0,
      ms: Math.round((entry.Duration ?? 0) / 1e6),
      client: entry.ClientHost ?? '',
    })
    if (found.length > limit) found.shift()
  })
  const demux = demuxStream((chunk) => lines.push(chunk))
  const url = withQuery(`/containers/${PROXY_CONTAINER}/logs`, { stdout: true, stderr: false, tail: 20000 })
  for await (const chunk of await dockerRequest('GET', url)) demux(chunk as Buffer)
  lines.end()
  return found.toReversed()
}

export async function diskUsage() {
  const usage = await dockerApi('GET', '/system/df')
  const sum = (items: any[] | null, size: (item: any) => number) =>
    (items ?? []).reduce((all, item) => all + Math.max(size(item), 0), 0)
  return {
    images: usage.LayersSize ?? 0,
    unusedImages: sum(
      usage.Images?.filter((image: any) => !image.Containers),
      (image) => image.Size - image.SharedSize,
    ),
    containers: sum(usage.Containers, (container) => container.SizeRw ?? 0),
    volumes: sum(usage.Volumes, (volume) => volume.UsageData?.Size ?? 0),
  }
}

/** Retire les couches d'images que plus rien ne désigne. Les versions conservées gardent leur nom, donc restent. */
export async function cleanup() {
  const result = await dockerApi('POST', withQuery('/images/prune', { filters: { dangling: ['true'] } }))
  return { reclaimed: (result?.SpaceReclaimed ?? 0) as number }
}

export async function restartProxy() {
  await dockerApi('POST', `/containers/${PROXY_CONTAINER}/restart?t=5`).catch(ignoreMissing)
}
