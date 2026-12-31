import { setTimeout as sleep } from 'node:timers/promises'

// Une coupure de réseau, pas un refus : image absente, accès interdit ou trop de téléchargements n'y sont pas.
const NETWORK =
  /connection reset|connection refused|i\/o timeout|TLS handshake timeout|unexpected EOF|temporary failure in name resolution|server misbehaving|network is unreachable|no route to host|Client\.Timeout|ECONNRESET|socket hang up|50[234] (Bad Gateway|Service Unavailable|Gateway Time-?out)/i

export const isNetworkFailure = (text: string) => NETWORK.test(text)

const PAUSES_MS = [3000, 8000]

/** Recommence après une coupure de réseau, deux fois au plus. Toute autre erreur sort aussitôt. */
export async function retryNetwork<T>(
  run: () => Promise<T>,
  log: (line: string) => void,
  signal: AbortSignal,
  pauses = PAUSES_MS,
): Promise<T> {
  for (const pause of pauses) {
    try {
      return await run()
    } catch (error) {
      if (signal.aborted || !isNetworkFailure((error as Error).message)) throw error
      log(`[nkserv] Le réseau a coupé le téléchargement : nouvel essai dans ${Math.round(pause / 1000)} s`)
      await sleep(pause, undefined, { signal })
    }
  }
  return run()
}
