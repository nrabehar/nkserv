// Description de l'application envoyée à GitHub, et jeton signé qui l'authentifie. Logique pure.
import { createSign } from 'node:crypto'
import { isIP } from 'node:net'
import { isPrivateAddress } from '../../../shared/addresses.ts'

/** GitHub refuse une adresse de webhook qu'il ne peut pas joindre depuis Internet. */
export function reachableFromInternet(address: string): boolean {
  const host = new URL(address).hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) return !isPrivateAddress(host)
  return host.includes('.') && !/\.(localhost|local|internal)$/.test(host)
}

export function appManifest(publicUrl: string, name: string) {
  const webhooks = reachableFromInternet(publicUrl)
  return {
    // GitHub limite les noms à 34 caractères.
    name: name.slice(0, 34),
    url: publicUrl,
    redirect_url: `${publicUrl}/api/git/github/created`,
    callback_urls: [`${publicUrl}/api/git/github/callback`],
    // Publique : chaque utilisateur de la plateforme doit pouvoir l'installer sur son compte.
    public: true,
    request_oauth_on_install: true,
    default_permissions: { contents: 'read', metadata: 'read', pull_requests: 'read', members: 'read' },
    default_events: webhooks ? ['push', 'pull_request'] : [],
    ...(webhooks ? { hook_attributes: { url: `${publicUrl}/hooks/github`, active: true } } : {}),
  }
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** Valable neuf minutes, daté d'une minute en arrière pour tolérer un décalage d'horloge. */
export function appJwt(clientId: string, privateKey: string, now: number): string {
  const seconds = Math.floor(now / 1000)
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: seconds - 60, exp: seconds + 540, iss: clientId })}`
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(privateKey, 'base64url')}`
}
