import type { FastifyReply, FastifyRequest } from 'fastify'

export type ApiRequest = { Params: { id: string }; Body: Record<string, any>; Querystring: Record<string, string> }

export function openEventStream(req: FastifyRequest, reply: FastifyReply) {
  reply.hijack()
  const response = reply.raw
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
    'x-content-type-options': 'nosniff',
  })
  const beat = setInterval(() => response.write(': ok\n\n'), 20_000)
  const end = new Promise<void>((ok) =>
    response.on('close', () => {
      clearInterval(beat)
      ok()
    }),
  )
  return {
    line: (line: string) => {
      if (response.writableLength < 1 << 20) response.write(`data: ${JSON.stringify(line)}\n\n`)
    },
    done: () => {
      response.write('event: end\ndata: 1\n\n')
      response.end()
    },
    end,
  }
}
