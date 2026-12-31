import type { RegistryAuth } from '../../shared/types.ts'
import { retryNetwork } from '../network-retry.ts'
import { authHeader } from './registry.ts'
import { dockerApi, dockerRequest, withQuery } from '../docker/client.ts'
import { splitLines } from '../docker/streams.ts'

type Args = [image: string, maxMb: number, log: (line: string) => void, signal: AbortSignal, registries?: RegistryAuth[]]

export const pullLimited = (...args: Args) => retryNetwork(() => pullOnce(...args), args[2], args[3])

async function pullOnce(
  image: string,
  maxMb: number,
  log: (line: string) => void,
  signal: AbortSignal,
  registries?: RegistryAuth[],
): Promise<{ id: string; mb: number }> {
  log(`[nkserv] Téléchargement de ${image}`)
  const [name, digest] = image.split('@')
  const colon = name!.lastIndexOf(':') > name!.lastIndexOf('/') ? name!.lastIndexOf(':') : -1
  const res = await dockerRequest(
    'POST',
    withQuery('/images/create', {
      fromImage: colon > 0 ? name!.slice(0, colon) : name!,
      tag: digest ?? (colon > 0 ? name!.slice(colon + 1) : 'latest'),
    }),
    { signal, headers: authHeader(image, registries) },
  )
  const sizes = new Map<string, number>()
  const received = new Map<string, number>()
  const started = Date.now()
  let reported = started
  let failure = ''
  const mega = (values: Map<string, number>) => Math.round([...values.values()].reduce((a, b) => a + b, 0) / 1048576)
  const lines = splitLines((line) => {
    try {
      const message = JSON.parse(line)
      if (message.error) failure = message.error
      if (message.id && message.progressDetail?.total && message.status === 'Downloading') {
        sizes.set(message.id, message.progressDetail.total)
        received.set(message.id, message.progressDetail.current ?? 0)
      }
      if (message.status === 'Download complete' && sizes.has(message.id)) received.set(message.id, sizes.get(message.id)!)
    } catch {}
  })
  for await (const chunk of res) {
    lines.push(chunk as Buffer)
    // Un point toutes les 3 secondes : assez pour voir que ça avance, sans noyer le journal.
    if (sizes.size && Date.now() - reported > 3000) {
      reported = Date.now()
      log(`[nkserv] ${mega(received)} Mo reçus sur ${mega(sizes)} Mo`)
    }
    if ([...sizes.values()].reduce((a, b) => a + b, 0) > maxMb * 1048576) {
      res.destroy()
      throw new Error(`Image refusée : plus de ${maxMb} Mo`)
    }
  }
  lines.end()
  if (failure) throw new Error(`Téléchargement impossible : ${failure.slice(0, 300)}`)
  const info = await dockerApi('GET', `/images/${image}/json`)
  const sizeMb = Math.ceil(info.Size / 1048576)
  if (sizeMb > maxMb) throw new Error(`Image de ${sizeMb} Mo : maximum ${maxMb} Mo`)
  log(`[nkserv] Image prête ✓ ${sizeMb} Mo en ${Math.round((Date.now() - started) / 1000)} s`)
  return { id: info.Id, mb: sizeMb }
}
