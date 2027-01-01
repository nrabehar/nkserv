import type { FastifyRequest } from 'fastify'
import { sha256 } from '../../core/crypto.ts'
import { queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { sameOrigin } from '../../core/origin.ts'
import { isPersonal } from './acting.ts'
import { readSession, USER_COLUMNS, findSessionUser } from './session.ts'

declare module 'fastify' {
  interface FastifyRequest {
    user: Row
    via: 'session' | 'token'
    raw64?: Buffer
  }
}

export async function authenticate(req: FastifyRequest) {
  const write = !['GET', 'HEAD'].includes(req.method)
  const bearer = /^Bearer (nks_[\w-]+)$/.exec(req.headers.authorization ?? '')?.[1]
  if (bearer) {
    const user = await queryOne(
      `UPDATE api_tokens t SET last_used = now() FROM users u JOIN plans p ON p.id = u.plan_id WHERE t.token_hash = $1 AND t.user_id = u.id AND t.expires_at > now() RETURNING ${USER_COLUMNS}, t.scope`,
      [sha256(bearer)],
    )
    if (!user) throw new HttpError(401, 'Jeton invalide ou expiré')
    if (write && user.scope !== 'write') throw new HttpError(403, 'Jeton en lecture seule')
    req.user = user
    req.via = 'token'
    return
  }
  const cookie = readSession(req)
  const user = cookie ? await findSessionUser(cookie) : undefined
  if (!user) throw new HttpError(401, 'Connexion requise')
  if (write && !sameOrigin(req)) throw new HttpError(403, 'Origine refusée')
  if (user.actor_id && isPersonal(req.routeOptions.url ?? ''))
    throw new HttpError(403, 'Réservé à la personne : revenez sur votre compte')
  req.user = user
  req.via = 'session'
}
