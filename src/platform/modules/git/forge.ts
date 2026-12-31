// GitHub et GitLab : lister les dépôts et poser le webhook.
import { fetchPublicUrl } from '../../core/outbound.ts'
import { HttpError } from '../../core/errors.ts'
import { badRequest } from '../../core/validation.ts'
import { installationRepositories } from './github-app.service.ts'

export type Provider = 'github' | 'gitlab'
export type Connection = { provider: Provider; baseUrl: string; token: string; app?: boolean }
export type Repository = { name: string; url: string; defaultBranch: string; private: boolean }

const apiBase = ({ provider, baseUrl }: Connection) =>
  provider === 'gitlab' ? `${baseUrl}/api/v4` : baseUrl === 'https://github.com' ? 'https://api.github.com' : `${baseUrl}/api/v3`

async function call(connection: Connection, path: string, body?: unknown): Promise<any> {
  const response = await fetchPublicUrl(apiBase(connection) + path, 'Forge', {
    method: body ? 'POST' : 'GET',
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: `Bearer ${connection.token}`,
      'user-agent': 'nkserv',
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((error) => {
    throw error instanceof HttpError ? error : new HttpError(400, 'Forge injoignable')
  })
  if (response.status === 401 || response.status === 403) badRequest('Jeton refusé, ou droits insuffisants')
  if (!response.ok) badRequest(`La forge a répondu ${response.status}`)
  return response.json()
}

export async function whoami(connection: Connection): Promise<string> {
  const user = await call(connection, '/user')
  return String(user.login ?? user.username ?? badRequest('Réponse inattendue de la forge'))
}

async function allPages(connection: Connection, path: string): Promise<any[]> {
  const rows: any[] = []
  for (let page = 1; page <= 5; page++) {
    const found = await call(connection, `${path}&page=${page}`)
    rows.push(...found)
    if (found.length < 100) break
  }
  return rows
}

export async function listRepositories(connection: Connection): Promise<Repository[]> {
  const github = connection.provider === 'github'
  const rows = connection.app
    ? await installationRepositories(connection.token)
    : await allPages(
        connection,
        github ? '/user/repos?per_page=100&sort=pushed' : '/projects?membership=true&per_page=100&order_by=last_activity_at',
      )
  return rows.map((row: any) => ({
    name: String(github ? row.full_name : row.path_with_namespace),
    url: String(github ? row.clone_url : row.http_url_to_repo),
    defaultBranch: String(row.default_branch ?? 'main'),
    private: github ? !!row.private : row.visibility !== 'public',
  }))
}

/** `repository` est le chemin du dépôt, par exemple « equipe/projet ». */
export async function createWebhook(connection: Connection, repository: string, url: string, secret: string): Promise<void> {
  if (connection.provider === 'github')
    await call(connection, `/repos/${repository.split('/').map(encodeURIComponent).join('/')}/hooks`, {
      name: 'web',
      events: ['push', 'pull_request'],
      config: { url, secret, content_type: 'json' },
    })
  else
    await call(connection, `/projects/${encodeURIComponent(repository)}/hooks`, {
      url,
      token: secret,
      push_events: true,
      merge_requests_events: true,
    })
}

export const repositoryPath = (cloneUrl: string) => new URL(cloneUrl).pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
