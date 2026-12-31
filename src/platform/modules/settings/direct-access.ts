import { isPrivateAddress } from '../../../shared/addresses.ts'

/** Agents, proxy et webhooks gardent leurs chemins : chacun a son propre contrôle. */
const OPEN = /^\/(agent|internal|health|hooks)\b/

/**
 * L'accès par adresse IP est fermé : l'interface ne se sert qu'à travers Traefik. L'en-tête Host se falsifie, pas
 * l'origine de la connexion : Traefik est un conteneur voisin, un visiteur venu d'internet a une adresse publique.
 */
export const isDirectAccess = (request: { url: string; host?: string; remote?: string }, domain: string) =>
  !OPEN.test(request.url) && (request.host !== domain || !request.remote || !isPrivateAddress(request.remote))
