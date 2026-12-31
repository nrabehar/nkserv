const LISTENING = '0A'
const isLoopback = (address: string) =>
  address.length === 8 ? address.endsWith('7F') : address === '00000000000000000000000001000000'

/** Lit `/proc/net/tcp` et `/proc/net/tcp6` : les ports ouverts à tous, et ceux que seul le conteneur peut joindre. */
export function listeningPorts(table: string): { open: number[]; local: number[] } {
  const open = new Set<number>()
  const local = new Set<number>()
  for (const line of table.split('\n')) {
    const match = /^\s*\d+: ([0-9A-F]+):([0-9A-F]{4}) \S+ ([0-9A-F]{2}) /i.exec(line)
    if (!match || match[3]!.toUpperCase() !== LISTENING) continue
    const address = match[1]!.toUpperCase()
    // 127.0.0.11 est le DNS de Docker, présent dans chaque conteneur.
    if (address === '0B00007F') continue
    ;(isLoopback(address) ? local : open).add(parseInt(match[2]!, 16))
  }
  return { open: [...open], local: [...local].filter((port) => !open.has(port)) }
}
