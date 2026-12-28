import { type ContainerState, type Sample } from '../../shared/types.ts'
import { dockerApi, withQuery } from '../docker/client.ts'

export let onLast: (samples: Sample[]) => void = () => {}

export const setLastSample = (callback: typeof onLast) => {
  onLast = callback
}

export async function sampleContainer(id: string, labels?: Record<string, string>): Promise<Sample> {
  const stats = await dockerApi('GET', `/containers/${id}/stats?stream=false&one-shot=true`)
  const containerLabels = labels ?? (await dockerApi('GET', `/containers/${id}/json`)).Config.Labels
  return {
    containerId: id,
    serviceId: containerLabels['nkserv.service'],
    cpuUsec: Math.round((stats.cpu_stats?.cpu_usage?.total_usage ?? 0) / 1000),
    txBytes: Object.values(stats.networks ?? {}).reduce((a: number, n: any) => a + n.tx_bytes, 0),
    memoryBytes: stats.memory_stats?.usage ?? 0,
    memoryMb: Number(containerLabels['nkserv.memory']),
    at: Date.now(),
  }
}

export async function collectMetrics(): Promise<{ samples: Sample[]; containers: ContainerState[] }> {
  const list = await dockerApi<any[]>('GET', withQuery('/containers/json', { all: true, filters: { label: ['nkserv.service'] } }))
  const samples: Sample[] = []
  const containers: ContainerState[] = []
  await Promise.all(
    list.map(async (container) => {
      const info = await dockerApi('GET', `/containers/${container.Id}/json`).catch(() => null)
      if (!info) return
      containers.push({
        id: container.Id,
        serviceId: container.Labels['nkserv.service'],
        deploymentId: container.Labels['nkserv.deployment'],
        unit: container.Labels['nkserv.unit'],
        state: info.State.Status,
        oomKilled: info.State.OOMKilled,
        exitCode: info.State.ExitCode,
        restarts: info.RestartCount,
      })
      if (info.State.Running) {
        const sample = await sampleContainer(container.Id, container.Labels).catch(() => null)
        if (sample) samples.push(sample)
      }
    }),
  )
  return { samples, containers }
}
