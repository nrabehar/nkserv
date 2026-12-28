import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { badRequest, parseString } from '../../core/validation.ts'

export const blocked = new BlockList()

for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(network, prefix, 'ipv4')

export function isPrivateAddress(ip: string): boolean {
  const mappedV4 = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1] ?? (isIP(ip) === 4 ? ip : null)
  if (mappedV4) return blocked.check(mappedV4, 'ipv4')
  return !/^[23]/.test(ip) || /^2002:|^2001:0{0,4}:|^64:ff9b/i.test(ip) // seules les adresses IPv6 publiques commencent par 2 ou 3
}

export function parseGitUrl(value: unknown): string {
  const text = parseString(value, 'Dépôt', 500)
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return badRequest('Dépôt : adresse invalide')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    badRequest('Dépôt : adresse https:// sans identifiants attendue')
  return url.href
}

/** Refuse les dépôts qui pointent vers le réseau interne. */
export async function assertPublicGitUrl(url: string): Promise<void> {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '')
  const ips = await lookup(host, { all: true }).catch(() => badRequest('Dépôt : nom de serveur introuvable'))
  if (ips.some((i) => isPrivateAddress(i.address))) badRequest('Dépôt : adresse interne refusée')
}
