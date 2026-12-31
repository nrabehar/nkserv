// Appel d'une adresse fournie par un utilisateur. L'adresse IP est contrôlée au moment de la connexion : vérifier le nom
// avant puis appeler `fetch` laisserait un DNS malveillant répondre autre chose la seconde fois.
import { lookup, type LookupAddress, type LookupOptions } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import { Readable } from 'node:stream'
import { isPrivateAddress } from './addresses.ts'

export type PublicRequest = {
  method?: string
  headers?: Record<string, string>
  body?: string | Readable
  signal?: AbortSignal
}
type Refuse = (ip: string) => boolean
type Done = (error: Error | null, address: string | LookupAddress[], family?: number) => void

const refused = () => new Error('Adresse interne refusée')

const guardedLookup = (refuse: Refuse) => (host: string, options: LookupOptions, done: Done) =>
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error, [])
    if (!addresses.length || addresses.some((entry) => refuse(entry.address))) return done(refused(), [])
    if (options.all) done(null, addresses)
    else done(null, addresses[0]!.address, addresses[0]!.family)
  })

/** Les redirections ne sont jamais suivies. */
export function guardedFetch(address: string, init: PublicRequest = {}, refuse: Refuse = isPrivateAddress): Promise<Response> {
  const url = new URL(address)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  return new Promise((resolve, reject) => {
    // Une adresse IP écrite telle quelle ne passe pas par la résolution de nom.
    if (isIP(host) && refuse(host)) return reject(refused())
    const { request } = url.protocol === 'https:' ? https : http
    const { method = 'GET', headers, body, signal } = init
    const call = request(url, { method, headers, signal, agent: false, lookup: guardedLookup(refuse) }, (response) => {
      const status = response.statusCode ?? 502
      const answer = new Headers()
      for (const [name, values] of Object.entries(response.headersDistinct))
        for (const value of values ?? []) answer.append(name, value)
      const empty = [204, 205, 304].includes(status)
      if (empty) response.resume()
      resolve(new Response(empty ? null : (Readable.toWeb(response) as ReadableStream), { status, headers: answer }))
    })
    call.on('error', reject)
    if (body instanceof Readable) {
      body.on('error', (error) => call.destroy(error))
      call.on('close', () => body.destroy())
      body.pipe(call)
    } else call.end(body)
  })
}

export const publicFetch = async (address: string, init?: PublicRequest): Promise<Response> => {
  if (new URL(address).protocol !== 'https:') throw new Error('Adresse https:// attendue')
  return guardedFetch(address, init)
}
