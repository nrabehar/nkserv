import http from 'node:http'
import type { Readable } from 'node:stream'

export const socketPath =
  process.env.NKSERV_DOCKER_SOCKET ??
  (process.platform === 'win32' ? '//./pipe/dockerDesktopLinuxEngine' : '/var/run/docker.sock')

/** Docker 28 au minimum, pour choisir la passerelle d'un conteneur relié à plusieurs réseaux. */
export const API_VERSION = '/v1.48'

export class DockerError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type Opts = { body?: unknown; stream?: Readable; headers?: Record<string, string>; signal?: AbortSignal; timeout?: number }

export const queryString = (query: Record<string, string | number | boolean | object | undefined>) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) params.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
  const text = params.toString()
  return text ? '?' + text : ''
}

export const withQuery = (path: string, query: Parameters<typeof queryString>[0] = {}) => path + queryString(query)

export function dockerRequest(method: string, url: string, options: Opts = {}): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const json = options.body === undefined ? undefined : JSON.stringify(options.body)
    const request = http.request({
      socketPath,
      method,
      path: API_VERSION + url,
      signal: options.signal,
      headers: {
        host: 'docker',
        ...(json ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(json) } : {}),
        ...options.headers,
      },
    })
    if (options.timeout) request.setTimeout(options.timeout, () => request.destroy(new Error('Docker ne répond pas')))
    request.on('error', reject)
    request.on('response', async (res) => {
      if ((res.statusCode ?? 500) < 400) return resolve(res)
      const text = await readText(res).catch(() => '')
      let message = text
      try {
        message = JSON.parse(text).message
      } catch {}
      reject(new DockerError(res.statusCode ?? 500, message))
    })
    if (options.stream) {
      options.stream.on('error', (e) => request.destroy(e))
      options.stream.pipe(request)
    } else request.end(json)
  })
}

export async function readText(res: Readable): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of res) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

export async function dockerApi<T = any>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const text = await readText(await dockerRequest(method, url, { body, signal, timeout: 120_000 }))
  return (text ? JSON.parse(text) : undefined) as T
}

export const ignoreMissing = (error: unknown) => {
  if (!(error instanceof DockerError && (error.status === 404 || error.status === 304))) throw error
}
