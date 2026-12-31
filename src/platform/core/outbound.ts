// Adresses fournies par un utilisateur et appelées par la plateforme : jamais vers le réseau interne.
import { lookup } from 'node:dns/promises'
import { config } from './config.ts'
import { isPrivateAddress } from '../../shared/addresses.ts'
import { publicFetch, type PublicRequest } from '../../shared/public-fetch.ts'
import { badRequest, parseString } from './validation.ts'

export async function assertPublicUrl(value: unknown, name: string): Promise<string> {
  const text = parseString(value, name, 1000)
  const url = URL.canParse(text) ? new URL(text) : badRequest(`${name} : adresse invalide`)
  // Les essais locaux acceptent http et les adresses privées.
  if (config.allowPrivateGit) return url.href
  if (url.protocol !== 'https:' || url.username || url.password) badRequest(`${name} : adresse https:// attendue`)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = await lookup(host, { all: true }).catch(() => badRequest(`${name} : serveur introuvable`))
  if (addresses.some((entry) => isPrivateAddress(entry.address))) badRequest(`${name} : adresse interne refusée`)
  return url.href
}

/** Vérifie l'adresse, pour un message clair, puis l'appelle en la contrôlant à nouveau à la connexion. */
export async function fetchPublicUrl(
  value: string,
  name: string,
  init: PublicRequest & { body?: string } = {},
): Promise<Response> {
  const url = await assertPublicUrl(value, name)
  return config.allowPrivateGit ? fetch(url, { ...init, redirect: 'manual' }) : publicFetch(url, init)
}
