import { dockerApi, dockerRequest, withQuery } from '../docker/client.ts'
import { splitLines } from '../docker/streams.ts'

export async function pullLimited(
  image: string,
  maxMb: number,
  log: (line: string) => void,
  signal: AbortSignal,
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
    { signal },
  )
  const sizes = new Map<string, number>()
  let failure = ''
  const lines = splitLines((line) => {
    try {
      const message = JSON.parse(line)
      if (message.error) failure = message.error
      if (message.id && message.progressDetail?.total && message.status === 'Downloading')
        sizes.set(message.id, message.progressDetail.total)
    } catch {}
  })
  for await (const chunk of res) {
    lines.push(chunk as Buffer)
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
  return { id: info.Id, mb: sizeMb }
}
