// Le drapeau « OOMKilled » de Docker s'efface au redémarrage du conteneur, parfois avant la mesure suivante.
import { dockerRequest, withQuery } from '../docker/client.ts'
import { splitLines } from '../docker/streams.ts'

const RETRY_MS = 5000
const last = new Map<string, number>()

/** Le dernier manque de mémoire d'un conteneur, en millisecondes. */
export const lastOom = (containerId: string) => last.get(containerId)

/** Retient chaque manque de mémoire signalé par Docker. Une connexion perdue reprend où elle en était. */
export async function watchOom(signal?: AbortSignal) {
  let since = Date.now()
  while (!signal?.aborted) {
    try {
      const filters = { type: ['container'], event: ['oom', 'destroy'], label: ['nkserv.service'] }
      const stream = await dockerRequest('GET', withQuery('/events', { since: (since / 1000).toFixed(3), filters }), { signal })
      const lines = splitLines((line) => {
        const event = JSON.parse(line) as { Action: string; Actor: { ID: string }; timeNano: number }
        since = Math.floor(event.timeNano / 1e6)
        if (event.Action === 'oom') last.set(event.Actor.ID, since)
        else last.delete(event.Actor.ID)
      })
      for await (const chunk of stream) lines.push(chunk as Buffer)
    } catch (error) {
      if (signal?.aborted) return
      console.error('manques de mémoire :', (error as Error).message)
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
  }
}
