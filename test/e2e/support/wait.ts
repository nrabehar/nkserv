import { setTimeout as sleep } from 'node:timers/promises'

/** Répète `probe` jusqu'à une valeur vraie. Une erreur compte comme « pas encore ». */
export async function waitFor<T>(
  what: string,
  probe: () => Promise<T | false | undefined | null>,
  timeoutMs = 60_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await probe().catch(() => null)
    if (value) return value
    if (Date.now() > deadline) throw new Error(`délai dépassé : ${what}`)
    await sleep(400)
  }
}
