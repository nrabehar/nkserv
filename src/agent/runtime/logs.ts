import { dockerRequest, withQuery } from '../docker/client.ts'
import { demuxStream, splitLines } from '../docker/streams.ts'
import { listContainers } from './containers.ts'

export async function tailLogs(id: string, count: number, log: (line: string) => void) {
  const lines = splitLines(log)
  const demux = demuxStream((b) => lines.push(b))
  for await (const chunk of await dockerRequest(
    'GET',
    withQuery(`/containers/${id}/logs`, { stdout: true, stderr: true, tail: count }),
  ))
    demux(chunk as Buffer)
  lines.end()
}

export type LogQuery = { serviceId: string; unit?: string; tail?: number; since?: number }

export async function followLogs(params: LogQuery, emit: (line: string) => void, signal: AbortSignal) {
  const all = (await listContainers(params.serviceId))
    .filter((container) => !params.unit || container.Labels['nkserv.unit'] === params.unit)
    .sort((a, b) => a.Created - b.Created)
  await Promise.all(
    all.map(async (container) => {
      const lines = splitLines((s) => emit(all.length > 1 ? `${container.Labels['nkserv.unit']} | ${s}` : s))
      const demux = demuxStream((b) => lines.push(b))
      const res = await dockerRequest(
        'GET',
        withQuery(`/containers/${container.Id}/logs`, {
          stdout: true,
          stderr: true,
          follow: true,
          tail: params.tail ?? 200,
          since: params.since,
        }),
        { signal },
      )
      try {
        for await (const chunk of res) demux(chunk as Buffer)
      } catch (error) {
        if (!signal.aborted) throw error
      }
    }),
  )
}
