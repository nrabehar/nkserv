import { publicFetch } from '../../../shared/public-fetch.ts'
import { badRequest } from '../../core/validation.ts'
import { assertPublicGitUrl } from './git-url.ts'
import { parseRefAdvertisement, type RemoteBranches } from './ref-advertisement.ts'

const MAX_BYTES = 2 << 20
const TIMEOUT_MS = 8000

/** Interroge un dépôt sans le télécharger, pour proposer ses branches. */
export const listRemoteBranches = async (
  url: string,
  token: string | undefined,
  allowPrivate: boolean,
): Promise<RemoteBranches> => parseRefAdvertisement(await readRefs(url, token, allowPrivate))

/** Références annoncées par le dépôt : branches et étiquettes. */
export async function readRefs(
  url: string,
  token: string | undefined,
  allowPrivate: boolean,
  /** Adresse réglée par l'administrateur du serveur, qui peut désigner une forge interne. */
  configured = false,
): Promise<Buffer> {
  const headers: Record<string, string> = { 'user-agent': 'git/nkserv' }
  if (token) headers.authorization = `Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`
  let target = `${url.replace(/\/$/, '')}/info/refs?service=git-upload-pack`
  // Une seule redirection, contrôlée : GitLab en fait une quand l'adresse n'a pas « .git ».
  for (let attempt = 0; attempt < 2; attempt++) {
    // En développement, seul le dépôt de test de la machine hôte échappe au contrôle.
    const trusted = configured || (allowPrivate && new URL(target).hostname === 'host.docker.internal')
    if (!trusted) await assertPublicGitUrl(target)
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    const response = await (
      trusted ? fetch(target, { headers, redirect: 'manual', signal }) : publicFetch(target, { headers, signal })
    ).catch(() => badRequest('Dépôt injoignable'))
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, target)
      // Le jeton ne suit pas vers un autre serveur.
      if (next.host !== new URL(target).host || next.protocol !== new URL(target).protocol) delete headers.authorization
      if (!allowPrivate && next.protocol !== 'https:') break
      // Une forge réglée par l'administrateur ne renvoie pas ailleurs.
      if (configured && next.host !== new URL(url).host) break
      target = next.href
      continue
    }
    if (response.status === 401 || response.status === 403 || response.status === 404)
      badRequest(token ? 'Jeton refusé par le dépôt' : 'Dépôt privé : un jeton est nécessaire')
    if (!response.ok) badRequest('Ce serveur ne répond pas comme un dépôt Git')
    return readLimited(response)
  }
  return badRequest('Dépôt : redirection refusée')
}

async function readLimited(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > MAX_BYTES) badRequest('Dépôt : trop de références à lire')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
