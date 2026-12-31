import { lookup } from 'node:dns/promises'
import { isPrivateAddress } from '../../../shared/addresses.ts'
import { badRequest, parseString } from '../../core/validation.ts'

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
