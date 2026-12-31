import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { encrypt } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import type { ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { assertPublicUrl } from '../../core/outbound.ts'
import { badRequest, parseChoice, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { parseRepositoryUrl } from '../services/service.input.ts'
import { ownConnection, tokenFor } from './connections.service.ts'
import { listRepositories, whoami } from './forge.ts'
import { listRemoteBranches } from './remote-branches.ts'

const DEFAULT_URL = { github: 'https://github.com', gitlab: 'https://gitlab.com' }

export async function gitRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/git/branches', async (req) => {
    const url = parseRepositoryUrl(req.body?.url)
    let token = req.body?.token ? parseString(req.body.token, 'Jeton', 500) : undefined
    if (req.body?.connectionId) token = tokenFor(await ownConnection(String(req.body.connectionId), req.user.id), url)
    return listRemoteBranches(url, token, config.allowPrivateGit)
  })

  app.get('/api/git/connections', async (req) =>
    queryMany(
      'SELECT id, provider, base_url AS "baseUrl", login, app_name AS "appName", installation_id IS NOT NULL AS app FROM git_connections WHERE user_id = $1 ORDER BY created_at',
      [req.user.id],
    ),
  )

  app.post<ApiRequest>('/api/git/connections', async (req) => {
    if (req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
    const provider = parseChoice(req.body?.provider, 'Forge', ['github', 'gitlab'])
    const url = await assertPublicUrl(req.body?.baseUrl || DEFAULT_URL[provider], 'Adresse de la forge')
    const connection = { provider, baseUrl: url.replace(/\/+$/, ''), token: parseString(req.body?.token, 'Jeton', 500) }
    const login = await whoami(connection)
    const row = await queryOne(
      `INSERT INTO git_connections(user_id, provider, base_url, login, token_enc) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id, provider, base_url, login, app_name) DO UPDATE SET token_enc = EXCLUDED.token_enc, installation_id = NULL, app_enc = NULL RETURNING id`,
      [req.user.id, provider, connection.baseUrl, login, encrypt(connection.token)],
    )
    await audit(req, 'forge.connecter', row!.id)
    return { id: row!.id, login }
  })

  app.get<ApiRequest>('/api/git/connections/:id/repositories', async (req) =>
    listRepositories(await ownConnection(req.params.id, req.user.id)),
  )

  app.delete<ApiRequest>('/api/git/connections/:id', async (req) => {
    if (req.via !== 'session') badRequest('Action réservée à l’interface web')
    const row = await findOwned('git_connections', req.params.id, req.user.id)
    await queryMany('DELETE FROM git_connections WHERE id = $1', [row.id])
    await audit(req, 'forge.retirer', row.id)
    return { ok: true }
  })
}
