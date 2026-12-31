import type { BuildSpec } from '../../shared/types.ts'
import { agentConfig } from '../config.ts'
import type { BuildContainer } from './build-container.ts'

export const SOURCE_DIR = '/home/user/src'

/** Récupère un seul commit, en HTTPS, sans redirection, sous-module ni crochet. */
export async function fetchSource(
  container: BuildContainer,
  build: Pick<BuildSpec, 'url' | 'ref' | 'token'>,
  log: (line: string) => void,
) {
  log(`[nkserv] Récupération de ${build.url} (${build.ref})`)
  await container.read(['git', 'init', '-q', SOURCE_DIR])
  const fetch = ['fetch', '--progress', '--depth', '1', '--no-tags', '--no-recurse-submodules', '--', build.url, build.ref]
  if (await container.run(git(...fetch), ['GIT_TERMINAL_PROMPT=0', ...credentials(build.token)]))
    throw new Error('Récupération du dépôt impossible (adresse, branche ou jeton)')
  if (await container.run(git('checkout', '-q', 'FETCH_HEAD'))) throw new Error('Extraction du dépôt impossible')
  const { out } = await container.read(git('log', '-1', '--format=%H%n%an%n%s'))
  const [commit, author, subject] = out.trim().split('\n')
  log(`[nkserv] Commit ${commit}`)
  if (subject) log(`[nkserv] « ${subject.slice(0, 200)} » par ${author}`)
  await container.read(['rm', '-rf', `${SOURCE_DIR}/.git`])
}

function git(...args: string[]): string[] {
  const settings = ['protocol.allow=never', 'protocol.https.allow=always', 'http.followRedirects=false']
  if (agentConfig.allowPrivateGit) settings.push('protocol.http.allow=always')
  return ['git', ...settings.flatMap((setting) => ['-c', setting]), '-C', SOURCE_DIR, ...args]
}

/** Le jeton passe par l'environnement d'une seule commande, jamais par l'adresse ni les arguments. */
function credentials(token?: string): string[] {
  if (!token) return []
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  return ['GIT_CONFIG_COUNT=1', 'GIT_CONFIG_KEY_0=http.extraHeader', `GIT_CONFIG_VALUE_0=Authorization: Basic ${basic}`]
}
