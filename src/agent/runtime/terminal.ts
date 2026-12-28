import { dockerApi, withQuery } from '../docker/client.ts'
import { openExec } from '../docker/exec.ts'
import type { Stream } from '../handlers.ts'
import { findContainer } from './containers.ts'

const SHELL = ['/bin/sh', '-c', 'command -v bash >/dev/null && exec bash || exec sh']
type Params = { serviceId: string; unit?: string; cols: number; rows: number }

export async function openTerminal(
  params: Params,
  onData: (base64: string) => void,
): Promise<{ stream: Stream; closed: Promise<void> }> {
  const container = await findContainer(params.serviceId, params.unit)
  const { id, socket, head } = await openExec(container, SHELL, {
    tty: true,
    stdin: true,
    env: ['TERM=xterm-256color'],
    size: [params.rows, params.cols],
  })
  const output = (chunk: Buffer) => onData(chunk.toString('base64'))
  if (head.length) output(head)
  socket.on('data', output)

  const closed = new Promise<void>((resolve) => {
    for (const event of ['close', 'end', 'error']) socket.on(event, () => resolve())
  }).finally(() => socket.destroy())

  const resize = (cols: number, rows: number) =>
    dockerApi('POST', withQuery(`/exec/${id}/resize`, { h: Number(rows), w: Number(cols) })).catch(() => {})
  return {
    closed,
    stream: {
      stop: () => socket.destroy(),
      input: ({ data, cols, rows }) => {
        if (data !== undefined) socket.write(Buffer.from(data, 'base64'))
        if (cols && rows) void resize(cols, rows)
      },
    },
  }
}
