// Identifiants des registres privés : pour le moteur Docker et pour BuildKit. Logique pure.
import type { RegistryAuth } from '../../shared/types.ts'

const HUB = 'docker.io'
/** Nom sous lequel Docker range les identifiants de son registre public. */
const HUB_KEY = 'https://index.docker.io/v1/'

export function registryHost(image: string): string {
  const [first, ...rest] = image.split('/')
  return rest.length && (first!.includes('.') || first!.includes(':') || first === 'localhost') ? first! : HUB
}

/** En-tête X-Registry-Auth, seulement pour le registre de l'image demandée. */
export function authHeader(image: string, registries: RegistryAuth[] = []): Record<string, string> {
  const found = registries.find((entry) => entry.server === registryHost(image))
  if (!found) return {}
  const { server: serveraddress, username, password } = found
  return { 'x-registry-auth': Buffer.from(JSON.stringify({ username, password, serveraddress })).toString('base64url') }
}

export const dockerConfig = (registries: RegistryAuth[]): string =>
  JSON.stringify({
    auths: Object.fromEntries(
      registries.map((entry) => [
        entry.server === HUB ? HUB_KEY : entry.server,
        { auth: Buffer.from(`${entry.username}:${entry.password}`).toString('base64') },
      ]),
    ),
  })
