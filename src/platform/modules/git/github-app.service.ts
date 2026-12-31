// L'application GitHub de la plateforme : ses clés, ses jetons d'installation et les comptes de chacun.
import { config } from '../../core/config.ts'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { appJwt } from './github-manifest.ts'

type Secrets = { clientSecret: string; privateKey: string; webhookSecret: string | null }
export type GithubApp = Secrets & { slug: string; name: string; htmlUrl: string; clientId: string; webhooks: boolean }

const webUrl = () => config.github.url
const apiUrl = () => (webUrl() === 'https://github.com' ? 'https://api.github.com' : `${webUrl()}/api/v3`)

async function github(path: string, { token, body, method }: { token?: string; body?: object; method?: string } = {}) {
  const response = await fetch(apiUrl() + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    signal: AbortSignal.timeout(10_000),
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'nkserv',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => badRequest('GitHub injoignable'))
  if (!response.ok) badRequest(`GitHub a répondu ${response.status}`)
  return response.json() as Promise<any>
}

export async function githubApp(): Promise<GithubApp | null> {
  const row = await queryOne("SELECT value FROM settings WHERE key = 'github_app'")
  if (!row) return null
  const { sealed, ...rest } = row.value
  return { ...rest, ...JSON.parse(decrypt(sealed)) }
}

/** Les clés propres à une connexion reprise d'ailleurs. */
export type OwnApp = { clientId: string; clientSecret: string; privateKey: string; webhookSecret: string | null }
export const readOwnApp = (sealed: string | null | undefined): OwnApp | undefined =>
  sealed ? JSON.parse(decrypt(sealed)) : undefined

async function requireApp(): Promise<GithubApp> {
  return (await githubApp()) ?? badRequest('L’application GitHub n’est pas encore créée')
}

/** Échange le code rendu par GitHub contre les clés de l'application, puis les enregistre chiffrées. */
export async function registerApp(code: string): Promise<void> {
  const created = await github(`/app-manifests/${encodeURIComponent(code)}/conversions`, { method: 'POST' })
  const secrets: Secrets = {
    clientSecret: created.client_secret,
    privateKey: created.pem,
    webhookSecret: created.webhook_secret ?? null,
  }
  const value = {
    slug: created.slug,
    name: created.name,
    htmlUrl: created.html_url,
    clientId: created.client_id,
    webhooks: !!created.events?.includes('push'),
    sealed: encrypt(JSON.stringify(secrets)),
  }
  await queryOne(
    "INSERT INTO settings(key, value) VALUES ('github_app', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value RETURNING key",
    [JSON.stringify(value)],
  )
}

/** Jeton d'une heure. Avec un dépôt, il ne peut que lire ce dépôt : il part chez l'agent qui construit. */
export async function installationToken(installationId: string | number, repository?: string, own?: OwnApp): Promise<string> {
  const app = own ?? (await requireApp())
  const answer = await github(`/app/installations/${Number(installationId)}/access_tokens`, {
    token: appJwt(app.clientId, app.privateKey, Date.now()),
    method: 'POST',
    body: repository ? { repositories: [repository.split('/').at(-1)], permissions: { contents: 'read' } } : undefined,
  })
  return String(answer.token)
}

const signed = (app: OwnApp) => ({ token: appJwt(app.clientId, app.privateKey, Date.now()) })

/** Le compte GitHub sur lequel l'application est installée. */
export async function installationLogin(app: OwnApp, installationId: string | number): Promise<string> {
  return String((await github(`/app/installations/${Number(installationId)}`, signed(app))).account.login)
}

/** Change l'adresse que GitHub prévient à chaque push, et rend l'ancienne. */
export async function moveWebhook(app: OwnApp, url: string): Promise<string> {
  const before = await github('/app/hook/config', signed(app))
  await github('/app/hook/config', { ...signed(app), method: 'PATCH', body: { url, content_type: 'json' } })
  return String(before.url ?? '')
}

export async function installationRepositories(token: string): Promise<any[]> {
  const found: any[] = []
  for (let page = 1; page <= 5; page++) {
    const { repositories } = await github(`/installation/repositories?per_page=100&page=${page}`, { token })
    found.push(...repositories)
    if (repositories.length < 100) break
  }
  return found
}

export async function authorizeUrl(state: string): Promise<string> {
  const app = await requireApp()
  const query = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: `${config.publicUrl}/api/git/github/callback`,
    state,
  })
  return `${webUrl()}/login/oauth/authorize?${query}`
}

export async function installUrl(state: string): Promise<string> {
  const app = await requireApp()
  return `${webUrl()}/apps/${app.slug}/installations/new?state=${state}`
}

async function userToken(code: string): Promise<string> {
  const app = await requireApp()
  const answer = await fetch(`${webUrl()}/login/oauth/access_token`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { accept: 'application/json' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code }),
  }).catch(() => badRequest('GitHub injoignable'))
  const { access_token: token } = (await answer.json()) as { access_token?: string }
  return token ?? badRequest('GitHub a refusé l’autorisation')
}

/**
 * Le numéro d'installation reçu dans l'adresse se falsifie, et un simple membre d'une organisation
 * voit son installation. Seuls le compte lui-même et les propriétaires d'organisation la rattachent.
 */
async function controls(token: string, userId: number, account: { id: number; login: string; type: string }) {
  if (account.id === userId) return true
  if (account.type !== 'Organization') return false
  const membership = await github(`/user/memberships/orgs/${encodeURIComponent(account.login)}`, { token }).catch(() => null)
  return membership?.state === 'active' && membership.role === 'admin'
}

/** Rattache au compte nkserv les installations que la personne contrôle. Renvoie leur nombre. */
export async function linkInstallations(code: string, userId: string): Promise<number> {
  const token = await userToken(code)
  const me = await github('/user', { token })
  const { installations } = await github('/user/installations?per_page=100', { token })
  let linked = 0
  for (const installation of installations) {
    if (!(await controls(token, me.id, installation.account))) continue
    await queryOne(
      `INSERT INTO git_connections(user_id, provider, base_url, login, installation_id) VALUES ($1,'github',$2,$3,$4)
       ON CONFLICT (user_id, provider, base_url, login, app_name)
       DO UPDATE SET installation_id = EXCLUDED.installation_id, token_enc = NULL, app_enc = NULL RETURNING id`,
      [userId, webUrl(), installation.account.login, installation.id],
    )
    linked++
  }
  return linked
}
