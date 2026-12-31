import http from 'node:http'
import type { Duplex, Readable, Writable } from 'node:stream'
import { dockerApi, DockerError, readText, socketPath, API_VERSION } from './client.ts'
import { demuxStream } from './streams.ts'

export type ExecOpts = {
  user?: string
  env?: string[]
  workdir?: string
  tty?: boolean
  stdin?: boolean
  size?: [number, number]
  signal?: AbortSignal
}

export async function openExec(
  container: string,
  cmd: string[],
  options: ExecOpts = {},
): Promise<{ id: string; socket: Duplex; head: Buffer }> {
  const { Id } = await dockerApi(
    'POST',
    `/containers/${container}/exec`,
    {
      AttachStdout: true,
      AttachStderr: true,
      AttachStdin: !!options.stdin,
      Tty: !!options.tty,
      Cmd: cmd,
      Env: options.env,
      User: options.user,
      WorkingDir: options.workdir,
      ...(options.size ? { ConsoleSize: options.size } : {}),
    },
    options.signal,
  )
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ Detach: false, Tty: !!options.tty })
    const request = http.request({
      socketPath,
      method: 'POST',
      path: `${API_VERSION}/exec/${Id}/start`,
      headers: {
        host: 'docker',
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        connection: 'Upgrade',
        upgrade: 'tcp',
      },
    })
    request.on('upgrade', (_res, socket, head) => resolve({ id: Id, socket, head }))
    request.on('response', async (res) =>
      reject(new DockerError(res.statusCode ?? 500, await readText(res).catch(() => 'exec refusé'))),
    )
    request.on('error', reject)
    request.end(body)
  })
}

export async function execInContainer(
  container: string,
  cmd: string[],
  options: ExecOpts & { input?: Readable; output?: Writable; onOut?: (chunk: Buffer, err: boolean) => void } = {},
): Promise<{ code: number; out: string; err: string }> {
  options.signal?.throwIfAborted()
  const { id, socket, head } = await openExec(container, cmd, { ...options, stdin: !!options.input })
  let out = ''
  let err = ''
  const feed = demuxStream((chunk, isError) => {
    if (options.output && !isError) {
      // Docker attend que la destination suive, au lieu de tout garder en mémoire.
      if (!options.output.write(Buffer.from(chunk)) && !socket.isPaused()) {
        socket.pause()
        options.output.once('drain', () => socket.resume())
      }
    } else if (options.onOut) options.onOut(chunk, isError)
    else if (isError) {
      if (err.length < 65536) err += chunk
    } else if (out.length < 1 << 20) out += chunk
  })
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      socket.destroy()
      reject(options.signal!.reason)
    }
    options.signal?.addEventListener('abort', abort, { once: true })
    const end = () => {
      options.signal?.removeEventListener('abort', abort)
      resolve()
    }
    socket.on('data', feed)
    socket.on('end', end)
    socket.on('close', end)
    socket.on('error', reject)
    const refuse = (error: Error) => {
      socket.destroy()
      reject(error)
    }
    // La destination a pu échouer avant même que la commande démarre.
    if (options.output?.destroyed) return refuse(options.output.errored ?? new Error('Destination fermée'))
    options.output?.on('error', refuse)
    if (head.length) feed(head)
    if (options.input) {
      options.input.on('error', (e) => socket.destroy(e))
      // Le flux reste ouvert : le fermer couperait aussi la réponse sur un tube Windows.
      options.input.pipe(socket, { end: false })
    }
  })
  const { ExitCode } = await dockerApi('GET', `/exec/${id}/json`)
  return { code: ExitCode ?? -1, out, err }
}
